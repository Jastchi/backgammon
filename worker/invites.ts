// How a match comes about and is called off: invites, joining, rematches.
import type { InvitePreview, MatchSettings, MatchStatus, MatchView } from '../app/src/contract';
import { createMatch, hasRolled, startGame, type Match } from '../app/src/match';
import { challenge, joined } from '../app/src/news';
import { isHash } from '../app/src/sha256';
import { HttpError, noneGone, normaliseCode, randomCode, type Context, type Signed } from './http';
import { nudge } from './hub';
import { colorOf, isFair, isPlayer, load, notYours, view, type MatchRow } from './match-rows';
import { announce, ATTEMPTS, closeOpen, closing, loadCurrent, pushView, rng } from './match-writes';
import { notify } from './notify';

const MAX_OPEN = 20;
export async function previewInvite(c: Context, code: string): Promise<InvitePreview> {
  const row = await c.db.prepare('SELECT m.settings, m.status, m.invited, m.creator_seal, u.id, u.name FROM matches m JOIN users u ON u.id = m.created_by WHERE m.code = ?1')
    .bind(normaliseCode(code)).first<{ settings: string; status: MatchStatus; invited: string | null; creator_seal: string | null; id: string; name: string }>();
  if (!row) throw new HttpError(404, 'There is no match with that code.');
  return { from: { id: row.id, name: row.name }, settings: JSON.parse(row.settings) as MatchSettings, status: row.status, addressed: row.invited !== null, seal: row.creator_seal };
}

/** How often somebody who is no friend can ask for a rematch that is declined or taken back, until the two have finished another match. */
const MAX_REMATCH_TRIES = 3;
/** Whether `by` may address a match to `invited`; the arguments are SQL. In the statement that writes, so nobody is removed in between. */
const mayInvite = (by: string, invited: string, rematchOf: string) => {
  const pair = `user_a = min(${by}, ${invited}) AND user_b = max(${by}, ${invited})`;
  return `(${invited} IS NULL OR EXISTS (SELECT 1 FROM friendships WHERE ${pair} AND status = 'friends')
    OR (${rematchOf} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM removed_friends WHERE ${pair})
      AND (SELECT COUNT(*) FROM matches WHERE invited = ${invited} AND status = 'closed' AND created_by = ${by} AND rematch_of IS NOT NULL AND created_at >=
        (SELECT MAX(updated_at) FROM matches WHERE status = 'finished' AND ((white = ${by} AND black = ${invited}) OR (white = ${invited} AND black = ${by})))) < ${MAX_REMATCH_TRIES}))`;
};

const LENGTHS = [1, 3, 5, 7, 9, 11];
function parseSettings(input: unknown): MatchSettings {
  const { length, clock, fair } = (input ?? {}) as { length?: unknown; clock?: unknown; fair?: unknown };
  const dice = fair === true ? { fair } : {};
  if (!LENGTHS.includes(length as number)) throw new HttpError(400, 'Choose a match to 1, 3, 5, 7, 9 or 11 points.');
  if (clock === null) return { length: length as MatchSettings['length'], clock, ...dice };
  const { perMove, bank } = (clock ?? {}) as { perMove?: unknown; bank?: unknown };
  const within = (n: unknown, max: number): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;
  if (!within(perMove, 300) || !within(bank, 3600) || perMove + bank === 0) {
    throw new HttpError(400, 'Choose up to 5 minutes per move and up to 60 minutes per game, or no time limit.');
  }
  return { length: length as MatchSettings['length'], clock: { perMove, bank }, ...dice };
}

/**
 * Opens a match; null if `rematchOf` already has a live rematch. A friend can be challenged, and for a rematch anybody
 * except a friend who was removed: people who met through a link never were friends.
 */
async function insertMatch(c: Signed, settings: string, invited: string | null, rematchOf: string | null, seal: unknown): Promise<string | null> {
  const creatorSeal = isHash(seal) ? seal : null;
  if (!creatorSeal && isFair({ settings })) throw new HttpError(400, 'Provably fair dice need the latest version. Reload and try again.');
  for (let i = 0; i < ATTEMPTS; i++) {
    const code = randomCode(6);
    const now = Date.now();
    const statements = [c.db.prepare(
      `INSERT INTO matches (code, status, settings, white, created_by, invited, rematch_of, created_at, updated_at, creator_seal)
       SELECT ?1, 'open', ?2, ?3, ?3, ?4, ?5, ?6, ?6, ?7
       WHERE (SELECT COUNT(*) FROM matches WHERE white = ?3 AND status = 'open') < ${MAX_OPEN}
         AND ${noneGone('?3, ?4')}
         AND ${mayInvite('?3', '?4', '?5')}
       ON CONFLICT DO NOTHING`,
    ).bind(code, settings, c.user.id, invited, rematchOf, now, creatorSeal)];
    if (rematchOf) {
      // The finished match now shows a rematch, so its version has to rise like for any other change.
      statements.push(c.db.prepare('UPDATE matches SET version = version + 1 WHERE code = ?1 AND EXISTS (SELECT 1 FROM matches WHERE code = ?2 AND rematch_of = ?1)')
        .bind(rematchOf, code));
    }
    const [inserted] = await c.db.batch(statements);
    if (inserted.meta.changes > 0) return code;

    const why = await c.db.prepare(
      `SELECT (SELECT COUNT(*) FROM matches WHERE white = ?1 AND status = 'open') AS open,
              NOT ${noneGone('?1, ?2')} AS gone,
              EXISTS (SELECT 1 FROM matches WHERE rematch_of = ?3 AND status <> 'closed') AS taken, ${mayInvite('?1', '?2', '?3')} AS allowed`,
    ).bind(c.user.id, invited, rematchOf).first<{ open: number; gone: number; taken: number; allowed: number }>();
    if (why?.taken) return null;
    if (why?.gone) throw new HttpError(409, 'That player has deleted their account.');
    if (why && !why.allowed) {
      throw new HttpError(403, rematchOf ? 'You cannot ask for this rematch any more. Send an invite link to play again.' : 'You can only challenge your friends.');
    }
    if (why && why.open >= MAX_OPEN) throw new HttpError(409, `You already have ${MAX_OPEN} open invitations. Cancel one first.`);
    // Otherwise the code was in use: try another.
  }
  throw new HttpError(503, 'The match could not be created. Please try again.');
}

export async function createInvite(c: Signed, body: Record<string, unknown>): Promise<MatchView> {
  const settings = parseSettings(body.settings);
  const friendId = body.friendId ?? null;
  if (friendId !== null && typeof friendId !== 'string') {
    throw new HttpError(403, 'You can only challenge your friends.');
  }
  const code = await insertMatch(c, JSON.stringify(settings), friendId, null, body.seal);
  nudge(c, [friendId]);
  notify(c, friendId, challenge(c.user.name, code!), { from: c.user.id, kind: 'challenge' });
  return view(await load(c, code!));
}

export async function joinMatch(c: Signed, code: string, body: Record<string, unknown>): Promise<MatchView> {
  const me = c.user.id;
  const row = await loadCurrent(c, code);
  if (isPlayer(row, me)) {
    if (row.status === 'open') throw new HttpError(409, 'This is your own invitation. Send it to a friend.');
    return view(row);
  }
  if (row.status !== 'open') throw new HttpError(409, 'This invitation is no longer open.');
  if (row.invited && row.invited !== me) throw new HttpError(403, 'This invitation is for someone else.');

  const asked = JSON.parse(row.settings) as MatchSettings;
  const settings: MatchSettings = body.fair === true ? { ...asked, fair: true } : asked;
  const seal = isHash(body.seal) ? body.seal : null;
  if (settings.fair) {
    if (!seal) throw new HttpError(400, 'Provably fair dice need the latest version. Reload and try again.');
    if (!row.creator_seal) throw new HttpError(409, 'This invitation is too old for provably fair dice. Ask for a new one.');
    // With the same list on both sides, one player would know every roll.
    if (seal === row.creator_seal) throw new HttpError(400, 'That list of numbers is already taken.');
  }
  const now = Date.now();
  const fresh = createMatch(settings, settings.fair ? { w: row.creator_seal!, b: seal! } : undefined);
  const state = settings.clock ? fresh : startGame(fresh, now, rng);
  // Fair dice leave nothing to the server, so the colours are not drawn either.
  const [white, black] = settings.fair || rng('') < 0.5 ? [row.created_by, me] : [me, row.created_by];
  const { meta } = await c.db.prepare(
    `UPDATE matches SET status = 'active', white = ?2, black = ?3, state = ?4, version = version + 1, updated_at = ?5,
       settings = ?7, joiner_seal = ?8
     WHERE code = ?1 AND status = 'open' AND ${noneGone('?6')}`,
  ).bind(row.code, white, black, JSON.stringify(state), now, me, JSON.stringify(settings), seal).run();

  const after = await load(c, row.code);
  if (meta.changes === 0) {
    if (after.status === 'active' && isPlayer(after, me)) return view(after); // our own second tap was faster
    throw new HttpError(409, 'This invitation is no longer open.');
  }
  pushView(c, after);
  nudge(c, [after.white, after.black]);
  notify(c, row.created_by, joined(c.user.name, row.code));
  return view(after);
}

/** Calls off a fair match that waits for a number: either may, before anything was rolled. */
async function abandon(c: Signed, row: MatchRow): Promise<MatchView> {
  const match = JSON.parse(row.state!) as Match;
  if (hasRolled(match, colorOf(row, c.user.id)!)) throw new HttpError(409, 'The dice have been rolled. You can only resign.');
  const changed = await c.db.batch<{ code: string }>(closing(c.db, 'active', 'code = ?1 AND version = ?2', row.code, row.version));
  const after = await load(c, row.code);
  if (after.status !== 'closed') throw new HttpError(409, 'The match has moved on. Please try again.');
  announce(c, changed);
  nudge(c, [row.white, row.black]);
  return view(after);
}

/** The creator cancels, or the invited friend declines. */
export async function closeMatch(c: Signed, code: string, how: 'cancel' | 'decline'): Promise<MatchView> {
  // With the clock applied first: whoever has already run out of time has lost, and cannot call the match off.
  const row = await loadCurrent(c, code);
  if (how === 'cancel' && isPlayer(row, c.user.id) && row.status === 'active' && isFair(row)) return abandon(c, row);
  const allowed = how === 'cancel' ? row.created_by : row.invited;
  if (allowed !== c.user.id) throw new HttpError(403, how === 'cancel' ? 'Only the player who made this invitation can cancel it.' : 'This invitation is for someone else.');
  if (row.status === 'closed') return view(row);
  const changed = await c.db.batch<{ code: string }>(closeOpen(c.db, 'code = ?1', row.code));
  const after = await load(c, row.code);
  if (after.status !== 'closed') throw new HttpError(409, 'The match has already started.');
  announce(c, changed);
  nudge(c, [row.created_by, row.invited]);
  return view(after);
}

export async function requestRematch(c: Signed, code: string, body: Record<string, unknown>): Promise<MatchView> {
  const row = await loadCurrent(c, code);
  const me = c.user.id;
  if (!isPlayer(row, me)) throw notYours();
  if (row.status !== 'finished') throw new HttpError(409, 'The match is not finished yet.');
  const opponent = row.white === me ? row.black! : row.white;
  const created = row.rematch ? null : await insertMatch(c, row.settings, opponent, row.code, body.seal);
  if (!created) {
    const { rematch } = row.rematch ? row : await load(c, row.code);
    if (!rematch) throw new HttpError(409, 'The rematch was just called off. Please try again.');
    const existing = await load(c, rematch);
    // Asking twice shows one's own request again; the second player asking accepts it.
    return existing.created_by === me ? view(existing) : joinMatch(c, rematch, { seal: body.seal });
  }
  pushView(c, await load(c, row.code));
  nudge(c, [me, opponent]);
  notify(c, opponent, challenge(c.user.name, created), { from: me, kind: 'challenge' });
  return view(await load(c, created));
}

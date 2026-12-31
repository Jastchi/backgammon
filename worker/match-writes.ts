// Changing matches in D1. Every change is one guarded write: it names the version or status it expects, and handles "too late".
import type { MatchEvent } from '../app/src/fair';
import { expire, leavesTurn, sameWait, type Match } from '../app/src/match';
import { matchNews } from '../app/src/news';
import type { Color, Rng } from '../app/src/rules';
import type { Context } from './http';
import { push } from './hub';
import { isOverdue, load, tooBusy, view, WHOLE, type MatchRow } from './match-rows';
import { notify } from './notify';

/** How often to look again when somebody else was faster. */
export const ATTEMPTS = 5;
export const rng: Rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

/** To the players, and to the friend a challenge was for: they may be looking at it when it is called off. */
export const pushView = (c: Context, row: MatchRow) => push(c, [row.white, row.black, row.invited], { type: 'match', match: view(row) });

/** Pushes the matches that statements with `RETURNING code` have changed. */
export function announce(c: Context, changed: D1Result<{ code: string }>[]): void {
  const codes = changed.flatMap((r) => r.results.map((row) => row.code));
  if (codes.length === 0) return;
  c.later(c.db.prepare(`${WHOLE} WHERE m.code IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(codes)).all<MatchRow>()
    .then(({ results }) => results.forEach((row) => pushView(c, row)))
    .catch((e) => console.error('announce', e)));
}

/** Closes the matches in `status` that `which` selects with `values`. Run both statements in one batch. */
export const closing = (db: D1Database, status: 'open' | 'active', which: string, ...values: unknown[]): D1PreparedStatement[] => {
  const where = `(${which}) AND status = '${status}'`;
  return [
    // A finished match whose rematch is called off no longer shows one, so its version has to rise as well.
    db.prepare(`UPDATE matches SET version = version + 1 WHERE code IN (SELECT rematch_of FROM matches WHERE ${where}) RETURNING code`).bind(...values),
    db.prepare(`UPDATE matches SET status = 'closed', version = version + 1, updated_at = ${Date.now()} WHERE ${where} RETURNING code`).bind(...values),
  ];
};
export const closeOpen = (db: D1Database, which: string, ...values: string[]) => closing(db, 'open', which, ...values);

/**
 * Resigns every active match of a user, as act() does for one. In SQL, so that deleting an account is one transaction
 * whatever the opponents do meanwhile, and a fixed number of queries.
 */
export function resignAll(db: D1Database, userId: string): D1PreparedStatement {
  const winner = "CASE white WHEN ?1 THEN 'b' ELSE 'w' END";
  return db.prepare(
    `UPDATE matches SET status = 'finished', winner = ${winner}, version = version + 1, updated_at = ?2,
       state = json_set(state, '$.phase', 'over', '$.winner', ${winner}, '$.time.startedAt', NULL,
         '$.results[#]', json_object('winner', ${winner}, 'points', 0, 'how', 'resign')),
       -- With fair dice the phones work the end out from the record, so it has to say who gave up.
       events = CASE WHEN state ->> '$.fair' IS NULL THEN events ELSE json_insert(COALESCE(events, '[]'), '$[#]', json_object(
         'by', CASE white WHEN ?1 THEN 'w' ELSE 'b' END, 'action', json_object('type', 'resign', 'scope', 'match'), 'at', ?2)) END
     WHERE (white = ?1 OR black = ?1) AND status = 'active' RETURNING code`,
  ).bind(userId, Date.now());
}

/** Moves an active match on and tells both players; null if it changed in the meantime. */
export async function save(c: Context, row: MatchRow, next: Match, happened: MatchEvent): Promise<MatchRow | null> {
  const status = next.phase === 'over' ? 'finished' : 'active';
  const gammons = (color: Color) => next.results.filter((g) => g.winner === color && (g.how === 'gammon' || g.how === 'backgammon')).length;
  // ponytail: the whole record in one column and in every view, about 100 kB for a very long match.
  const events = next.fair ? JSON.stringify([...JSON.parse(row.events ?? '[]') as MatchEvent[], happened]) : null;
  const before = JSON.parse(row.state!) as Match;
  const updated_at = sameWait(before, next) ? row.updated_at : Date.now(); // remind() counts from here
  // What the other had laid out or sent before this stays good.
  const good_since = leavesTurn(happened.action, before, next) ? row.good_since ?? row.version : null;
  const saved: MatchRow = { ...row, status, winner: next.winner, state: JSON.stringify(next), events, version: row.version + 1, good_since, updated_at };
  const update = c.db.prepare(
    `UPDATE matches SET state = ?3, status = ?4, winner = ?5, gammons_w = ?6, gammons_b = ?7, version = version + 1, updated_at = ?8, events = ?9, good_since = ?10
     WHERE code = ?1 AND version = ?2 AND status = 'active'`,
  ).bind(row.code, row.version, saved.state, status, next.winner, gammons('w'), gammons('b'), saved.updated_at, events, good_since);
  // The next game starts with an empty record, so the old one moves out in the same transaction, on the same condition.
  const keep = c.db.prepare(
    `INSERT INTO played_games (match_code, game, log)
     SELECT code, state ->> '$.game', state -> '$.log' FROM matches WHERE code = ?1 AND version = ?2 AND status = 'active'`,
  ).bind(row.code, row.version);
  const done = await c.db.batch(next.game === before.game ? [update] : [keep, update]);
  if (done.at(-1)!.meta.changes === 0) return null;
  pushView(c, saved);
  for (const [color, id, name] of [['w', row.white, row.black_name!], ['b', row.black, row.white_name]] as const) {
    // Whoever caused the change is looking at it.
    if (id !== c.user?.id) notify(c, id, matchNews(before, next, color, name, row.code));
  }
  return saved;
}

/** Loads a match with everything applied that its clock has decided by now. */
export async function loadCurrent(c: Context, code: string): Promise<MatchRow> {
  for (let i = 0; i < ATTEMPTS; i++) {
    const row = await load(c, code);
    if (!isOverdue(row)) return row;
    const now = Date.now();
    const saved = await save(c, row, expire(JSON.parse(row.state!) as Match, now, rng), { by: null, action: { type: 'expire' }, at: now });
    if (saved) return saved;
  }
  throw tooBusy();
}

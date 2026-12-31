// Looking at a match and playing it.
import type { History, MatchView, PlayedGame } from '../app/src/contract';
import { tidy, type MatchEvent } from '../app/src/fair';
import { act, expire, IllegalAction, type Action, type LogEntry, type Match } from '../app/src/match';
import { HttpError, type Signed } from './http';
import { colorOf, finishedBetween, isPlayer, load, notYours, summary, tooBusy, view, type MatchRow } from './match-rows';
import { ATTEMPTS, loadCurrent, rng, save } from './match-writes';

/** Taking off for you, on and off, per game: it writes a row and may ring, and D1 takes 2 MB a row. */
const MAX_SWITCHES = 20;

export async function history(c: Signed, personId: string): Promise<History> {
  const [people, matches] = await c.db.batch([
    c.db.prepare('SELECT id, name, deleted_at FROM users WHERE id = ?1').bind(personId),
    finishedBetween(c.db, c.user.id, personId),
  ]);
  const [them] = people.results as { id: string; name: string; deleted_at: number | null }[];
  if (!them || them.id === c.user.id) throw new HttpError(404, 'There is no such player.');
  return {
    person: { id: them.id, name: them.name },
    gone: them.deleted_at !== null,
    matches: (matches.results as unknown as MatchRow[]).map((row) => summary(row, c.user.id)),
  };
}

export async function getMatch(c: Signed, code: string): Promise<MatchView> {
  const row = await loadCurrent(c, code);
  if (!isPlayer(row, c.user.id) && row.invited !== c.user.id) {
    throw notYours();
  }
  return view(row);
}

/** The earlier games of a match; the latest one is in its MatchView. Games from before they were kept are missing. */
export async function playedGames(c: Signed, code: string): Promise<PlayedGame[]> {
  const row = await load(c, code);
  if (!isPlayer(row, c.user.id)) throw notYours();
  const { results } = await c.db.prepare('SELECT game, log FROM played_games WHERE match_code = ?1 ORDER BY game')
    .bind(row.code).all<{ game: number; log: string }>();
  return results.map(({ game, log }) => ({ game, log: JSON.parse(log) as LogEntry[] }));
}

export async function playAction(c: Signed, code: string, body: Record<string, unknown>): Promise<MatchView> {
  const action = body.action as Action | null;
  if (!action || typeof action !== 'object' || typeof action.type !== 'string') throw new HttpError(400, 'The request could not be read.');
  // act() leaves it out while a phone works out whether its number is due. In the record it would do nothing, and the
  // other phone could not explain it and would stop.
  if (action.type === 'link' && !action.link) throw new HttpError(400, 'The number is missing.');
  for (let i = 0; i < ATTEMPTS; i++) {
    const row = await load(c, code);
    const color = colorOf(row, c.user.id);
    if (!color) throw notYours();
    // Both players tend to say "ready" at the same moment, and it means the same whichever comes first: no version needed.
    const isReady = action.type === 'ready';
    const seen = body.version as number;
    if (!isReady && !(Number.isInteger(seen) && seen >= (row.good_since ?? row.version) && seen <= row.version)) throw new HttpError(409, 'The match has moved on. Please try again.');
    if (row.status !== 'active') {
      if (isReady) return view(row);
      throw new HttpError(409, 'This match is not being played.');
    }

    const now = Date.now();
    const before = JSON.parse(row.state!) as Match;
    const current = expire(before, now, rng);
    // The only action that can be repeated without end; switching off always works. Refused here and not in act(), which has to replay older records.
    if (action.type === 'takeOff' && action.on === true && (current.switched?.[color] ?? 0) >= MAX_SWITCHES) throw new HttpError(409, 'That cannot be changed any more in this game.');
    let next = current;
    // When the clock has just ended the match, or started the game, that is the answer.
    if (current.phase === 'ready' || (current === before && (!isReady || !!action.link))) {
      try {
        next = act(current, color, tidy(action), now, rng);
      } catch (e) {
        if (e instanceof IllegalAction) throw new HttpError(400, e.message);
        throw e;
      }
    }
    if (next === before) return view(row);
    // Replaying applies the clock by itself, so the action stands for both.
    const happened: MatchEvent = next === current ? { by: null, action: { type: 'expire' }, at: now } : { by: color, action: tidy(action), at: now };
    const saved = await save(c, row, next, happened);
    if (saved) return view(saved);
    // Someone was faster: look again. Anything but "ready" then fails on the version.
  }
  throw tooBusy();
}

// Reading matches from D1: what is loaded, and what of it the app gets to see.
import type { MatchEvent } from '../app/src/fair';
import type { MatchSettings, MatchStatus, MatchSummary, MatchView, Person } from '../app/src/contract';
import { awaits, deadline, type Match } from '../app/src/match';
import type { Color } from '../app/src/rules';
import { HttpError, normaliseCode, type Context } from './http';

export const isFair = (row: { settings: string }) => !!(JSON.parse(row.settings) as MatchSettings).fair;
export interface MatchRow {
  code: string;
  status: MatchStatus;
  settings: string;
  white: string;
  black: string | null;
  created_by: string;
  invited: string | null;
  state: string | null;
  winner: Color | null;
  rematch_of: string | null;
  version: number;
  /** See `save`. */
  good_since: number | null;
  updated_at: number;
  white_name: string;
  black_name: string | null;
  invited_name: string | null;
  white_online: number;
  white_seen: number | null;
  black_online: number | null;
  black_seen: number | null;
  rematch: string | null;
  gone: number;
  // Only in rows loaded whole.
  creator_seal?: string | null;
  joiner_seal?: string | null;
  events?: string | null;
}

const COLUMNS = `m.code, m.status, m.settings, m.white, m.black, m.created_by, m.invited, m.winner, m.rematch_of, m.version, m.good_since,
  m.updated_at, w.name AS white_name, b.name AS black_name, i.name AS invited_name,
  w.online AS white_online, w.last_seen AS white_seen, b.online AS black_online, b.last_seen AS black_seen,
  (w.deleted_at IS NOT NULL OR b.deleted_at IS NOT NULL) AS gone`;
const PEOPLE = `JOIN users w ON w.id = m.white LEFT JOIN users b ON b.id = m.black LEFT JOIN users i ON i.id = m.invited`;
const REMATCH = `(SELECT r.code FROM matches r WHERE r.rematch_of = m.code AND r.status <> 'closed') AS rematch`;

/**
 * The log is most of a match's size and lists do not show it; leaving it out saves the Worker the parsing. Only whether
 * it is empty stays, because with fair dice that says whose number is awaited.
 */
export const SHORT_STATE = `json_set(m.state, '$.log', json(iif(json_array_length(m.state, '$.log') = 0, '[]', '[null]'))) AS state`;
const LISTED = `SELECT ${COLUMNS}, ${SHORT_STATE}, NULL AS rematch FROM`;
export const currentMatches = (db: D1Database, userId: string) => db.prepare(
  `${LISTED} (
     SELECT * FROM matches WHERE white = ?1 AND status IN ('open', 'active')
     UNION ALL SELECT * FROM matches WHERE black = ?1 AND status IN ('open', 'active')
     UNION ALL SELECT * FROM matches WHERE invited = ?1 AND status = 'open'
   ) m ${PEOPLE} ORDER BY m.updated_at DESC`,
).bind(userId);
export const finishedMatches = (db: D1Database, userId: string) => db.prepare(
  `${LISTED} (
     SELECT * FROM (SELECT * FROM matches WHERE white = ?1 AND status = 'finished' ORDER BY updated_at DESC LIMIT 20)
     UNION ALL
     SELECT * FROM (SELECT * FROM matches WHERE black = ?1 AND status = 'finished' ORDER BY updated_at DESC LIMIT 20)
   ) m ${PEOPLE} ORDER BY m.updated_at DESC LIMIT 20`,
).bind(userId);

export const WHOLE = `SELECT ${COLUMNS}, m.state, m.creator_seal, m.joiner_seal, m.events, ${REMATCH}
  FROM matches m ${PEOPLE}`;

export async function load(c: Context, code: string): Promise<MatchRow> {
  const row = await c.db.prepare(`${WHOLE} WHERE m.code = ?1`)
    .bind(normaliseCode(code)).first<MatchRow>();
  if (!row) throw new HttpError(404, 'There is no match with that code.');
  return row;
}

const person = (id: string | null, name: string | null): Person | null => (id && name ? { id, name } : null);

export const view = (row: MatchRow): MatchView => ({
  code: row.code,
  status: row.status,
  settings: JSON.parse(row.settings) as MatchSettings,
  white: { id: row.white, name: row.white_name },
  black: person(row.black, row.black_name),
  invited: row.status === 'open' || row.status === 'closed' ? person(row.invited, row.invited_name) : null,
  winner: row.winner,
  version: row.version,
  match: row.state ? (JSON.parse(row.state) as Match) : null,
  fair: row.creator_seal ? { creator: row.creator_seal, joiner: row.joiner_seal ?? null, events: JSON.parse(row.events ?? '[]') as MatchEvent[] } : null,
  rematch: row.rematch,
  gone: !!row.gone,
  updatedAt: row.updated_at,
  now: Date.now(),
});

export const colorOf = (row: MatchRow, userId: string): Color | null =>
  row.status === 'open' ? null : row.white === userId ? 'w' : row.black === userId ? 'b' : null;
export const isPlayer = (row: MatchRow, userId: string) => row.white === userId || row.black === userId;

export function summary(row: MatchRow, userId: string): MatchSummary {
  const match = row.state ? (JSON.parse(row.state) as Match) : null;
  const you = colorOf(row, userId);
  const incoming = row.status === 'open' && row.invited === userId;
  const them = you ? (you === 'w' ? 'b' : 'w') : null;
  const presence = (online: number | null, lastSeen: number | null) => (row.status === 'active' ? { online: online === 1, lastSeen } : {});
  const white = { id: row.white, name: row.white_name, ...presence(row.white_online, row.white_seen) };
  const black = row.black && { id: row.black, name: row.black_name!, ...presence(row.black_online, row.black_seen) };
  return {
    code: row.code,
    status: row.status,
    settings: JSON.parse(row.settings) as MatchSettings,
    opponent: you === 'b' || incoming ? white : you === 'w' ? black || null : person(row.invited, row.invited_name),
    incoming,
    yourMove: row.status === 'active' && !!match && !!you && awaits(match, you),
    score: match && you && them ? { you: match.score[you], them: match.score[them] } : { you: 0, them: 0 },
    you,
    position: match?.position ?? null,
    won: row.winner && you ? row.winner === you : null,
    updatedAt: row.updated_at,
  };
}

export const isOverdue = (row: MatchRow) => {
  const at = row.status === 'active' && row.state ? deadline(JSON.parse(row.state) as Match) : null;
  return at !== null && Date.now() >= at;
};

// ponytail: all of them at once, which is fine for hundreds; add pages if two people ever play thousands.
export const finishedBetween = (db: D1Database, x: string, y: string) => db.prepare(
  `${LISTED} (
     SELECT * FROM matches WHERE white = ?1 AND black = ?2 AND status = 'finished'
     UNION ALL SELECT * FROM matches WHERE white = ?2 AND black = ?1 AND status = 'finished'
   ) m ${PEOPLE} ORDER BY m.updated_at DESC`,
).bind(x, y);

export const notYours = () => new HttpError(403, 'You are not part of this match.');
/** After losing every one of a few tries to somebody faster. */
export const tooBusy = () => new HttpError(409, 'The match is changing right now. Please try again.');

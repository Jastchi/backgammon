// What the app shows about the player themselves.
import type { Me } from '../app/src/contract';
import type { User } from './http';

/** Finished matches per opponent. A draw counts for nobody. */
export const records = (db: D1Database, userId: string) => db.prepare(
  `SELECT opponent, COUNT(*) AS played, SUM(won) AS won, SUM(gammons) AS gammons FROM (
     SELECT black AS opponent, winner = 'w' AS won, gammons_w AS gammons FROM matches WHERE white = ?1 AND status = 'finished' AND winner IS NOT NULL
     UNION ALL SELECT white, winner = 'b', gammons_b FROM matches WHERE black = ?1 AND status = 'finished' AND winner IS NOT NULL
   ) GROUP BY opponent`,
).bind(userId);
export interface RecordRow { opponent: string; played: number; won: number; gammons: number }

export function me(user: User, rows: RecordRow[]): Me {
  const sum = (key: 'played' | 'won' | 'gammons') => rows.reduce((s, r) => s + r[key], 0);
  return {
    id: user.id,
    name: user.name,
    friendCode: user.friend_code,
    hasSignInCode: user.signin_hash !== null,
    hasPasskey: user.has_passkey === 1,
    needsProof: user.needs_proof === 1,
    createdAt: user.created_at,
    stats: { played: sum('played'), won: sum('won'), gammons: sum('gammons') },
  };
}

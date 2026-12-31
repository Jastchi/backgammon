// Friends: one row per pair, either 'requested' (by requested_by) or 'friends'.
import type { Person } from '../app/src/contract';
import { nameKey } from './names';
import { HttpError, noneGone, normaliseCode, randomCode, signedOut, type Context, type Signed } from './http';
import { friendRequest } from '../app/src/news';
import { nudge } from './hub';
import { announce, closeOpen } from './match-writes';
import { notify } from './notify';
import { sessionLives } from './sessions';

const pair = (x: string, y: string) => (x < y ? [x, y] : [y, x]);

/** Guards against either of them deleting their account in the meantime. */
const BOTH_EXIST = noneGone('?1, ?2');

const relation = (db: D1Database, x: string, y: string) =>
  db.prepare('SELECT status FROM friendships WHERE user_a = ?1 AND user_b = ?2').bind(...pair(x, y)).first<'requested' | 'friends'>('status');

const areFriends = async (db: D1Database, x: string, y: string) => (await relation(db, x, y)) === 'friends';

/** Everyone `userId` is or may become friends with. */
export const relations = (db: D1Database, userId: string) => db.prepare(
  `SELECT u.id, u.name, u.online, u.last_seen, f.status, f.requested_by
   FROM friendships f JOIN users u ON u.id = CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END
   WHERE f.user_a = ?1 OR f.user_b = ?1 ORDER BY u.name_key`,
).bind(userId);
export interface RelationRow {
  id: string; name: string; online: number; last_seen: number | null; status: 'requested' | 'friends'; requested_by: string;
}

export async function findPerson(c: Context, friendCode: string): Promise<Person> {
  const found = await c.db.prepare('SELECT id, name FROM users WHERE friend_code = ?1').bind(normaliseCode(friendCode)).first<Person>();
  if (!found) throw new HttpError(404, 'This friend link does not work any more.');
  return found;
}

/**
 * How long the same person cannot be asked again: after they said no, and after taking the request back. Taking it back
 * once more within the longer time counts as a no: asking has rung already, and whoever was asked had nothing left to refuse.
 */
const WAIT_MS = { refused: 30 * 24 * 3_600_000, withdrawn: 5 * 60_000 };

/** Asking someone who has asked you makes you friends, also when both ask at the same moment. */
export async function requestFriend(c: Signed, body: Record<string, unknown>): Promise<{ status: 'requested' | 'friends' }> {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const them = await c.db.prepare('SELECT id, name FROM users WHERE name_key = ?1').bind(nameKey(name)).first<Person>();
  if (!them) throw new HttpError(404, 'There is no player with that name.');
  // Whoever asks from a match means that player, not somebody who has taken their name since.
  if (body.id !== undefined && body.id !== them.id) throw new HttpError(404, 'That player has deleted their account.');
  if (them.id === c.user.id) throw new HttpError(400, 'That is you.');
  // `at` is when they may be asked again.
  const waiting = "EXISTS (SELECT 1 FROM notices WHERE sender = ?3 AND receiver IN (?1, ?2) AND receiver <> ?3 AND kind = 'wait' AND at > ?4)";
  const { meta } = await c.db.prepare(
    `INSERT INTO friendships (user_a, user_b, status, requested_by, created_at)
     SELECT ?1, ?2, 'requested', ?3, ?4 WHERE ${BOTH_EXIST} AND (
       EXISTS (SELECT 1 FROM friendships WHERE user_a = ?1 AND user_b = ?2) OR NOT ${waiting})
     ON CONFLICT (user_a, user_b) DO UPDATE SET status = 'friends' WHERE status = 'requested' AND requested_by <> excluded.requested_by`,
  ).bind(...pair(c.user.id, them.id), c.user.id, Date.now()).run();
  const status = await relation(c.db, c.user.id, them.id);
  if (!status && await c.db.prepare("SELECT 1 FROM notices WHERE sender = ?1 AND receiver = ?2 AND kind = 'wait' AND at > ?3").bind(c.user.id, them.id, Date.now()).first()) {
    throw new HttpError(409, `You asked ${them.name} not long ago. They can still ask you, or send you their friend link.`);
  }
  if (!status) throw new HttpError(409, 'That did not work. Please try again.'); // they removed it, or their account, in this very moment
  nudge(c, [c.user.id, them.id]);
  if (meta.changes && status === 'requested') notify(c, them.id, friendRequest(c.user.name), { from: c.user.id, kind: 'friend' }); // not for asking twice
  return { status };
}

/** The old link stops working, for instance because it got into the wrong hands. Friends stay friends. */
export async function newFriendCode(c: Signed): Promise<{ friendCode: string }> {
  const friendCode = randomCode(8);
  const { meta } = await c.db.prepare(`UPDATE users SET friend_code = ?2 WHERE id = ?1 AND deleted_at IS NULL AND ${sessionLives('?3')}`).bind(c.user.id, friendCode, c.tokenHash).run();
  if (!meta.changes) throw signedOut();
  nudge(c, [c.user.id]);
  return { friendCode };
}

/** Whoever has the personal link was given it, so no request is needed. */
export async function addByLink(c: Signed, body: Record<string, unknown>): Promise<Person> {
  const code = normaliseCode(body.code);
  const them = await findPerson(c, code);
  if (them.id === c.user.id) throw new HttpError(400, 'This is your own link. Send it to a friend.');
  const { meta } = await c.db.prepare(
    `INSERT INTO friendships (user_a, user_b, status, requested_by, created_at)
     SELECT ?1, ?2, 'friends', ?3, ?4 WHERE ${BOTH_EXIST} AND EXISTS (SELECT 1 FROM users WHERE friend_code = ?5)
     ON CONFLICT (user_a, user_b) DO UPDATE SET status = 'friends'`,
  ).bind(...pair(c.user.id, them.id), c.user.id, Date.now(), code).run();
  if (meta.changes === 0) throw new HttpError(404, 'This friend link does not work any more.');
  nudge(c, [c.user.id, them.id]);
  return them;
}

export async function acceptFriend(c: Signed, id: string): Promise<{ status: 'friends' }> {
  const { meta } = await c.db.prepare(
    "UPDATE friendships SET status = 'friends' WHERE user_a = ?1 AND user_b = ?2 AND status = 'requested' AND requested_by = ?3",
  ).bind(...pair(c.user.id, id), id).run();
  if (meta.changes === 0 && !(await areFriends(c.db, c.user.id, id))) throw new HttpError(404, 'This request is no longer there.');
  nudge(c, [c.user.id, id]);
  return { status: 'friends' };
}

/** Unfriends, declines or withdraws, whichever applies. Ending a friendship also ends direct challenges: see insertMatch. */
export async function removeFriend(c: Signed, id: string): Promise<{ ok: true }> {
  const both = pair(c.user.id, id);
  const now = Date.now();
  const wereFriends = `EXISTS (SELECT 1 FROM friendships WHERE user_a = ?1 AND user_b = ?2 AND status = 'friends')`;
  const results = await c.db.batch<{ code: string }>([
    c.db.prepare(`INSERT INTO removed_friends (user_a, user_b) SELECT ?1, ?2 WHERE ${wereFriends} ON CONFLICT DO NOTHING`).bind(...both),
    // They may still have the link, which would let them back in without asking.
    c.db.prepare(`UPDATE users SET friend_code = ?4 WHERE id = ?3 AND deleted_at IS NULL AND ${wereFriends}`).bind(...both, c.user.id, randomCode(8)),
    ...closeOpen(c.db, `((white = ?1 AND invited = ?2) OR (white = ?2 AND invited = ?1)) AND ${wereFriends}`, ...both),
    // A request that ends unanswered: the one who made it has to wait before the next.
    c.db.prepare(
      `INSERT INTO notices (sender, receiver, kind, at)
       SELECT requested_by, CASE requested_by WHEN user_a THEN user_b ELSE user_a END, 'wait', CASE requested_by WHEN ?3 THEN ?4 ELSE ?5 END
       FROM friendships WHERE user_a = ?1 AND user_b = ?2 AND status = 'requested'
       ON CONFLICT (sender, receiver, kind) DO UPDATE SET at = max(at, CASE WHEN at > ?6 THEN ?5 ELSE excluded.at END)`,
    ).bind(...both, c.user.id, now + WAIT_MS.withdrawn, now + WAIT_MS.refused, now - WAIT_MS.refused),
    // A no that arrives when the request has just been taken back is still a no.
    c.db.prepare(
      `UPDATE notices SET at = max(at, ?4) WHERE sender = ?5 AND receiver = ?3 AND kind = 'wait' AND at > ?6
         AND NOT EXISTS (SELECT 1 FROM friendships WHERE user_a = ?1 AND user_b = ?2)`,
    ).bind(...both, c.user.id, now + WAIT_MS.refused, id, now),
    c.db.prepare('DELETE FROM friendships WHERE user_a = ?1 AND user_b = ?2').bind(...both),
  ]);
  announce(c, results.slice(2, -3));
  if (results.at(-1)!.meta.changes > 0) nudge(c, [c.user.id, id]);
  return { ok: true };
}

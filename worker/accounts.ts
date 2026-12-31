// Accounts without passwords: a device holds a token; a passkey (passkeys.ts) or a sign-in code brings the account to another device.
import type { Session } from '../app/src/contract';
import { HttpError, randomCode, randomToken, sha256, type Context, type Signed, type User } from './http';
import { hangUp, nudge } from './hub';
import { announce, closeOpen, resignAll } from './match-writes';
import { me } from './me';
import { nameKey, parseName } from './names';
import { ifProven, proofIn } from './proof';
import { endOthers, newSession } from './sessions';

const nameTaken = () => new HttpError(409, 'That name is taken. Try another one.');

/** `allow` refuses whoever makes too many accounts. Asked only for a name that is free: trying names is no abuse. */
export async function signUp(c: Context, body: Record<string, unknown>, allow: () => Promise<void>): Promise<Session> {
  const name = parseName(body.name);
  if (await c.db.prepare('SELECT 1 FROM users WHERE name_key = ?1').bind(nameKey(name)).first()) throw nameTaken();
  await allow();
  const token = randomToken();
  const user: User = { id: crypto.randomUUID(), name, friend_code: randomCode(8), signin_hash: null, has_passkey: 0, needs_proof: 0, created_at: Date.now() };
  try {
    await c.db.batch([
      c.db.prepare('INSERT INTO users (id, name, name_key, friend_code, created_at) VALUES (?1, ?2, ?3, ?4, ?5)')
        .bind(user.id, name, nameKey(name), user.friend_code, user.created_at),
      newSession(c.db, await sha256(token), user.id),
    ]);
  } catch (e) {
    if (String(e).includes('users.name_key')) throw nameTaken();
    throw e;
  }
  return { token, me: me(user, []) };
}

/**
 * 16 characters of 5 bits: too many to guess, so a plain hash is enough. Replaces the previous code, and ends what it opened.
 * This session is older than the new code, so it can make another one if the answer gets lost: see needsProof.
 */
export async function newSignInCode(c: Signed, body: Record<string, unknown>): Promise<{ code: string }> {
  const code = randomCode(16);
  await ifProven(c, await proofIn(c, body), [
    ...endOthers(c, 'EXISTS (SELECT 1 FROM users WHERE id = ?1 AND signin_hash IS NOT NULL)'),
    c.db.prepare('UPDATE users SET signin_hash = ?2, signin_at = ?3 WHERE id = ?1')
      .bind(c.user.id, await sha256(code), Date.now()),
  ]);
  hangUp(c, c.user.id);
  return { code: code.match(/.{4}/g)!.join('-') };
}

export async function deleteAccount(c: Signed, body: Record<string, unknown>): Promise<{ ok: true }> {
  const id = c.user.id;
  // One transaction. From here on nothing new can start for this user: creating and joining check deleted_at.
  const [friends, ...changed] = await ifProven(c, await proofIn(c, body), [
    c.db.prepare('DELETE FROM friendships WHERE user_a = ?1 OR user_b = ?1 RETURNING user_a, user_b').bind(id),
    ...closeOpen(c.db, 'white = ?1 OR invited = ?1', id),
    resignAll(c.db, id),
    c.db.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(id),
    c.db.prepare('DELETE FROM passkeys WHERE user_id = ?1').bind(id),
    c.db.prepare('DELETE FROM push_subscriptions WHERE user_id = ?1').bind(id),
    c.db.prepare('DELETE FROM notices WHERE sender = ?1 OR receiver = ?1').bind(id),
    c.db.prepare('DELETE FROM removed_friends WHERE user_a = ?1 OR user_b = ?1').bind(id),
    c.db.prepare(
      `UPDATE users SET name = 'Deleted player', name_key = NULL, friend_code = NULL, signin_hash = NULL, online = 0, last_seen = NULL, deleted_at = ?2
       WHERE id = ?1`,
    ).bind(id, Date.now()),
  ]);
  announce(c, changed as D1Result<{ code: string }>[]);
  nudge(c, (friends.results as { user_a: string; user_b: string }[]).map((f) => (f.user_a === id ? f.user_b : f.user_a)));
  hangUp(c, id);
  return { ok: true };
}

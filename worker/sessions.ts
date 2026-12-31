// Sessions: letting requests in, opening one with a code or a passkey, and ending them.
import type { Session } from '../app/src/contract';
import { HttpError, normaliseCode, randomToken, sha256, signedOut, USER, type Context, type Signed, type User } from './http';
import { hangUp } from './hub';
import { me, records, type RecordRow } from './me';
import { needsProof } from './proof';
import { dropSubscription } from './notify';

/** For writes that outlast the session: it may have been signed out since the request was let in. */
export const sessionLives = (tokenHash: string) => `EXISTS (SELECT 1 FROM sessions WHERE token_hash = ${tokenHash})`;

export async function authenticate(c: Context, token: string | undefined): Promise<Signed> {
  const tokenHash = token ? await sha256(token) : '';
  const user = token && await c.db.prepare(
    `SELECT ${USER}, ${needsProof('u.id', 's.created_at')} AS needs_proof FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?1 AND u.deleted_at IS NULL`,
  ).bind(tokenHash).first<User>();
  if (!user) throw signedOut();
  return { ...c, user, tokenHash };
}

/** What opened a session: the hash of the sign-in code, or the id of a passkey. It has to be good at that very moment. */
interface Key { code?: string; passkey?: string }
export const newSession = (db: D1Database, tokenHash: string, userId: string, { code, passkey }: Key = {}) =>
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at) SELECT ?1, id, ?3 FROM users WHERE id = ?2 AND deleted_at IS NULL
       AND (?4 IS NULL OR signin_hash = ?4) AND (?5 IS NULL OR EXISTS (SELECT 1 FROM passkeys WHERE id = ?5 AND user_id = ?2))`,
  ).bind(tokenHash, userId, Date.now(), code ?? null, passkey ?? null);

export async function openSession(c: Context, user: Omit<User, 'needs_proof'>, key: Key): Promise<Session> {
  const token = randomToken();
  const { meta } = await newSession(c.db, await sha256(token), user.id, key).run();
  if (!meta.changes) throw new HttpError(401, 'That does not open an account any more.');
  const { results } = await records(c.db, user.id).all<RecordRow>();
  // Whoever came in with a passkey or a code has an account that has one.
  return { token, me: me({ ...user, needs_proof: 1 }, results) };
}

export async function signIn(c: Context, body: Record<string, unknown>): Promise<Session> {
  const codeHash = await sha256(normaliseCode(body.code));
  const user = await c.db.prepare(`SELECT ${USER} FROM users u WHERE u.signin_hash = ?1`).bind(codeHash).first<User>();
  if (!user) throw new HttpError(401, 'That sign-in code is not right.');
  return openSession(c, user, { code: codeHash });
}

async function endSession(c: Context, tokenHash: string): Promise<{ ok: true }> {
  const [ended] = await c.db.batch<{ user_id: string }>([
    c.db.prepare('DELETE FROM sessions WHERE token_hash = ?1 RETURNING user_id').bind(tokenHash),
    dropSubscription(c, tokenHash),
  ]);
  for (const { user_id } of ended.results) hangUp(c, user_id);
  return { ok: true };
}
export const signOut = (c: Signed) => endSession(c, c.tokenHash);
/** For a device that signed out without a connection. It has kept only the hash of its token, which opens nothing. */
export const signOutLate = (c: Context, body: Record<string, unknown>) => endSession(c, String(body.session));

/** Ends the other sessions of the account, if this one is still there and `when` holds. Call `hangUp` afterwards. */
export const endOthers = (c: Signed, when = 'TRUE') => [
  c.db.prepare(`DELETE FROM sessions WHERE user_id = ?1 AND token_hash <> ?2 AND ${sessionLives('?2')} AND ${when}`).bind(c.user.id, c.tokenHash),
  c.db.prepare('DELETE FROM push_subscriptions WHERE user_id = ?1 AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE user_id = ?1)').bind(c.user.id),
];

/** For a lost device. Asked for on two devices at once, the first one wins and the other is signed out. */
export async function signOutOthers(c: Signed): Promise<{ ok: true }> {
  await c.db.batch(endOthers(c));
  hangUp(c, c.user.id);
  return { ok: true };
}

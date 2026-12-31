// Proof that the owner is asking, and not somebody who has got hold of a session: a passkey, or the current sign-in code.
// What decides who has the account needs it: a new passkey or code, removing a passkey, and deleting the account.
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { answeredWith, passkeysOf, remember, site } from './challenges';
import { HttpError, normaliseCode, sha256, signedOut, type Signed } from './http';

/**
 * A session from before the account had any passkey or code needs no proof for this long afterwards. Without this,
 * whoever borrows the only device of an account that has neither could add a passkey and keep the owner out for good.
 */
const SETTLE_MS = 3 * 24 * 3_600_000;

/** SQL: whether `user` has a passkey or code that a session from `since` cannot pass over. */
export const needsProof = (user: string, since: string) => {
  const counts = (at: string) => `(${at} <= ${since} OR ${at} < ${Date.now() - SETTLE_MS})`;
  return `(EXISTS (SELECT 1 FROM users n WHERE n.id = ${user} AND n.signin_hash IS NOT NULL AND ${counts('COALESCE(n.signin_at, 0)')})
    OR EXISTS (SELECT 1 FROM passkeys n WHERE n.user_id = ${user} AND ${counts('n.created_at')}))`;
};

/** A question that any passkey of the account answers, or only those that may remove `id`. */
export async function proofOptions(c: Signed, id: string | null) {
  const allowCredentials = await passkeysOf(c, c.user.id, id);
  if (!allowCredentials.length) throw new HttpError(404, 'This passkey is no longer there.');
  const options = await generateAuthenticationOptions({ rpID: site(c).rpID, allowCredentials, userVerification: 'required' });
  await remember(c, options.challenge, c.user.id);
  return options;
}

/** What the person has shown: the hash of a code, or the id of a passkey. Whether it is theirs, `ifProven` decides. */
export async function proofIn(c: Signed, body: Record<string, unknown>): Promise<string | null> {
  const { code, passkey } = (body.proof ?? {}) as { code?: unknown; passkey?: unknown };
  if (passkey && typeof passkey === 'object') return (await answeredWith(c, passkey as Record<string, unknown>, c.user.id)).passkey;
  return typeof code === 'string' ? sha256(normaliseCode(code)) : null;
}

/**
 * Runs `statements` as one transaction, or none of them unless the session is still there and the proof good at that
 * very moment. To remove the passkey `removing`, a passkey has to be that one or an older one: one that a stranger
 * added later must never remove the owner's.
 */
export async function ifProven<T = unknown>(c: Signed, proof: string | null, statements: D1PreparedStatement[], removing: string | null = null): Promise<D1Result<T>[]> {
  const allowed = `EXISTS (SELECT 1 FROM sessions s WHERE s.token_hash = ?2 AND s.user_id = u.id AND (
      u.signin_hash = ?3
      OR EXISTS (SELECT 1 FROM passkeys p WHERE p.id = ?3 AND p.user_id = u.id
        AND (?4 IS NULL OR p.created_at <= (SELECT created_at FROM passkeys WHERE id = ?4 AND user_id = u.id)))
      OR NOT ${needsProof('u.id', 's.created_at')}))`;
  // An error is the only thing that undoes a batch, and this is no JSON.
  const check = c.db.prepare(`SELECT json('refused ' || u.id) FROM users u WHERE u.id = ?1 AND NOT (u.deleted_at IS NULL AND ${allowed})`)
    .bind(c.user.id, c.tokenHash, proof, removing);
  try {
    return (await c.db.batch<T>([check, ...statements])).slice(1);
  } catch (e) {
    if (!/malformed JSON/i.test(String(e))) throw e;
    if (!(await c.db.prepare('SELECT 1 FROM sessions WHERE token_hash = ?1').bind(c.tokenHash).first())) throw signedOut();
    throw new HttpError(403, !proof ? 'Confirm with your passkey or your sign-in code first.'
      : removing ? 'Confirm with this passkey, an older one or your current sign-in code.' : 'That is not your current sign-in code.');
  }
}

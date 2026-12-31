// What a passkey has to sign, once each, and checking what comes back.
import { verifyAuthenticationResponse, type AuthenticationResponseJSON, type AuthenticatorTransport } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { HttpError, USER, type Context, type User } from './http';

const VALID_MS = 5 * 60_000;

/** A passkey belongs to this host and works nowhere else. */
export const site = (c: Context) => ({ rpID: new URL(c.origin).hostname, origin: c.origin });
export const refused = () => new HttpError(400, 'The passkey was not accepted. Please try again.');

export const remember = (c: Context, challenge: string, userId: string | null) =>
  c.db.prepare('INSERT INTO challenges (challenge, user_id, expires_at) VALUES (?1, ?2, ?3)').bind(challenge, userId, Date.now() + VALID_MS).run();
/** Reads the whole table, so it runs once an hour and not with every request, which anybody can send. useChallenge refuses old ones anyway. */
export const forgetChallenges = (c: Context) => c.db.prepare('DELETE FROM challenges WHERE expires_at < ?1').bind(Date.now()).run();

/** The passkeys of an account as a browser wants them listed; with `removing`, only those that may remove that one. */
export async function passkeysOf(c: Context, userId: string, removing: string | null = null) {
  const { results } = await c.db.prepare(
    `SELECT id, transports FROM passkeys WHERE user_id = ?1 AND (?2 IS NULL OR created_at <= (SELECT created_at FROM passkeys WHERE id = ?2 AND user_id = ?1))`,
  ).bind(userId, removing).all<{ id: string; transports: string }>();
  return results.map((p) => ({ id: p.id, transports: JSON.parse(p.transports) as AuthenticatorTransport[] }));
}

/** The challenge this answer claims to sign, if we gave it out for this purpose and nobody has used it. */
export async function useChallenge(c: Context, body: Record<string, unknown>, userId: string | null): Promise<string> {
  let challenge: unknown;
  try {
    const { response } = body as { response: { clientDataJSON: string } };
    challenge = JSON.parse(isoBase64URL.toUTF8String(response.clientDataJSON)).challenge;
  } catch { throw refused(); }
  if (typeof challenge !== 'string') throw refused();
  const known = await c.db.prepare('DELETE FROM challenges WHERE challenge = ?1 AND user_id IS ?2 AND expires_at >= ?3 RETURNING challenge')
    .bind(challenge, userId, Date.now()).first();
  if (!known) throw new HttpError(400, 'That took too long. Please try again.');
  return challenge;
}

/** Checks an answer to a challenge given out for `userId` (null: for signing in), and returns the passkey and its account. */
export async function answeredWith(c: Context, body: Record<string, unknown>, userId: string | null): Promise<Omit<User, 'needs_proof'> & { passkey: string }> {
  const expectedChallenge = await useChallenge(c, body, userId);
  const row = typeof body.id === 'string' && await c.db.prepare(
    `SELECT p.id AS passkey, p.public_key, p.counter, p.transports, ${USER} FROM passkeys p JOIN users u ON u.id = p.user_id WHERE p.id = ?1 AND u.deleted_at IS NULL`,
  ).bind(body.id).first<User & { passkey: string; public_key: string; counter: number; transports: string }>();
  // Somebody signed in who gets 401 is signed out by the app.
  if (!row) throw new HttpError(userId ? 404 : 401, 'There is no account for this passkey any more.');
  const { rpID, origin } = site(c);
  const { verified, authenticationInfo } = await verifyAuthenticationResponse({
    response: body as unknown as AuthenticationResponseJSON, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
    credential: { id: row.passkey, publicKey: isoBase64URL.toBuffer(row.public_key), counter: row.counter, transports: JSON.parse(row.transports) as AuthenticatorTransport[] },
  }).catch(() => { throw refused(); });
  if (!verified) throw refused();
  // A counter that somebody else has moved in the meantime means a copied key, or an account deleted just now.
  const { meta } = await c.db.prepare('UPDATE passkeys SET counter = ?2 WHERE id = ?1 AND counter = ?3')
    .bind(row.passkey, authenticationInfo.newCounter, row.counter).run();
  if (!meta.changes) throw new HttpError(409, 'That did not work. Please try again.');
  return row;
}

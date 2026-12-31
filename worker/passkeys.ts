// Passkeys: adding one to an account, signing in with it, and removing one.
import { generateAuthenticationOptions, generateRegistrationOptions, verifyRegistrationResponse, type RegistrationResponseJSON } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import type { PasskeyInfo, Session } from '../app/src/contract';
import { answeredWith, passkeysOf, refused, remember, site, useChallenge } from './challenges';
import { HttpError, type Context, type Signed } from './http';
import { ifProven, proofIn } from './proof';
import { hangUp } from './hub';
import { endOthers, openSession } from './sessions';

type Body = Record<string, unknown>;

export async function passkeyOptions(c: Signed) {
  const options = await generateRegistrationOptions({
    rpName: 'Backgammon',
    rpID: site(c).rpID,
    userID: new TextEncoder().encode(c.user.id),
    userName: c.user.name,
    userDisplayName: c.user.name,
    attestationType: 'none',
    excludeCredentials: await passkeysOf(c, c.user.id),
    // Signing in asks for no name, so the device has to find the passkey by itself.
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  await remember(c, options.challenge, c.user.id);
  return options;
}

export async function addPasskey(c: Signed, body: Body): Promise<{ ok: true }> {
  const expectedChallenge = await useChallenge(c, body, c.user.id);
  const { rpID, origin } = site(c);
  const { registrationInfo } = await verifyRegistrationResponse({
    response: body as unknown as RegistrationResponseJSON, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
  }).catch(() => { throw refused(); });
  if (!registrationInfo) throw refused();
  const { id, publicKey, counter, transports } = registrationInfo.credential;
  const [added] = await ifProven(c, await proofIn(c, body), [c.db.prepare(
    'INSERT INTO passkeys (id, user_id, public_key, counter, transports, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (id) DO NOTHING',
  ).bind(id, c.user.id, isoBase64URL.fromBuffer(publicKey), counter, JSON.stringify(transports ?? []), Date.now())]);
  if (!added.meta.changes) throw new HttpError(409, 'This passkey could not be added.');
  return { ok: true };
}

export async function signInOptions(c: Context) {
  const options = await generateAuthenticationOptions({ rpID: site(c).rpID, allowCredentials: [], userVerification: 'required' });
  await remember(c, options.challenge, null);
  return options;
}

export async function signInWithPasskey(c: Context, body: Body): Promise<Session> {
  const user = await answeredWith(c, body, null);
  return openSession(c, user, { passkey: user.passkey });
}

/** Oldest first. */
export async function listPasskeys(c: Signed): Promise<PasskeyInfo[]> {
  const { results } = await c.db.prepare('SELECT id, created_at AS createdAt FROM passkeys WHERE user_id = ?1 ORDER BY created_at').bind(c.user.id).all<PasskeyInfo>();
  return results;
}

/** Signs out the other devices too: one of them may be why it is removed, and could add another at once. */
export async function removePasskey(c: Signed, id: string, body: Body): Promise<{ ok: true }> {
  const [removed] = await ifProven(c, await proofIn(c, body), [
    c.db.prepare('DELETE FROM passkeys WHERE id = ?1 AND user_id = ?2').bind(id, c.user.id),
    ...endOthers(c),
  ], id);
  hangUp(c, c.user.id);
  if (!removed.meta.changes) throw new HttpError(404, 'This passkey is no longer there.');
  return { ok: true };
}

// Web Push: encrypts a message for one device (RFC 8291) and signs who sends it (VAPID, RFC 8292). WebCrypto only.

export interface Subscription { endpoint: string; p256dh: string; auth: string }
/** The key pair of this server as a JWK, kept as a secret. Devices accept messages only from the key they subscribed to. */
export type ServerKey = JsonWebKey & { x: string; y: string; d: string };

type Bytes = Uint8Array<ArrayBuffer>;
const text = (s: string): Bytes => new Uint8Array(new TextEncoder().encode(s));
const bytes = (s: string): Bytes => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (ch) => ch.charCodeAt(0));
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const join = (...parts: Bytes[]): Bytes => new Uint8Array(parts.flatMap((p) => [...p]));
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };

export const publicKey = ({ x, y }: ServerKey) => b64(join(new Uint8Array([4]), bytes(x), bytes(y)));

async function derive(secret: Bytes, salt: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** `sender` and `salt` are new for every message; only the test passes its own. */
export async function encrypt(
  message: string, to: Pick<Subscription, 'p256dh' | 'auth'>,
  sender?: CryptoKeyPair, salt: Bytes = crypto.getRandomValues(new Uint8Array(16)),
): Promise<Bytes> {
  const pair = sender ?? await crypto.subtle.generateKey(CURVE, true, ['deriveBits']) as CryptoKeyPair;
  const theirs = bytes(to.p256dh);
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer);
  const device = await crypto.subtle.importKey('raw', theirs, CURVE, false, []);
  // The Workers types call this field $public; the runtime wants the standard name.
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: device } as never, pair.privateKey, 256));
  const secret = await derive(shared, bytes(to.auth), join(text('WebPush: info\0'), theirs, ours), 32);
  const [key, nonce] = await Promise.all([
    derive(secret, salt, text('Content-Encoding: aes128gcm\0'), 16),
    derive(secret, salt, text('Content-Encoding: nonce\0'), 12),
  ]);
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, join(text(message), new Uint8Array([2]))); // 2 = last record
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, new Uint8Array(sealed)); // record size 4096
}

const HALF_DAY = 12 * 3600;
async function signature(endpoint: string, key: ServerKey, contact: string): Promise<string> {
  const part = (o: object) => b64(text(JSON.stringify(o)));
  const claims = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + HALF_DAY, sub: contact })}`;
  const { kty, crv, x, y, d } = key;
  const signer = await crypto.subtle.importKey('jwk', { kty, crv, x, y, d }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return `vapid t=${claims}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer, text(claims)))}, k=${publicKey(key)}`;
}

/** Addresses come from the device, so without this list anyone could make the Worker call any server. */
const SERVICES = /^https:\/\/(fcm\.googleapis\.com|([\w-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com)\//;
export const isPushService = (endpoint: string) => SERVICES.test(endpoint);

/** `gone`: the device no longer wants messages at this address. */
export async function send(to: Subscription, message: string, key: ServerKey, contact: string): Promise<'sent' | 'gone'> {
  const res = await fetch(to.endpoint, {
    method: 'POST',
    redirect: 'manual', // it could lead away from SERVICES
    headers: {
      authorization: await signature(to.endpoint, key, contact),
      'content-encoding': 'aes128gcm',
      'content-type': 'application/octet-stream',
      ttl: String(24 * 3600), // after a day the news is old
      urgency: 'high',
    },
    body: await encrypt(message, to),
  });
  if (res.status === 404 || res.status === 410) return 'gone';
  if (!res.ok) throw new Error(`push service: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return 'sent';
}

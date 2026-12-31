// A device that receives notifications: its address, its keys, and the decryption of RFC 8291 that browsers do.
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const bytes = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));
const b64 = (b: ArrayBuffer | Uint8Array) => Buffer.from(b as Uint8Array).toString('base64url');

async function hkdf(secret: ArrayBuffer | Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8);
}

export async function device() {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  const own = new Uint8Array(await crypto.subtle.exportKey('raw', publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const path = `/fcm/send/${crypto.randomUUID()}`;
  return {
    path,
    subscription: { endpoint: `https://fcm.googleapis.com${path}`, p256dh: b64(own), auth: b64(auth) },
    async open(message: Buffer): Promise<string> {
      const body = new Uint8Array(message);
      const [salt, sender, sealed] = [body.slice(0, 16), body.slice(21, 86), body.slice(86)];
      const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', sender, CURVE, false, []) }, privateKey, 256);
      const secret = await hkdf(shared, auth, new Uint8Array(Buffer.concat([Buffer.from('WebPush: info\0'), own, sender])), 32);
      const key = await crypto.subtle.importKey('raw', await hkdf(secret, salt, new Uint8Array(Buffer.from('Content-Encoding: aes128gcm\0')), 16), 'AES-GCM', false, ['decrypt']);
      const iv = await hkdf(secret, salt, new Uint8Array(Buffer.from('Content-Encoding: nonce\0')), 12);
      const text = Buffer.from(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, sealed));
      return text.subarray(0, -1).toString(); // without the mark of the last record
    },
  };
}
export { b64, bytes, CURVE };

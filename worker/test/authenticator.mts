// A passkey made of plain WebCrypto, so that the API tests need no browser. It answers as a phone would.
const b64 = (bytes: ArrayBuffer | Uint8Array) => Buffer.from(bytes as Uint8Array).toString('base64url');
const sha = async (data: string | Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', Buffer.from(data as string)));
const text = (s: string) => Buffer.concat([Buffer.from([0x60 | s.length]), Buffer.from(s)]);

/** WebAuthn wants the signature as DER, WebCrypto gives r and s side by side. */
function der(raw: Uint8Array) {
  const int = (n: Uint8Array) => {
    let v = Buffer.from(n);
    while (v.length > 1 && v[0] === 0 && v[1] < 0x80) v = v.subarray(1);
    if (v[0] >= 0x80) v = Buffer.concat([Buffer.from([0]), v]);
    return Buffer.concat([Buffer.from([2, v.length]), v]);
  };
  const body = Buffer.concat([int(raw.subarray(0, 32)), int(raw.subarray(32))]);
  return Buffer.concat([Buffer.from([0x30, body.length]), body]);
}

export async function authenticator(origin: string) {
  const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const { x, y } = await crypto.subtle.exportKey('jwk', publicKey);
  const id = crypto.getRandomValues(new Uint8Array(16));
  const clientData = (type: string, challenge: string, from: string) => Buffer.from(JSON.stringify({ type, challenge, origin: from, crossOrigin: false }));
  /** Flags: present and verified; 0x40 = a new key follows. */
  const data = async (flags: number, counter: number) => {
    const count = Buffer.alloc(4);
    count.writeUInt32BE(counter);
    return Buffer.concat([await sha(new URL(origin).hostname), Buffer.from([flags]), count]);
  };
  const answer = (response: object) => ({ id: b64(id), rawId: b64(id), type: 'public-key', clientExtensionResults: {}, response });
  return {
    id: b64(id),
    async create({ challenge }: { challenge: string }, from = origin) {
      const coordinate = (n: string) => Buffer.concat([Buffer.from([0x58, 32]), Buffer.from(n, 'base64url')]);
      // CBOR: { 1: 2 (EC), 3: -7 (ES256), -1: 1 (P-256), -2: x, -3: y }
      const key = Buffer.concat([Buffer.from([0xa5, 1, 2, 3, 0x26, 0x20, 1, 0x21]), coordinate(x!), Buffer.from([0x22]), coordinate(y!)]);
      const auth = Buffer.concat([await data(0x45, 0), Buffer.alloc(16), Buffer.from([0, id.length]), id, key]);
      const attestation = Buffer.concat([Buffer.from([0xa3]), text('fmt'), text('none'), text('attStmt'), Buffer.from([0xa0]), text('authData'), Buffer.from([0x58, auth.length]), auth]);
      return answer({ clientDataJSON: b64(clientData('webauthn.create', challenge, from)), attestationObject: b64(attestation), transports: ['internal'] });
    },
    async get({ challenge }: { challenge: string }, { counter = 0, from = origin } = {}) {
      const client = clientData('webauthn.get', challenge, from);
      const auth = await data(0x05, counter);
      const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, Buffer.concat([auth, await sha(client)]));
      return answer({ clientDataJSON: b64(client), authenticatorData: b64(auth), signature: b64(der(new Uint8Array(signature))) });
    },
  };
}

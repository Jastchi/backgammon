/** A seal, a number or a secret: 32 bytes as hex. */
export const isHash = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);

// SHA-256 as hex, for fair dice. Own code because rolling is synchronous and crypto.subtle is not.
const primes = (n: number) => {
  const found: number[] = [];
  for (let i = 2; found.length < n; i++) if (found.every((p) => i % p)) found.push(i);
  return found;
};
const fraction = (x: number) => Math.floor((x % 1) * 2 ** 32) >>> 0;
const K = primes(64).map((p) => fraction(Math.cbrt(p)));
const H = primes(8).map((p) => fraction(Math.sqrt(p)));
const rotate = (x: number, by: number) => (x >>> by) | (x << (32 - by));

/** SHA-256 of a text whose characters are bytes (ASCII, or UTF-8 spelled out byte by byte), as hex. */
export function sha256Hex(text: string): string {
  const words = new Uint32Array((((text.length + 8) >> 6) + 1) * 16);
  // Anything larger would spill into its neighbour, and two texts could get the same hash.
  if (/[^\0-\xff]/.test(text)) throw new Error('Only bytes can be hashed.');
  for (let i = 0; i < text.length; i++) words[i >> 2] |= text.charCodeAt(i) << (24 - (i % 4) * 8);
  words[text.length >> 2] |= 0x80 << (24 - (text.length % 4) * 8);
  words[words.length - 1] = text.length * 8;
  const hash = Uint32Array.from(H);
  const w = new Uint32Array(64);
  for (let block = 0; block < words.length; block += 16) {
    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i++) {
      w[i] = i < 16 ? words[block + i]
        : w[i - 16] + (rotate(w[i - 15], 7) ^ rotate(w[i - 15], 18) ^ (w[i - 15] >>> 3))
          + w[i - 7] + (rotate(w[i - 2], 17) ^ rotate(w[i - 2], 19) ^ (w[i - 2] >>> 10));
      const t1 = (h + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [a, b, c, d, e, f, g, h] = [(t1 + t2) | 0, a, b, c, (d + t1) | 0, e, f, g];
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { hash[i] += v; });
  }
  return Array.from(hash, (v) => v.toString(16).padStart(8, '0')).join('');
}


// Boards to learn from: games played from well to wildly, and what other plays would have led to.
//   node --import ../../app/test/resolve.mjs positions.mts contact|race SEED COUNT FILE
// Each board is 26 bytes, seen by the player about to roll (see engine.ts).
import { writeFileSync } from 'node:fs';
import { evaluate } from '../../app/src/analysis/engine.ts';
import { worthOf } from '../../app/src/analysis/chances.ts';
import { replies } from '../../app/src/analysis/replies.ts';
import { count, flip, isRace, sideOf, type Side } from '../../app/src/analysis/side.ts';
import { startPosition } from '../../app/src/rules.ts';

const [, , kind, seed, wanted, file] = process.argv;
let state = Number(seed) * 7919 + 1;
const random = () => {
  state = (state + 0x6D2B79F5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const upTo = (n: number) => Math.floor(random() * n);
const roll = (s: Side) => replies(s, 1 + upTo(6), 1 + upTo(6));
const over = (s: Side) => { const { off, theirOff } = count(s); return off === 15 || theirOff === 15; };
const WORTH = [1, 2, 3, -1, -2, -3];

/** Two camps that have passed each other, from far away to nearly home, some with checkers off. */
function camps(): Side {
  const s = new Int8Array(26);
  const cut = 6 + upTo(13);
  for (const by of [1, -1]) {
    const reach = Math.max(3, Math.min(by === 1 ? cut : 24 - cut, 3 + upTo(20)));
    const checkers = random() < 0.6 ? 15 : 1 + upTo(15);
    for (let i = 0; i < checkers; i++) {
      const p = 1 + Math.floor(Math.min(random(), random() < 0.5 ? 1 : random()) * reach);
      s[by === 1 ? p : 25 - p] += by;
    }
  }
  return s;
}

const total = Number(wanted);
const out = new Int8Array(26 * total);
let n = 0;
const seen = new Set<string>();
function put(s: Side) {
  const key = String.fromCharCode(...s.map((x) => x + 20));
  if (n >= total || over(s) || isRace(s) !== (kind === 'race') || seen.has(key)) return;
  seen.add(key);
  out.set(s, 26 * n++);
}
while (n < total) {
  let s = kind === 'race' && random() < 0.65 ? camps() : sideOf(startPosition(), 'w');
  const wild = random() < 0.3 ? 0.5 : random() < 0.5 ? 0.15 : 0.03;
  // Some games begin after a number of random moves, for boards that good play never sees.
  if (kind === 'contact' && random() < 0.15) for (let k = upTo(32); k > 0 && !count(s).off && !count(s).theirOff; k--) { const next = roll(s); s = flip(next.length ? next[upTo(next.length)] : s); }
  while (!over(s) && (kind === 'race' || !isRace(s))) {
    put(s);
    const next = roll(s);
    if (!next.length) { s = flip(s); continue; }
    const best = next.map((x) => ({ x, value: worthOf(evaluate(flip(x)), WORTH) })).reduce((a, b) => (b.value < a.value ? b : a)).x;
    for (let k = 0; k < 2; k++) put(flip(next[upTo(next.length)]));
    s = flip(random() < wild ? next[upTo(next.length)] : best);
  }
}
writeFileSync(file, out);

// Decisions with the features of every good play and what it is worth, to learn what the features are worth.
//   node --import ../../app/test/resolve.mjs reasons.mts SEED COUNT FILE.json      then: python reasons.py FILE.json...
import { writeFileSync } from 'node:fs';
import { evaluate, futuresFar } from '../../app/src/analysis/engine.ts';
import { average, flipChances, worthOf } from '../../app/src/analysis/chances.ts';
import { replies } from '../../app/src/analysis/replies.ts';
import { count, flip, isRace, sideOf } from '../../app/src/analysis/side.ts';
import { featuresOf } from '../../app/src/analysis/features.ts';
import { startPosition } from '../../app/src/rules.ts';

const [, , seed, wanted, file] = process.argv;
const WORTH = [1, 2, 3, -1, -2, -3];
let state = Number(seed) * 7919 + 3;
const random = () => {
  state = (state + 0x6D2B79F5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const upTo = (n: number) => Math.floor(random() * n);
const out: { race: boolean; plays: { value: number; features: Record<string, number> }[] }[] = [];
while (out.length < Number(wanted)) {
  let s = sideOf(startPosition(), 'w');
  for (let turn = 0; turn < 80 && count(s).off < 15 && count(s).theirOff < 15; turn++) {
    const next = replies(s, 1 + upTo(6), 1 + upTo(6)).map((x) => ({ x, value: -worthOf(evaluate(flip(x)), WORTH) })).sort((a, b) => b.value - a.value);
    if (next.length > 1 && random() < 0.25) {
      // The best, and some of the others that somebody might play.
      const some = next.filter((x, i) => i === 0 || (next[0].value - x.value < 0.4 && random() < 6 / next.length));
      const plays = [];
      for (const { x } of some) {
        const rolls = await futuresFar(flip(x), WORTH, 1, async () => {});
        plays.push({ value: worthOf(flipChances(average(rolls)), WORTH), features: featuresOf(s, { side: x, next: rolls }) });
      }
      if (plays.length > 1) out.push({ race: isRace(s), plays });
    }
    s = flip(next.length ? next[random() < 0.2 ? upTo(Math.min(6, next.length)) : 0].x : s);
  }
}
writeFileSync(file, JSON.stringify(out));

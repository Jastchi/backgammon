// Measures the app's engine against GNU Backgammon on decisions it has not learned from.
//   node --import ../../app/test/resolve.mjs exam.mts make           writes exam.bin and exam.json; then judge exam.bin (2 plies)
//   node --import ../../app/test/resolve.mjs exam.mts mark ROLLS N   marks N decisions, looking ROLLS ahead
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { evaluate, futuresFar } from '../../app/src/analysis/engine.ts';
import { average, worthOf } from '../../app/src/analysis/chances.ts';
import { replies } from '../../app/src/analysis/replies.ts';
import { count, flip, sideOf, type Side } from '../../app/src/analysis/side.ts';
import { startPosition } from '../../app/src/rules.ts';

const WORTH = [1, 2, 3, -1, -2, -3];
const [, , what, rolls = '2', wanted = '400'] = process.argv;
let state = 987654321;
const random = () => {
  state = (state + 0x6D2B79F5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const upTo = (n: number) => Math.floor(random() * n);

if (what === 'make') {
  const boards: number[] = [];
  const decisions: { from: number; plays: number }[] = [];
  while (decisions.length < 1500) {
    let s: Side = sideOf(startPosition(), 'w');
    const at = [upTo(12), 12 + upTo(16), 28 + upTo(25)];
    for (let turn = 0; turn < 80 && count(s).off < 15 && count(s).theirOff < 15; turn++) {
      const next = replies(s, 1 + upTo(6), 1 + upTo(6)).map((x) => ({ x, value: -worthOf(evaluate(flip(x)), WORTH) })).sort((a, b) => b.value - a.value);
      if (at.includes(turn) && next.length > 1) {
        const plays = next.slice(0, 24);
        decisions.push({ from: boards.length / 26, plays: plays.length });
        for (const { x } of plays) boards.push(...flip(x));
      }
      s = flip(next.length ? next[random() < 0.25 ? upTo(Math.min(5, next.length)) : 0].x : s);
    }
  }
  writeFileSync('exam.bin', Int8Array.from(boards));
  writeFileSync('exam.json', JSON.stringify(decisions));
  console.log(decisions.length, 'decisions,', boards.length / 26, 'boards');
} else {
  const boards = new Int8Array(readFileSync('exam.bin'));
  const truth = new Float32Array(boards.length / 26);
  for (const file of readdirSync('.').filter((f) => f.startsWith('exam.bin.2.'))) {
    const x = new Float32Array(new Uint8Array(readFileSync(file)).buffer);
    for (let i = 0; i < x.length / 5; i++) truth[Number(file.split('.')[3]) + i] = -(2 * x[5 * i] - 1 + x[5 * i + 1] + x[5 * i + 2] - x[5 * i + 3] - x[5 * i + 4]);
  }
  const sum = { decisions: 0, lost: 0, blamed: 0, overlooked: 0, mistakes: 0 };
  for (const { from, plays } of JSON.parse(readFileSync('exam.json', 'utf8')).slice(0, Number(wanted)) as { from: number; plays: number }[]) {
    const all = Array.from({ length: plays }, (_, k) => { const s = boards.slice(26 * (from + k), 26 * (from + k + 1)); return { s, real: truth[from + k], value: -worthOf(evaluate(s), WORTH) }; });
    const top = Math.max(...all.map((x) => x.real));
    const quick = Math.max(...all.map((x) => x.value));
    const close = all.sort((a, b) => b.value - a.value).filter((x, k) => k < 2 || (k < 8 && quick - x.value < 0.24));
    if (Number(rolls)) for (const x of close) x.value = -worthOf(average(await futuresFar(x.s, WORTH, Number(rolls), async () => {})), WORTH);
    const best = close.reduce((a, b) => (b.value > a.value ? b : a));
    sum.decisions++;
    sum.lost += top - best.real;
    for (const x of close) {
      const [said, real] = [best.value - x.value, top - x.real];
      if (said >= 0.04 && real < 0.02) sum.blamed++;
      if (real >= 0.08) { sum.mistakes++; if (said < 0.04) sum.overlooked++; }
    }
  }
  console.log({ ...sum, lost: (sum.lost / sum.decisions).toFixed(4) });
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import {
  applyMove, expandDice, homeSafe, isTurnComplete, legalMoves, pipCount, rollDie, startPosition, takeOff,
} from '../src/rules.ts';
import { createMatch, startGame } from '../src/match.ts';
import { board } from './board.ts';

const short = (moves: { from: number; to: number; die: number }[]) => moves.map((m) => `${m.from}/${m.to}(${m.die})`).sort();

test('start position: 15 checkers and 167 pips each', () => {
  const p = startPosition();
  assert.equal(p.pts.filter((n) => n > 0).reduce((a, b) => a + b, 0), 15);
  assert.equal(p.pts.filter((n) => n < 0).reduce((a, b) => a - b, 0), 15);
  assert.equal(pipCount(p, 'w'), 167);
  assert.equal(pipCount(p, 'b'), 167);
  assert.equal(pipCount({ ...p, bar: { w: 1, b: 0 } }, 'w'), 192);
});

test('doubles give four dice', () => {
  assert.deepEqual(expandDice([3, 3]), [3, 3, 3, 3]);
  assert.deepEqual(expandDice([3, 1]), [3, 1]);
});

test('a hit sends the blot to the bar, and the bar enters first', () => {
  const p = board({ 10: 1, 24: 1 }, { 7: 1, 1: 2 });
  const hit = legalMoves(p, 'w', [3, 2]).find((m) => m.from === 10 && m.to === 7)!;
  const n = applyMove(p, 'w', hit);
  assert.equal(n.bar.b, 1);
  assert.equal(n.pts[7], 1);
  assert.equal(p.pts[7], -1, 'the position given is not changed');
  assert.deepEqual(short(legalMoves(n, 'b', [1, 2])), ['0/1(1)', '0/2(2)']);
});

test('a point held by two is blocked', () => {
  assert.deepEqual(legalMoves(board({ 10: 1 }, { 7: 2 }), 'w', [3]), []);
});

test('bearing off: exact, or overshooting from the farthest point only, with everyone home', () => {
  assert.deepEqual(short(legalMoves(board({ 3: 1, 2: 1 }, {}), 'w', [6, 5])), ['3/0(5)', '3/0(6)']);
  assert.deepEqual(short(legalMoves(board({ 5: 1, 3: 1 }, {}), 'w', [3])), ['3/0(3)', '5/2(3)']);
  assert.ok(legalMoves(board({ 6: 1, 3: 1, 22: 1 }, {}), 'w', [3]).every((m) => m.to !== 0));
  assert.deepEqual(short(legalMoves(board({}, { 22: 1, 23: 1 }), 'b', [6, 5])), ['22/25(5)', '22/25(6)']);
});

test('both dice must be played when some order allows it', () => {
  const p = board({ 13: 1, 9: 1 }, { 7: 2, 3: 2, 4: 2 });
  // 13/8 (5) then 8/2 (6) works; 9/4, 9/3 and 13/7 are blocked, so the 5 has to come first.
  assert.deepEqual(short(legalMoves(p, 'w', [6, 5])), ['13/8(5)']);
});

test('when only one die can be played it must be the larger', () => {
  // Either 10/4 or 10/8 works, but both continue to 2, which is blocked.
  assert.deepEqual(short(legalMoves(board({ 10: 1 }, { 2: 2 }), 'w', [6, 2])), ['10/4(6)']);
  // The larger one is blocked: the smaller has to be played.
  assert.deepEqual(short(legalMoves(board({ 10: 1 }, { 2: 2, 4: 2 }), 'w', [6, 2])), ['10/8(2)']);
});

test('home and safe: every checker home, and nobody left who could hit one', () => {
  assert.ok(homeSafe(board({ 6: 2, 3: 2 }, { 20: 2 }), 'w'));
  assert.ok(homeSafe(board({ 5: 2 }, { 6: 1, 19: 2 }), 'w'), 'the other one is past, though not home');
  assert.ok(!homeSafe(board({ 7: 1, 3: 2 }, { 20: 2 }), 'w'), 'not all home');
  assert.ok(!homeSafe(board({ 6: 2, 3: 2 }, { 2: 2, 20: 2 }), 'w'), 'someone is behind');
  assert.ok(!homeSafe(board({ 6: 2 }, { 20: 2 }, { bar: { w: 0, b: 1 } }), 'w'), 'someone is on the bar');
  assert.ok(homeSafe(board({ 3: 2, 13: 5 }, { 19: 2, 22: 2 }), 'b'), 'the same from the other side');
  assert.ok(!homeSafe(board({ 3: 2, 21: 1 }, { 19: 2, 22: 2 }), 'b'));
});

test('taking off: a checker with every die, or not at all', () => {
  const off = (w: Record<number, number>, dice: number[], gone = 0) => takeOff(board(w, { 20: 2 }, { off: { w: gone, b: 0 } }), 'w', dice)?.map((m) => `${m.from}(${m.die})`) ?? null;
  assert.deepEqual(off({ 6: 2, 3: 2 }, [6, 3])?.sort(), ['3(3)', '6(6)']);
  assert.deepEqual(off({ 3: 1, 1: 3 }, [6, 2]), ['3(6)', '1(2)'], 'the larger die has to go first');
  assert.equal(off({ 3: 5 }, [3, 3, 3, 3])?.length, 4);
  assert.equal(off({ 3: 2 }, [3, 3, 3, 3], 13)?.length, 2, 'the last checker ends it');
  assert.equal(off({ 6: 2, 5: 2 }, [6, 1]), null, 'the 1 takes nothing off');
  assert.equal(takeOff(board({ 5: 2 }, { 19: 2, 22: 2 }), 'b', [6, 3])?.length, 2, 'the same from the other side');
  // Filling the gap is a little better here. It is taken off all the same.
  assert.equal(off({ 1: 5, 2: 1, 3: 8, 4: 1 }, [4, 2])?.length, 2);
});

test('bearing off the last checker ends the turn, dice left or not', () => {
  const p = board({ 1: 1 }, {}, { off: { w: 14, b: 0 } });
  const n = applyMove(p, 'w', legalMoves(p, 'w', [6, 6, 6, 6])[0]);
  assert.equal(n.off.w, 15);
  assert.ok(isTurnComplete(n, 'w', [6, 6, 6]));
});

test('the search stays far below the 10 ms the Worker has', () => {
  // Doubles where not all four can be played defeat the early exit; try many random positions for the worst case.
  let seed = 1;
  const rng = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const samples: number[] = [];
  for (let i = 0; i < 3000; i++) {
    const w: Record<number, number> = {};
    const b: Record<number, number> = {};
    for (let k = 0; k < 15; k++) { const p = 1 + Math.floor(rng() * 24); w[p] = (w[p] ?? 0) + 1; }
    for (let k = 0; k < 7; k++) { const p = 1 + Math.floor(rng() * 24); if (!w[p]) b[p] = 2; }
    const p = board(w, b);
    const die = 1 + Math.floor(rng() * 6);
    // Computing time, which is what the Worker's limit counts: other programs on this machine must not matter.
    // The best of three, because a pause of the engine itself says nothing about the search.
    samples.push(Math.min(...[1, 2, 3].map(() => {
      const start = process.cpuUsage();
      legalMoves(p, 'w', [die, die, die, die]);
      return process.cpuUsage(start).user / 1000;
    })));
  }
  samples.sort((x, y) => x - y);
  const p999 = samples[Math.floor(samples.length * 0.999)];
  console.log(`legalMoves for doubles: median ${samples[1500].toFixed(3)} ms, p99.9 ${p999.toFixed(3)} ms, max ${samples.at(-1)!.toFixed(3)} ms`);
  assert.ok(p999 < 5);
});

test('dice from the server RNG are uniform and independent; the opening roll favours nobody', () => {
  const rng = () => webcrypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32; // same source as the Worker
  const N = 120_000;
  const face = Array<number>(7).fill(0);
  const pair = Array<number>(36).fill(0);
  let white = 0;
  const fresh = createMatch({ length: 1, clock: null });
  for (let i = 0; i < N; i++) {
    const [a, b] = [rollDie(rng), rollDie(rng)];
    face[a]++; face[b]++; pair[(a - 1) * 6 + b - 1]++;
    if (startGame(fresh, 0, rng).turn === 'w') white++;
  }
  const chi = (obs: number[], exp: number) => obs.reduce((s, o) => s + (o - exp) ** 2 / exp, 0);
  assert.ok(chi(face.slice(1), (2 * N) / 6) < 30, 'single die uniform (df=5)');
  assert.ok(chi(pair, N / 36) < 80, 'pairs uniform, so dice are independent (df=35)');
  assert.ok(Math.abs(white / N - 0.5) < 0.01, 'starter is a fair coin');
});

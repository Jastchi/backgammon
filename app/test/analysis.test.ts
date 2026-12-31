import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, turnsOf } from '../src/analysis/analyse.ts';
import { evaluate, futures, futuresFar } from '../src/analysis/engine.ts';
import { average } from '../src/analysis/chances.ts';
import { replies } from '../src/analysis/replies.ts';
import { flip, sideOf, type Side } from '../src/analysis/side.ts';
import { doubling, matchChance, type Stakes } from '../src/analysis/stakes.ts';
import { turnText } from '../src/match-ui/words.ts';
import type { LogEntry } from '../src/match.ts';
import { applyMove, other, startPosition, type Color, type Move, type Position } from '../src/rules.ts';
import { board } from './board.ts';

const moves = (...list: [number, number][]): Move[] => list.map(([from, to]) => ({ from, to, die: Math.abs(from - to) }));
const turn = (by: Color, dice: [number, number], ...list: [number, number][]): LogEntry => ({ by, type: 'turn', dice, moves: moves(...list) });
const near = (a: number[], b: number[], by = 0.001) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < by, `${a} is not ${b}`));

test('the nets are close to GNU Backgammon', () => {
  const close = (s: Side, win: number, gammon: number, lostGammon: number) => {
    const c = evaluate(s);
    near([c[0] + c[1] + c[2], c[1] + c[2], c[4] + c[5]], [win, gammon, lostGammon], 0.02);
  };
  close(sideOf(startPosition(), 'w'), 0.5215, 0.1539, 0.1299);
});

test('the end of a race is worked out exactly', () => {
  const win = (mine: Record<number, number>, theirs: Record<number, number>) => {
    const off = (x: Record<number, number>) => 15 - Object.values(x).reduce((a, b) => a + b);
    return evaluate(sideOf(board(mine, Object.fromEntries(Object.entries(theirs).map(([p, n]) => [25 - Number(p), n])), { off: { w: off(mine), b: off(theirs) } }), 'w'))[0];
  };
  near([win({ 1: 2 }, { 1: 1 })], [1]);
  near([win({ 1: 4 }, { 1: 2 })], [6 / 36]); // any double
  near([win({ 6: 2 }, { 1: 1 })], [4 / 36]); // 3-3 and above
  near([win({ 1: 3 }, { 1: 3 })], [31 / 36]); // lost only when I roll no double and they do
});

test('both colours see the same board from their own side', () => {
  const start = startPosition();
  assert.deepEqual(sideOf(start, 'w'), sideOf(start, 'b'));
  const p = applyMove(start, 'w', { from: 24, to: 18, die: 6 });
  assert.deepEqual(flip(sideOf(p, 'w')), sideOf(p, 'b'));
});

test('a game that is over is worth exactly what it pays', () => {
  assert.deepEqual(evaluate(sideOf(board({}, { 20: 15 }, { off: { w: 15, b: 0 } }), 'w')), [0, 1, 0, 0, 0, 0]);
  assert.deepEqual(evaluate(sideOf(board({}, { 3: 1, 20: 14 }, { off: { w: 15, b: 0 } }), 'w')), [0, 0, 1, 0, 0, 0]);
  assert.deepEqual(evaluate(sideOf(board({ 3: 2 }, {}, { off: { w: 13, b: 15 } }), 'w')), [0, 0, 0, 1, 0, 0]);
});

test('the fast move generator finds exactly what the rules allow, through whole games', () => {
  let seed = 11;
  const die = () => 1 + ((seed = (seed * 16807) % 2147483647) % 6);
  const text = (sides: Side[]) => sides.map(String).sort();
  let bearingOff = 0;
  for (let g = 0; g < 12; g++) {
    let pos = startPosition();
    let c: Color = 'w';
    while (pos.off.w < 15 && pos.off.b < 15) {
      const roll: [number, number] = [die(), die()];
      const turns = turnsOf(pos, c, roll);
      const quick = replies(sideOf(pos, c), ...roll);
      if (turns[0].moves.length) assert.deepEqual(text(quick), text(turns.map((t) => sideOf(t.position, c))), JSON.stringify({ pos, c, roll }));
      else assert.equal(quick.length, 0);
      if (pos.off[c]) bearingOff++;
      pos = turns[seed % turns.length].position;
      c = other(c);
    }
  }
  assert.ok(bearingOff > 50);
});

test('it finds the opening moves every book gives', () => {
  const book: [[number, number], Move[]][] = [
    [[3, 1], moves([8, 5], [6, 5])], [[4, 2], moves([8, 4], [6, 4])], [[6, 1], moves([13, 7], [8, 7])], [[5, 3], moves([8, 3], [6, 3])], [[6, 5], moves([24, 18], [18, 13])],
  ];
  const start = startPosition();
  const value = (s: Side) => { const [a, b, c, d, e, f] = average(futures(flip(s), [1, 2, 3, -1, -2, -3])); return d + 2 * e + 3 * f - a - 2 * b - 3 * c; };
  for (const [roll, best] of book) {
    const all = turnsOf(start, 'w', roll).map((t) => sideOf(t.position, 'w')).map((side) => ({ side, value: value(side) }));
    assert.deepEqual(all.sort((a, b) => b.value - a.value)[0].side, sideOf(best.reduce<Position>((p, m) => applyMove(p, 'w', m), start), 'w'), String(roll));
  }
});

test('two rolls ahead it finds moves that one roll ahead misses (checked by playing each out hundreds of times)', async () => {
  const money = [1, 2, 3, -1, -2, -3];
  const worse = async (side: number[]) => average(await futuresFar(flip(Int8Array.from(side)), money, 2, async () => {})).reduce((sum, x, i) => sum + x * money[i], 0);
  const cases = [
    [[0, 0, 0, 2, 3, 3, 4, 0, 0, 0, 0, 2, 0, 0, 0, -1, 0, -2, -2, -2, -4, -2, -2, 1, 0, 0], [0, 0, 2, 2, 2, 3, 2, 0, 1, 0, 0, 0, 0, 2, 0, -1, 0, -2, -2, -2, -4, -2, -2, 1, 0, 0]],
    [[0, 0, 3, 2, -2, 0, 3, 0, 3, 0, 0, 0, 0, 3, 0, 0, 1, 0, 0, -2, -3, -3, 0, -3, -2, 0], [0, 0, 3, 2, -2, 0, 3, 0, 2, 0, 0, 1, 0, 4, 0, 0, 0, 0, 0, -2, -3, -3, 0, -3, -2, 0]],
    [[0, -2, 4, 5, -2, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0, -2, 0, -6, 1, 0, 1, 0, -2, 0], [0, -2, 6, 3, -2, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0, -2, 0, -6, 1, 0, 1, 0, -2, 0]],
  ];
  for (const [best, other] of cases) assert.ok(await worse(best) < await worse(other), String(best));
});

test('chances at a match score', () => {
  const is = (x: number, y: number) => assert.ok(Math.abs(x - y) < 0.02, `${x} is not about ${y}`);
  is(matchChance(4, 4, true), 0.5);
  is(matchChance(1, 2, true), 0.69); // before the Crawford game
  is(matchChance(1, 2, false), 0.5); // after it the trailer doubles at once
  is(matchChance(2, 4, true), 0.67);
  assert.equal(matchChance(0, 3, true), 1);
  for (const [a, b] of [[1, 5], [3, 7], [2, 3]]) for (const c of [true, false]) is(matchChance(a, b, c) + matchChance(b, a, c), 1);
});

test('doubling: when to, and until when to take', () => {
  const plain = (win: number) => [{ share: 1, chances: [win * 0.9, win * 0.1, 0, (1 - win) * 0.9, (1 - win) * 0.1, 0] }];
  const right = (s: Stakes, win: number) => { const d = doubling(s, plain(win), 1, null); return { double: Math.min(d.taken, d.dropped) > d.roll, take: d.taken <= d.dropped }; };
  const even: Stakes = { mine: 7, theirs: 7, crawford: false, last: false };
  assert.deepEqual(right(even, 0.55), { double: false, take: true });
  assert.deepEqual(right(even, 0.71), { double: true, take: true });
  assert.deepEqual(right(even, 0.85), { double: true, take: false });
  // The other side needs one point: there is nothing to lose by doubling, whatever the position.
  assert.equal(right({ mine: 4, theirs: 1, crawford: false, last: true }, 0.4).double, true);
});

test('a double that can be turned round for nothing is worth no more than the match', () => {
  // I need 2 points and they need 3: once I have doubled, they double again at once, as losing 2 loses the match anyway.
  const { taken } = doubling({ mine: 2, theirs: 3, crawford: false, last: false }, [{ share: 1, chances: [0.6, 0.07, 0, 0.27, 0.06, 0] }], 1, null);
  near([taken], [0.67], 0.005);
});

const single = { length: 1, results: [{ winner: 'w' as const, points: 1, how: 'single' as const }] };
const match5 = { length: 5, results: single.results };

test('right and wrong moves are told apart, with the better move and why', async () => {
  const good = await analyse(single, 1, [turn('w', [3, 1], [8, 5], [6, 5])], { you: 'w', them: 'Mara' });
  assert.equal(good.length, 1);
  assert.deepEqual([good[0].grade, good[0].lost, good[0].better], ['best', 0, null]);
  assert.match(good[0].why.join(' '), /makes your 5 point/);

  const [bad] = await analyse(single, 1, [turn('w', [3, 1], [6, 3], [3, 2])], { you: 'w', them: 'Mara' });
  assert.equal(bad.grade, 'blunder');
  assert.ok(bad.lost > 0.05);
  assert.equal(turnText((bad.better as { moves: Move[] }).moves, 'w', 'w').split(', ').sort().join(), '6 to 5,8 to 5');
});

test('black’s decisions are judged like white’s', async () => {
  const [d] = await analyse(single, 1, [turn('b', [3, 1], [19, 22], [22, 23])], { you: 'b', them: 'Theo' });
  assert.equal(d.grade, 'blunder');
  assert.equal(turnText((d.better as { moves: Move[] }).moves, 'b', 'b').split(', ').sort().join(), '6 to 5,8 to 5');
});

test('both players are judged, but not where there was no choice', async () => {
  const log = [turn('w', [3, 1], [8, 5], [6, 5]), turn('b', [6, 4], [1, 7], [7, 11]), { by: 'w', type: 'turn', dice: [6, 6], moves: [] } as LogEntry];
  const seen = await analyse(single, 1, log.slice(0, 2), { you: 'b', them: 'Theo' });
  assert.deepEqual(seen.map((d) => [d.entry, d.by]), [[0, 'w'], [1, 'b']]);
});

test('the weightiest reason comes first, and what it costs is said too', async () => {
  const log = [turn('w', [6, 2], [24, 18], [13, 11]), turn('b', [3, 1], [17, 18], [17, 20])];
  const [, reply] = await analyse(single, 1, log, { you: 'b', them: 'Theo' });
  assert.match(reply.why.join(' '), /In return it/);
  assert.ok(reply.why.findIndex((x) => x.startsWith('In return')) > 0);
});

test('what a move was for, said about either player', async () => {
  const log = [turn('w', [3, 1], [8, 5], [6, 5]), turn('b', [6, 4], [1, 7], [7, 11])];
  const ideas = async (you: Color) => (await analyse(single, 1, log, { you, them: 'Theo' })).map((d) => d.idea ?? '');
  const [mine, theirs] = await ideas('w');
  assert.match(mine, /^block Theo’s way with your 5 point/);
  assert.match(theirs, /bring a back checker out of your home/);
  const [first, second] = await ideas('b');
  assert.match(first, /^block your way with Theo’s 5 point \(20 on the board\)/);
  assert.match(second, /bring a back checker out of Theo’s home/);
});

/** White has made a wall and black is on the bar, as good as lost. */
const crushing: LogEntry[] = [
  turn('w', [3, 1], [8, 5], [6, 5]), turn('b', [6, 5], [12, 18], [12, 17]), turn('w', [4, 4], [24, 20], [24, 20], [13, 9], [13, 9]),
  turn('b', [2, 1], [1, 2], [2, 4]), turn('w', [5, 1], [9, 4], [5, 4]), turn('b', [6, 3], [0, 3], [12, 18]),
];

test('doubling, taking and dropping are judged', async () => {
  const double: LogEntry = { by: 'w', type: 'double', value: 2 };
  const early = (await analyse(match5, 1, [...crushing.slice(0, 2), double], { you: 'w', them: 'Mara' })).at(-1)!;
  assert.equal(early.kind, 'double');
  const drop: LogEntry = { by: 'b', type: 'drop', value: 1 };
  const wrong = (await analyse(match5, 1, [turn('w', [2, 1], [13, 11], [6, 5]), turn('b', [4, 2], [17, 21], [19, 21]), double, drop], { you: 'b', them: 'Theo' })).at(-1)!;
  assert.deepEqual([wrong.kind, wrong.better], ['drop', { by: 'b', type: 'take', value: 2 }]);
  assert.notEqual(wrong.grade, 'best');
  assert.match(wrong.why.join(' '), /enough to play on/);
});

test('a missed double is noticed, but not in a single game', async () => {
  const log = [...crushing, turn('w', [2, 1], [6, 4], [6, 5])];
  assert.ok((await analyse(match5, 1, log, { you: 'w', them: 'Mara' })).some((d) => d.kind === 'roll' && d.better?.type === 'double'));
  assert.ok((await analyse(single, 1, log, { you: 'w', them: 'Mara' })).every((d) => d.kind === 'move'));
});

test('a turn in few words', () => {
  assert.equal(turnText(moves([24, 18], [18, 13]), 'w', 'w'), '24 to 13');
  assert.equal(turnText(moves([13, 9], [13, 9], [6, 2], [6, 2]), 'w', 'w'), '13 to 9 (2 times), 6 to 2 (2 times)');
  assert.equal(turnText(moves([0, 4], [20, 25]), 'b', 'b'), 'bar to 21, 5 to off');
});

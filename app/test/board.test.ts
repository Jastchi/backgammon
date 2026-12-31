import test from 'node:test';
import assert from 'node:assert/strict';
import { boardGeometry, barSpot, stackSpot, traySpot } from '../src/board/geometry.ts';
import { obvious, reachable, hitPoints } from '../src/board/moves.ts';
import { arrange } from '../src/board/pieces.ts';
import { arrows } from '../src/board/trail.ts';
import { advance, gameSteps, settled, theirTrail, usedDice } from '../src/match-ui/playback.ts';
import { forward, jump, run, sceneOf, tick } from '../src/match-ui/reel.ts';
import { act, createMatch, startGame, type Match } from '../src/match.ts';
import { applyMove, expandDice, legalMoves, startPosition, type Color, type Move, type Position } from '../src/rules.ts';

function position(w: Record<number, number>, b: Record<number, number>, extra: Partial<Position> = {}): Position {
  const pts = Array<number>(25).fill(0);
  for (const [p, n] of Object.entries(w)) pts[+p] = n;
  for (const [p, n] of Object.entries(b)) pts[+p] = -n;
  const count = (o: Record<number, number>) => Object.values(o).reduce((a, n) => a + n, 0);
  const bar = extra.bar ?? { w: 0, b: 0 };
  return { pts, bar, off: { w: 15 - count(w) - bar.w, b: 15 - count(b) - bar.b } };
}
const targets = (pos: Position, dice: number[], from: number, c: Color = 'w') =>
  Object.fromEntries((reachable(pos, c, dice).get(from) ?? []).map((t) => [t.to, t.path.map((m) => m.die)]));

test('one checker can go on with the second die', () => {
  assert.deepEqual(targets(startPosition(), [6, 4], 24), { 18: [6], 20: [4], 14: [4, 6] });
});
test('no combined move when both stops in between are held', () => {
  assert.deepEqual(targets(position({ 24: 1 }, { 21: 2, 22: 2 }), [2, 3], 24), {});
  assert.deepEqual(targets(position({ 24: 1 }, { 21: 2 }), [2, 3], 24), { 19: [2, 3], 22: [2] });
});
test('doubles go up to four steps and stop at a block', () => {
  assert.deepEqual(targets(startPosition(), [3, 3, 3, 3], 24), { 21: [3], 18: [3, 3], 15: [3, 3, 3] });
});
test('of two equal routes the one that hits is taken', () => {
  assert.deepEqual(targets(position({ 24: 1, 6: 2 }, { 20: 1, 1: 2 }), [3, 4], 24)[17], [4, 3]);
});
test('from the bar only entering counts, then going on', () => {
  const pos = position({ 6: 5 }, { 20: 2 }, { bar: { w: 1, b: 0 } });
  assert.deepEqual([...reachable(pos, 'w', [5, 3]).keys()], [25]);
  assert.deepEqual(targets(pos, [5, 3], 25), { 22: [3], 17: [3, 5] });
});
test('a second tap goes to the only target, or off', () => {
  const pos = position({ 4: 1, 3: 1 }, { 24: 2 });
  assert.equal(obvious(reachable(pos, 'w', [4, 1]).get(4)!, 'w')?.to, 0);
  assert.equal(obvious(reachable(startPosition(), 'w', [6, 4]).get(24)!, 'w'), undefined);
});

test('arranging: one move moves one checker, a hit moves two', () => {
  const pos = position({ 8: 2 }, { 5: 1, 19: 2 });
  const a = arrange(null, pos);
  const b = arrange(a, applyMove(pos, 'w', { from: 8, to: 5, die: 3 }));
  const moved = b.pieces.filter((p) => p.moved === b.turn);
  assert.deepEqual(moved.map((p) => [p.color, p.at]), [['w', 5], ['b', 'bar']]);
  assert.equal(new Set(b.pieces.map((p) => p.id)).size, 30);
  const back = arrange(b, pos);
  assert.deepEqual(back.pieces.map((p) => [p.id, p.at]), a.pieces.map((p) => [p.id, p.at]));
});

test('used dice', () => {
  assert.deepEqual(usedDice([6, 4], [4]), [true, false]);
  assert.deepEqual(usedDice([3, 3, 3, 3], [3]), [true, true, true, false]);
});

const names = { you: 'w' as Color, them: 'mara' };
/** Throws the given dice in order, then sixes and ones. */
const throwing = (...dice: number[]) => () => ((dice.shift() ?? 1) - 0.5) / 6;
function anyTurn(m: Match): Move[] {
  let { position: pos } = m;
  let dice = expandDice(m.dice!);
  const out: Move[] = [];
  for (;;) {
    const move = legalMoves(pos, m.turn, dice)[0];
    if (!move) return out;
    out.push(move);
    pos = applyMove(pos, m.turn, move);
    dice = dice.filter((_, i) => i !== dice.indexOf(move.die));
  }
}
const begin = (length: 1 | 5, ...dice: number[]) => startGame(createMatch({ length, clock: null }), 0, throwing(...dice));

test('opening roll is shown once, one die each', () => {
  const m = begin(1, 6, 4);
  const p = advance(null, m, names);
  assert.deepEqual(p.queue.map((s) => [s.dice?.by, s.dice?.values, s.note]), [['each', [6, 4], 'You start']]);
  assert.equal(advance({ ...p, queue: [] }, { ...m }, names).queue.length, 0);
});
test('own turn is not replayed, the opponent’s is, and it ends in the current position', () => {
  const m = begin(1, 6, 4);
  let p = { ...advance(null, m, names), queue: [], own: 1 };
  const mine = act(m, 'w', { type: 'move', moves: anyTurn(m) }, 0, throwing(3, 1));
  p = { ...advance(p, mine, names), queue: [] } as typeof p;
  assert.equal(advance({ ...p, queue: [] }, mine, names).queue.length, 0);
  const theirs = act(mine, 'b', { type: 'move', moves: anyTurn(mine) }, 0, throwing(5, 2));
  const { queue } = advance(p, theirs, names);
  assert.equal(queue.length, 2, 'their dice already lay on the board, so only the two moves');
  assert.deepEqual(queue.at(-1)!.position, theirs.position);
  assert.deepEqual(queue.map((s) => s.dice?.used), [[true, false], [true, true]]);
});
test('coming back after many turns shows only the latest one', () => {
  let m = begin(1, 6, 4);
  const first = { ...advance(null, m, names), queue: [] };
  for (let i = 0; i < 9 || m.turn !== 'w'; i++) m = act(m, m.turn, { type: 'move', moves: anyTurn(m) }, 0, throwing(2, 1));
  for (const was of [first, null]) {
    const { queue } = advance(was, m, names);
    assert.equal(queue[0].dice?.by, 'b');
    assert.ok(queue.length <= 5);
    assert.deepEqual(queue.at(-1)!.position, m.position);
  }
});
test('a pass is spelled out', () => {
  const m = begin(1, 6, 4);
  const before = { ...advance(null, m, names), queue: [] };
  const passed: Match = { ...m, log: [{ by: 'w', type: 'turn', dice: [6, 6], moves: [] }], turn: 'b', dice: [2, 1] };
  assert.equal(advance({ ...before, match: { ...m, phase: 'roll', dice: null } }, passed, names).queue[0].note, 'No legal move');
});
test('double: waiting shows the offer, taking tells who took it', () => {
  const m = begin(5, 6, 4);
  const mine = act(m, 'w', { type: 'move', moves: anyTurn(m) }, 0, throwing());
  const p = { ...advance(null, mine, names), queue: [], own: 1 };
  const doubled = act(mine, 'b', { type: 'double' }, 0, throwing());
  const q = advance(p, doubled, names);
  assert.equal(q.queue.length, 0);
  assert.deepEqual(settled(doubled).cube, { value: 2, owner: null, offeredTo: 'w' });
  const taken = act(doubled, 'w', { type: 'take' }, 0, throwing(3, 1));
  assert.deepEqual(advance(q, taken, names).queue.map((s) => s.note), ['You take']);
  assert.deepEqual(advance({ ...q, own: 3 }, taken, names).queue, []);
});
test('a result that was never on screen is announced before the next game', () => {
  const m = begin(5, 6, 4);
  const p = { ...advance(null, m, names), queue: [] };
  const over = act(m, 'b', { type: 'resign', scope: 'game' }, 0, throwing());
  const next = act(over, 'b', { type: 'ready' }, 0, throwing(2, 5));
  assert.deepEqual(advance(p, next, names).queue.map((s) => s.note), ['You won game 1', 'mara starts']);
  assert.deepEqual(advance({ ...advance(p, over, names), queue: [] }, next, names).queue.map((s) => s.note), ['mara starts']);
});

test('a record that does not lead to the current position is not replayed', () => {
  const began = startGame(createMatch({ length: 5, clock: null }), 0, Math.random);
  const partial: Match = { ...began, phase: 'roll', dice: null, log: [{ by: 'b', type: 'turn', dice: [4, 1], moves: [{ from: 4, to: 8, die: 4 }, { from: 8, to: 9, die: 1 }] }] };
  assert.deepEqual(advance(null, partial, { you: 'w', them: 'mara' }).queue.filter((s) => s.dice?.by !== 'each'), []);
});

test('watching a whole game again: the opening, one step per entry, the board as it was, the result', () => {
  let m = begin(5, 4, 6);
  const boards = [m.position];
  let dice = 0;
  const rng = () => ((dice++ * 5) % 6 + 0.5) / 6;
  const play = (action: Parameters<typeof act>[2]) => { m = act(m, m.phase === 'double' ? 'w' : m.turn, action, 0, rng); };
  while (m.phase !== 'ready') {
    const entries = m.log.length;
    if (m.phase === 'roll' && m.cube.value === 1 && entries > 3 && m.turn === 'b') { play({ type: 'double' }); play({ type: 'take' }); }
    else if (m.phase === 'roll') play({ type: 'roll' });
    else play({ type: 'move', moves: anyTurn(m) });
    while (boards.length <= m.log.length) boards.push(m.position);
  }
  const steps = gameSteps(m, m.results[0], names);
  assert.equal(steps.length, m.log.length + 2);
  assert.equal(steps[0][0].note, 'mara starts');
  m.log.forEach((e, i) => {
    const end = steps[i + 1].at(-1)!;
    assert.deepEqual(end.trail, e.type === 'turn' && e.moves.length ? { by: e.by, moves: e.moves, hits: hitPoints(steps[i].at(-1)!.position, e.by, e.moves) } : undefined);
    if (e.type === 'turn') assert.ok(end.dice!.used.length >= e.moves.length);
    else assert.deepEqual([end.note, end.cube!.value, end.dice], [e.type === 'double' ? 'mara doubles' : 'You take', 2, null]);
  });
  assert.ok(m.log.some((e) => e.type === 'take'));
  assert.deepEqual(steps.at(-1)![0].position, m.position);
  assert.match(steps.at(-1)![0].note!, / won$/);
  assert.equal(steps.at(-1)![0].trail, undefined);

  let reel = run(steps);
  let shown = 0;
  while (reel.auto || reel.queue.length) { assert.ok(shown++ < 5000); reel = tick(steps, reel); }
  assert.equal(shown, steps.flat().length, 'every scene once, then it stops');
  assert.deepEqual(sceneOf(steps, reel), steps.at(-1)!.at(-1));
  const one = forward(steps, jump(0));
  assert.deepEqual([one.step, one.queue.length, one.auto], [1, steps[1].length, false]);
  assert.deepEqual(tick(steps, { ...one, queue: one.queue.slice(-1) }), jump(1), 'a single step does not run on');
});
test('their latest turn stays to be seen, through a double and its answer', () => {
  let m = begin(5, 6, 4);
  m = act(m, m.turn, { type: 'move', moves: anyTurn(m) }, 0, throwing());
  const you = m.turn;
  const seen = theirTrail(m, { you, them: 'mara' })!;
  assert.deepEqual([seen.by !== you, seen.moves], [true, (m.log[0] as { moves: Move[] }).moves]);
  assert.equal(theirTrail(m, { you: seen.by, them: 'mara' }), undefined, 'your own turn has no arrows');
  m = act(m, you, { type: 'double' }, 0, throwing());
  m = act(m, seen.by, { type: 'take' }, 0, throwing());
  assert.deepEqual(theirTrail(m, { you, them: 'mara' }), seen);
});
test('arrows: one per checker, from the place it left to its own spot in the stack', () => {
  const g = boardGeometry(393, 480);
  const show = (pos: Position, by: Color, you: Color, dice: [number, number][]) => {
    const moves = dice.map(([from, to]): Move => ({ from, to, die: Math.abs(from - to) }));
    return arrows(g, moves.reduce((p, m) => applyMove(p, by, m), pos), you, { by, moves, hits: hitPoints(pos, by, moves) }).map(({ from, to, off }) => ({ from, to, off }));
  };
  assert.deepEqual(show(startPosition(), 'w', 'w', [[24, 18], [18, 13]]), [{ from: stackSpot(g, 24, 1, 1), to: stackSpot(g, 13, 5, 6), off: false }]);
  // Two together, each carrying on: two arrows. Seen by their opponent, for whom 13 is 12.
  assert.deepEqual(show(startPosition(), 'w', 'b', [[13, 10], [13, 10], [10, 7], [10, 7]]), [
    { from: stackSpot(g, 12, 3, 3), to: stackSpot(g, 18, 0, 2), off: false }, { from: stackSpot(g, 12, 4, 3), to: stackSpot(g, 18, 1, 2), off: false },
  ]);
  // Black enters at 0 and leaves at 25.
  const entered = show(position({}, { 19: 1 }, { bar: { w: 0, b: 1 } }), 'b', 'b', [[0, 4]]);
  assert.deepEqual([entered[0].from.x, entered[0].to], [g.width / 2, stackSpot(g, 21, 0, 1)]);
  assert.deepEqual(show(position({}, { 22: 2 }), 'b', 'b', [[22, 25]]), [{ from: stackSpot(g, 3, 1, 1), to: traySpot(g, true, 13), off: true }]);
  // Hit on the way and gone again: the victim still gets its way to the bar.
  const hit = show(position({ 24: 1 }, { 20: 1 }), 'w', 'w', [[24, 20], [20, 15]]);
  assert.deepEqual(hit[1], { from: stackSpot(g, 20, 0, 1), to: barSpot(g, false, 0, 1), off: false });
  assert.equal(hit.length, 2);
});
test('a game given up before the first move still has something to show', () => {
  const m = act(begin(5, 6, 4), 'b', { type: 'resign', scope: 'game' }, 0, throwing());
  assert.deepEqual(gameSteps({ ...m, dice: null }, m.results[0], names).map((s) => s[0].note), [null, 'You won']);
});

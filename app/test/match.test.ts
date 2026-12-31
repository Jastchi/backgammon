import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMove, expandDice, legalMoves, other, startPosition, type Color, type Move, type Position } from '../src/rules.ts';
import {
  act, actor, BREAK_MS, canDouble, canTakeOff, createMatch, deadline, expire, GRACE_MS, IllegalAction, resignCost, startGame, timeLeft,
  type Match,
} from '../src/match.ts';
import { matchNews } from '../src/news.ts';
import { board } from './board.ts';

/** Rolls exactly these dice, then fails: a test must know how many are rolled. */
function dice(...values: number[]) {
  const left = [...values];
  return () => {
    const v = left.shift();
    if (v === undefined) throw new Error('rolled more dice than the test expected');
    return (v - 1) / 6 + 0.01;
  };
}
const none = dice();
/** A game in progress, with `over` changed. */
function playing(over: Partial<Match> = {}, settings: Parameters<typeof createMatch>[0] = { length: 5, clock: null }): Match {
  return { ...startGame(createMatch(settings), 0, dice(3, 1)), ...over };
}
/** White needs one checker off to win. */
const winning = (b: Record<number, number>, extra: Partial<Position> = {}) =>
  board({ 1: 1 }, b, { off: { w: 14, b: 0 }, ...extra });
const finish = (m: Match) => act(m, 'w', { type: 'move', moves: [{ from: 1, to: 0, die: m.dice![0] }] }, 0, none);
/** Any complete legal turn. */
function anyTurn(m: Match, pick = (moves: Move[]) => moves[0]): Move[] {
  let pos = m.position;
  let left = expandDice(m.dice!);
  const out: Move[] = [];
  for (let legal = legalMoves(pos, m.turn, left); legal.length; legal = legalMoves(pos, m.turn, left)) {
    const mv = pick(legal);
    out.push(mv);
    pos = applyMove(pos, m.turn, mv);
    left = left.toSpliced(left.indexOf(mv.die), 1);
  }
  return out;
}
const refuses = (f: () => unknown) => assert.throws(f, IllegalAction);

test('opening: ties are rolled again, the higher die starts and plays both', () => {
  const m = startGame(createMatch({ length: 3, clock: null }), 0, dice(4, 4, 2, 5));
  assert.equal(m.turn, 'b');
  assert.deepEqual(m.dice, [2, 5]);
  assert.equal(m.phase, 'move');
  assert.equal(actor(m), 'b');
});

test('a turn must be whole and legal; then the opponent may roll or double', () => {
  const m = playing();
  refuses(() => act(m, 'b', { type: 'move', moves: [] }, 0, none));
  refuses(() => act(m, 'w', { type: 'move', moves: [] }, 0, none));
  refuses(() => act(m, 'w', { type: 'move', moves: [{ from: 8, to: 5, die: 3 }] }, 0, none));
  refuses(() => act(m, 'w', { type: 'move', moves: [{ from: 8, to: 4, die: 4 }] }, 0, none));
  refuses(() => act(m, 'w', { type: 'move', moves: [null as never] }, 0, none));
  refuses(() => act(m, 'w', { type: 'move', moves: 'x' as never }, 0, none));
  refuses(() => act(m, 'w', { type: 'roll' }, 0, none));
  const n = act(m, 'w', { type: 'move', moves: [{ from: 8, to: 5, die: 3 }, { from: 6, to: 5, die: 1 }] }, 0, none);
  assert.equal(n.phase, 'roll');
  assert.equal(n.turn, 'b');
  assert.equal(n.dice, null);
  assert.ok(canDouble(n, 'b'));
  assert.ok(!canDouble(n, 'w'));
  assert.equal(n.position.pts[5], 2);
  assert.equal(m.position.pts[5], 0, 'the match given is not changed');
  assert.equal(act(n, 'b', { type: 'roll' }, 0, dice(6, 2)).phase, 'move');
});

test('without a cube decision the next player is rolled for at once', () => {
  const turn = { type: 'move', moves: [{ from: 8, to: 5, die: 3 }, { from: 6, to: 5, die: 1 }] } as const;
  const next = (over: Partial<Match>, length: 1 | 5 = 5) =>
    act(playing(over, { length, clock: null }), 'w', { ...turn, moves: [...turn.moves] }, 0, dice(6, 2));
  for (const m of [
    next({}, 1),
    next({ crawford: true }),
    next({ cube: { value: 2, owner: 'w' } }),
    next({ score: { w: 0, b: 3 }, cube: { value: 2, owner: 'b' } }), // dead: 3 + 2 already wins
  ]) {
    assert.equal(m.phase, 'move');
    assert.deepEqual(m.dice, [6, 2]);
  }
});

test('rolls that cannot be played are logged and passed on, several times if need be', () => {
  // Black is closed out on the bar; white holds the cube, so only white has a decision before rolling.
  const closed = board({ 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 3, 8: 2 }, { 24: 4, 23: 10 }, { bar: { w: 0, b: 1 } });
  const m = playing({ position: closed, dice: [2, 1], cube: { value: 2, owner: 'w' } });
  const moves = [{ from: 8, to: 6, die: 2 }, { from: 8, to: 7, die: 1 }];
  const n = act(m, 'w', { type: 'move', moves }, 0, dice(3, 5));
  assert.equal(n.turn, 'w');
  assert.equal(n.phase, 'roll');
  assert.deepEqual(n.log.at(-1), { by: 'b', type: 'turn', dice: [3, 5], moves: [] });
  // Same in a one-point match: nobody ever stops to double, so white is rolled for as well.
  const one = playing({ position: closed, dice: [2, 1] }, { length: 1, clock: null });
  const p = act(one, 'w', { type: 'move', moves }, 0, dice(3, 5, 6, 1));
  assert.equal(p.turn, 'w');
  assert.equal(p.phase, 'move');
  assert.deepEqual(p.dice, [6, 1]);
  // Both stuck in turn: white's own 6-6 is blocked too.
  const stuck = board({ 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 3, 13: 2 }, { 7: 2, 24: 12 }, { bar: { w: 0, b: 1 } });
  const s = playing({ position: stuck, turn: 'b', phase: 'roll', dice: null, crawford: true });
  const t = act(s, 'b', { type: 'roll' }, 0, dice(1, 2, 6, 6, 4, 4, 5, 1));
  assert.equal(t.turn, 'w');
  assert.equal(t.log.length, 3);
});

test('single, gammon and backgammon multiply the cube', () => {
  const won = (position: Position, cube = 1) =>
    finish(playing({ position, dice: [4, 4], cube: { value: cube, owner: null } }, { length: 11, clock: null }));
  assert.deepEqual(won(winning({ 24: 14 }, { off: { w: 14, b: 1 } })).results, [{ winner: 'w', points: 1, how: 'single' }]);
  assert.deepEqual(won(winning({ 24: 15 }), 2).results, [{ winner: 'w', points: 4, how: 'gammon' }]);
  assert.deepEqual(won(winning({ 24: 14, 6: 1 }), 2).results, [{ winner: 'w', points: 6, how: 'backgammon' }]);
  assert.deepEqual(won(winning({ 24: 14 }, { bar: { w: 0, b: 1 } })).results, [{ winner: 'w', points: 3, how: 'backgammon' }]);
  // Mirrored: black wins with a white checker in black's home.
  const b = playing({ position: board({ 1: 14, 19: 1 }, { 24: 1 }, { off: { w: 0, b: 14 } }), turn: 'b', dice: [2, 1] });
  assert.equal(act(b, 'b', { type: 'move', moves: [{ from: 24, to: 25, die: 2 }] }, 0, none).results[0].how, 'backgammon');
});

test('reaching the length ends the match', () => {
  const m = finish(playing({ position: winning({ 24: 15 }), dice: [4, 4], score: { w: 3, b: 4 } }));
  assert.equal(m.phase, 'over');
  assert.equal(m.winner, 'w');
  assert.deepEqual(m.score, { w: 5, b: 4 });
  assert.equal(actor(m), null);
  refuses(() => act(m, 'w', { type: 'ready' }, 0, none));
});

test('cube: take passes it to the taker, drop costs its value before doubling', () => {
  const m = playing({ phase: 'roll', dice: null });
  const d = act(m, 'w', { type: 'double' }, 0, none);
  assert.equal(actor(d), 'b');
  assert.equal(d.cube.value, 1);
  refuses(() => act(d, 'w', { type: 'roll' }, 0, none));
  refuses(() => act(d, 'b', { type: 'roll' }, 0, none));
  const t = act(d, 'b', { type: 'take' }, 0, dice(5, 2));
  assert.deepEqual(t.cube, { value: 2, owner: 'b' });
  assert.equal(t.phase, 'move');
  assert.equal(t.turn, 'w');
  const back = act({ ...t, turn: 'b', phase: 'roll', dice: null }, 'b', { type: 'double' }, 0, none);
  const dropped = act(back, 'w', { type: 'drop' }, 0, none);
  assert.deepEqual(dropped.results, [{ winner: 'b', points: 2, how: 'drop' }]);
  assert.deepEqual(dropped.log.slice(-2), [{ by: 'b', type: 'double', value: 4 }, { by: 'w', type: 'drop', value: 2 }]);
  refuses(() => act({ ...t, phase: 'roll', dice: null }, 'w', { type: 'double' }, 0, none));
});

test('Crawford: no doubling in the one game after match point is reached, then again', () => {
  const next = (m: Match) => act(m, 'w', { type: 'ready' }, 0, dice(3, 1));
  const g1 = finish(playing({ position: winning({ 24: 15 }), dice: [4, 4], cube: { value: 2, owner: null } }));
  assert.deepEqual(g1.score, { w: 4, b: 0 });
  const g2 = next(g1);
  assert.equal(g2.game, 2);
  assert.ok(g2.crawford);
  assert.ok(!canDouble({ ...g2, phase: 'roll', turn: 'b' }, 'b'));
  const g3 = next(act(g2, 'w', { type: 'resign', scope: 'game' }, 0, none));
  assert.ok(!g3.crawford);
  assert.ok(canDouble({ ...g3, phase: 'roll', turn: 'b' }, 'b'));
  assert.ok(!canDouble({ ...g3, phase: 'roll', turn: 'w' }, 'w'), 'the leader has no use for the cube');
  // The other player reaching match point later does not bring a second Crawford game.
  const g4 = next(act({ ...g3, score: { w: 4, b: 3 } }, 'w', { type: 'resign', scope: 'game' }, 0, none));
  assert.deepEqual(g4.score, { w: 4, b: 4 });
  assert.ok(!g4.crawford);
});

test('resigning a game costs cube times what is at risk', () => {
  const cost = (position: Position) => resignCost(playing({ position, cube: { value: 2, owner: null } }), 'b');
  assert.equal(cost(startPosition()), 2);
  assert.equal(cost(board({ 1: 14 }, { 19: 15 }, { off: { w: 1, b: 0 } })), 4);
  assert.equal(cost(board({ 1: 14 }, { 19: 14, 3: 1 }, { off: { w: 1, b: 0 } })), 4); // the last checker still gets out in time
  assert.equal(cost(board({ 1: 2 }, { 19: 14, 3: 1 }, { off: { w: 13, b: 0 } })), 6);
  // No way out of a gammon just before the winner starts bearing off.
  assert.equal(cost(board({ 6: 5, 5: 5, 4: 5 }, { 12: 15 })), 4);
  assert.equal(cost(board({ 6: 5, 5: 5, 4: 5 }, { 19: 14, 12: 1 })), 2);
  // 7 pips from saving it, and the winner's checkers on the way do not count against that.
  assert.equal(cost(board({ 1: 6, 10: 1 }, { 19: 14, 12: 1 }, { off: { w: 0, b: 0 } })), 2);
  assert.equal(cost(board({ 1: 6, 7: 1 }, { 19: 9, 12: 6 })), 4);
  assert.equal(cost(board({ 1: 14 }, { 19: 14 }, { off: { w: 1, b: 1 } })), 2);
  const m = act(playing(), 'b', { type: 'resign', scope: 'game' }, 0, none); // out of turn is fine
  assert.deepEqual(m.results, [{ winner: 'w', points: 1, how: 'resign' }]);
  const all = act(playing(), 'b', { type: 'resign', scope: 'match' }, 0, none);
  assert.equal(all.phase, 'over');
  assert.equal(all.winner, 'w');
  assert.deepEqual(all.score, { w: 0, b: 0 });
});

const timed = { length: 5, clock: { perMove: 10, bank: 60 } } as const;

test('clock: free time first, then the bank, which carries over', () => {
  const m = playing({}, timed);
  assert.deepEqual(timeLeft(m, 'w', 4000), { perMove: 6000, bank: 60_000 });
  assert.deepEqual(timeLeft(m, 'w', 25_000), { perMove: 0, bank: 45_000 });
  assert.deepEqual(timeLeft(m, 'b', 25_000), { perMove: 10_000, bank: 60_000 });
  assert.equal(timeLeft(playing(), 'w', 0), null);
  const n = act(m, 'w', { type: 'move', moves: anyTurn(m) }, 25_000, none);
  assert.deepEqual(n.time, { bank: { w: 45_000, b: 60_000 }, startedAt: 25_000 });
  const quick = act(n, 'b', { type: 'double' }, 30_000, none);
  assert.deepEqual(quick.time, { bank: { w: 45_000, b: 60_000 }, startedAt: 30_000 });
  const taken = act(quick, 'w', { type: 'take' }, 45_000, dice(3, 1));
  assert.deepEqual(taken.time, { bank: { w: 40_000, b: 60_000 }, startedAt: 45_000 });
});

test('clock: within the grace the move still counts, after it the match is lost', () => {
  const m = playing({}, timed);
  assert.equal(deadline(m), 70_000 + GRACE_MS);
  assert.equal(expire(m, 70_000 + GRACE_MS - 1, none), m);
  const saved = act(m, 'w', { type: 'move', moves: anyTurn(m) }, 71_000, none);
  assert.equal(saved.time!.bank.w, 0);
  refuses(() => act(m, 'w', { type: 'move', moves: anyTurn(m) }, 70_000 + GRACE_MS, none));
  const lost = expire(m, 70_000 + GRACE_MS, none);
  assert.equal(lost.winner, 'b');
  assert.deepEqual(lost.results, [{ winner: 'b', points: 0, how: 'time' }]);
  assert.equal(deadline(lost), null);
  // While a double is pending it is the other player whose time runs.
  assert.equal(expire({ ...m, phase: 'double' }, 100_000, none).winner, 'w');
  const untimed = playing();
  assert.equal(expire(untimed, 1e15, none), untimed);
});

test('ready: timed matches wait for both, and after a break start anyway', () => {
  const m = createMatch(timed);
  assert.equal(actor(m), null);
  assert.equal(expire(m, 1e15, none), m, 'no limit before the first game');
  const one = act(m, 'w', { type: 'ready' }, 5, none);
  assert.equal(one.phase, 'ready');
  assert.equal(act(one, 'w', { type: 'ready' }, 6, none), one);
  refuses(() => act(one, 'w', { type: 'roll' }, 6, none));
  const go = act(one, 'b', { type: 'ready' }, 9, dice(3, 1));
  assert.equal(go.phase, 'move');
  assert.equal(go.time!.startedAt, 9);

  const spent = { ...go, time: { bank: { w: 1000, b: 1000 }, startedAt: 100 } };
  const ended = act(spent, 'w', { type: 'resign', scope: 'game' }, 200, none);
  assert.equal(ended.phase, 'ready');
  assert.equal(deadline(ended), 200 + BREAK_MS);
  assert.equal(expire(ended, 199 + BREAK_MS, none), ended);
  const next = expire(ended, 200 + BREAK_MS, dice(1, 6));
  assert.equal(next.game, 2);
  assert.deepEqual(next.time, { bank: { w: 60_000, b: 60_000 }, startedAt: 200 + BREAK_MS });
});

test('ready: untimed matches go on as soon as either player is ready', () => {
  const ended = act(playing(), 'w', { type: 'resign', scope: 'game' }, 0, none);
  assert.equal(act(ended, 'b', { type: 'ready' }, 0, dice(3, 1)).phase, 'move');
});

/** Both bearing off, w with 6 checkers and b with 10, in a match to 1: nobody can double. */
const bearing = (over: Partial<Match> = {}) => playing({
  phase: 'move', turn: 'w', dice: [6, 3], position: board({ 6: 2, 3: 2, 1: 2 }, { 24: 10 }, { off: { w: 9, b: 5 } }), ...over,
}, { length: 1, clock: null });
const on = { type: 'takeOff', on: true } as const;
const off = { type: 'takeOff', on: false } as const;

test('taking off for you: plays on after every turn of the other, hands over what it cannot play, and says so', () => {
  let m = act(bearing(), 'w', on, 0, dice(2, 1));
  assert.deepEqual([m.turn, m.phase, m.position.off.w, m.log.length], ['b', 'move', 11, 1]);
  // Their turn, my roll of 6 and 1 played for me, and their next roll, all at once: nobody tells me anything.
  let next = act(m, 'b', { type: 'move', moves: anyTurn(m) }, 0, dice(6, 1, 2, 1));
  assert.deepEqual([next.turn, next.phase, next.position.off.w, next.log.length], ['b', 'move', 13, 3]);
  assert.equal(matchNews(m, next, 'w', 'b', 'X'), null);
  // One checker each on 3 and 1: a roll of 2 and 1 takes only one off, so it is mine to play, and I hear of it.
  m = next;
  next = act(m, 'b', { type: 'move', moves: anyTurn(m) }, 0, dice(2, 1));
  assert.deepEqual([next.turn, next.phase, next.dice], ['w', 'move', [2, 1]]);
  assert.equal(matchNews(m, next, 'w', 'b', 'X')?.body, 'It’s your turn.');
  // It is still on afterwards. The last checkers win the match, and I hear of that.
  m = act(next, 'w', { type: 'move', moves: anyTurn(next) }, 0, dice(2, 1));
  next = act(m, 'b', { type: 'move', moves: anyTurn(m) }, 0, dice(6, 5));
  assert.deepEqual([next.phase, next.winner, next.takingOff], ['over', 'w', undefined]);
  assert.equal(matchNews(m, next, 'w', 'b', 'X')?.body, 'The match is over. You won.');
});

test('taking off for you: switched on and off on either turn, without touching the other player’s', () => {
  const m = bearing({ turn: 'b', dice: [2, 1] });
  const asked = act(m, 'w', on, 0, none);
  assert.deepEqual({ ...asked, takingOff: undefined, switched: undefined }, { ...m, takingOff: undefined, switched: undefined });
  assert.equal(act(asked, 'w', on, 0, none), asked, 'twice is once');
  const stopped = act(asked, 'w', off, 0, none);
  const next = act(stopped, 'b', { type: 'move', moves: anyTurn(stopped) }, 0, dice(6, 3));
  assert.deepEqual([next.turn, next.phase], ['w', 'move']);
  // Both may ask for it; then the game plays itself to its end, whatever is rolled.
  let seed = 7;
  const both = act(act(m, 'w', on, 0, none), 'b', on, 0, () => 0.1 + 0.8 * ((seed = (seed * 48271) % 2147483647) / 2147483647));
  assert.ok(both.phase === 'over' || both.phase === 'move');
});

test('taking off for you: how often it was switched counts for one game', () => {
  const m = act(act(bearing({ length: 5, crawford: true, turn: 'b', dice: [2, 1] }), 'w', on, 0, none), 'w', off, 0, none);
  assert.deepEqual(m.switched, { w: 2 });
  assert.equal(act({ ...m, turn: 'w' }, 'w', { type: 'resign', scope: 'game' }, 0, none).switched, undefined);
});

test('taking off for you: only with all home, nothing left to hit and no double to think about', () => {
  assert.ok(canTakeOff(bearing(), 'w'));
  const cannot = (m: Match) => { assert.ok(!canTakeOff(m, 'w')); refuses(() => act(m, 'w', on, 0, none)); };
  cannot(bearing({ position: board({ 7: 1, 3: 2 }, { 24: 10 }) }));
  cannot(bearing({ position: board({ 6: 1, 3: 2 }, { 24: 9, 2: 1 }) }));
  cannot(bearing({ length: 5 }));
  assert.ok(canTakeOff(bearing({ length: 5, cube: { value: 2, owner: 'b' } }), 'w'), 'the cube is theirs');
  assert.ok(canTakeOff(bearing({ length: 5, crawford: true }), 'w'));
  cannot(bearing({ phase: 'ready' }));
  // Taking a double gives the cube to me: from then on every turn begins with my choice again.
  const m = bearing({ length: 5, cube: { value: 2, owner: 'b' }, phase: 'roll', turn: 'b', dice: null, takingOff: { w: true } });
  const taken = act(act(m, 'b', { type: 'double' }, 0, none), 'w', { type: 'take' }, 0, dice(2, 1));
  const next = act(taken, 'b', { type: 'move', moves: anyTurn(taken) }, 0, none);
  assert.deepEqual([next.phase, next.turn], ['roll', 'w']);
  assert.equal(act(next, 'w', { type: 'roll' }, 0, dice(6, 3)).phase, 'move');
});

test('taking off for you: costs none of your time beyond what you took to ask', () => {
  const timed = bearing({ clock: { perMove: 5, bank: 30 }, time: { bank: { w: 30_000, b: 30_000 }, startedAt: 0 } });
  const m = act(timed, 'w', on, 8000, dice(2, 1));
  assert.deepEqual([m.time!.bank.w, m.time!.startedAt], [27_000, 8000]);
  assert.equal(act(m, 'b', { type: 'move', moves: anyTurn(m) }, 9000, dice(6, 1, 2, 1)).time!.bank.w, 27_000);
  // A roll that stays mine is one decision, asked in between or not.
  const mine = { ...timed, dice: [5, 4] as [number, number] };
  const asked = act(mine, 'w', on, 8000, none);
  assert.deepEqual([asked.phase, asked.time], ['move', mine.time]);
});

test('random play: hundreds of whole matches keep every invariant', () => {
  let seed = 42;
  const rng = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const count = (p: Position, c: Color) =>
    p.bar[c] + p.off[c] + p.pts.reduce((s, n) => s + Math.max(0, c === 'w' ? n : -n), 0);
  const seen = new Set<string>();
  let slowest = 0;
  for (let i = 0; i < 400; i++) {
    const length = ([1, 3, 5, 7, 9, 11] as const)[i % 6];
    const clock = i % 2 ? { perMove: 5, bank: 30 } : null;
    let m = createMatch({ length, clock });
    if (!clock) m = startGame(m, 0, rng);
    let now = 0;
    for (let steps = 0; m.phase !== 'over'; steps++) {
      assert.ok(steps < 20_000, 'the match ends');
      now += Math.floor(rng() * 9000);
      const expired = expire(m, now, rng);
      if (expired !== m) { m = expired; continue; }
      const c = actor(m) ?? (m.ready.w ? 'b' : 'w');
      if (m.phase !== 'ready') refuses(() => act(m, other(c), { type: 'roll' }, now, rng));
      const r = rng();
      const action = r < 0.001 ? { type: 'resign', scope: 'game' } as const
        : m.phase === 'ready' ? { type: 'ready' } as const
        : m.phase === 'double' ? { type: r < 0.7 ? 'take' : 'drop' } as const
        : m.phase === 'roll' ? { type: canDouble(m, c) && r < 0.1 ? 'double' : 'roll' } as const
        : { type: 'move', moves: anyTurn(m, (l) => l[Math.floor(rng() * l.length)]) } as const;
      if (m.phase === 'ready' && action.type === 'resign') continue;
      const start = performance.now();
      m = act(m, c, action as never, now, rng);
      for (const k of ['w', 'b'] as const) if (i % 3 === 0 && !m.takingOff?.[k] && canTakeOff(m, k)) m = act(m, k, on, now, rng);
      slowest = Math.max(slowest, performance.now() - start);
      for (const k of ['w', 'b'] as const) {
        assert.equal(count(m.position, k), 15);
        assert.equal(m.score[k], m.results.filter((g) => g.winner === k).reduce((s, g) => s + g.points, 0));
        if (m.time) assert.ok(m.time.bank[k] >= 0);
      }
      if (m.phase === 'move') assert.ok(legalMoves(m.position, m.turn, expandDice(m.dice!)).length > 0);
    }
    assert.ok(m.winner);
    assert.ok(m.results.at(-1)!.how === 'time' || m.score[m.winner] >= length);
    for (const g of m.results) seen.add(g.how);
  }
  console.log(`slowest act(): ${slowest.toFixed(2)} ms; endings seen: ${[...seen].join(', ')}`);
  assert.equal(seen.size, 6);
});

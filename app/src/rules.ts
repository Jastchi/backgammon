// The backgammon board and how checkers move; shared by the app and the Worker. match.ts owns turns, cube and score.
// Points 1..24. White (+) moves 24→1 and bears off at 0; black (−) moves 1→24 and bears off at 25.
// A move's `from` is 25 (white) / 0 (black) when entering from the bar; `to` is 0 / 25 when bearing off.

export type Color = 'w' | 'b';
export interface Position {
  pts: number[]; // index 0 unused; +n white checkers, -n black checkers
  bar: Record<Color, number>;
  off: Record<Color, number>;
}
export interface Move {
  from: number;
  to: number;
  die: number;
}
/** Uniform in [0, 1). `label` names the die being thrown, which fair dice are worked out from (fair.ts). */
export type Rng = (label: string) => number;

export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const sign = (c: Color) => (c === 'w' ? 1 : -1);
const barPos = (c: Color) => (c === 'w' ? 25 : 0);
const offPos = (c: Color) => (c === 'w' ? 0 : 25);
export const isBar = (c: Color, from: number) => from === barPos(c);
export const isOff = (c: Color, to: number) => to === offPos(c);
/** Pips a checker on `p` still has to travel. */
const distance = (c: Color, p: number) => (c === 'w' ? p : 25 - p);

export const rollDie = (rng: Rng, label = '') => 1 + Math.floor(rng(label) * 6);
/** The dice a roll gives you to play: four of them for doubles. */
export const expandDice = ([a, b]: [number, number]): number[] => (a === b ? [a, a, a, a] : [a, b]);

export function startPosition(): Position {
  const pts = Array<number>(25).fill(0);
  for (const [p, n] of [[24, 2], [13, 5], [8, 3], [6, 5]]) {
    pts[p] = n;
    pts[25 - p] = -n;
  }
  return { pts, bar: { w: 0, b: 0 }, off: { w: 0, b: 0 } };
}

/** Checkers of `c` on point `p`; negative when the opponent holds it. */
export const checkers = (pos: Position, c: Color, p: number) => pos.pts[p] * sign(c);

export function pipCount(pos: Position, c: Color): number {
  let sum = pos.bar[c] * 25;
  for (let p = 1; p <= 24; p++) sum += Math.max(0, checkers(pos, c, p)) * distance(c, p);
  return sum;
}

function movesForDie(pos: Position, c: Color, die: number): Move[] {
  const step = -sign(c) * die;
  const open = (to: number) => checkers(pos, c, to) > -2;
  if (pos.bar[c] > 0) {
    const from = barPos(c);
    return open(from + step) ? [{ from, to: from + step, die }] : [];
  }
  let farthest = 0;
  for (let p = 1; p <= 24; p++) if (checkers(pos, c, p) > 0) farthest = Math.max(farthest, distance(c, p));
  const out: Move[] = [];
  for (let from = 1; from <= 24; from++) {
    if (checkers(pos, c, from) <= 0) continue;
    const to = from + step;
    if (to >= 1 && to <= 24) {
      if (open(to)) out.push({ from, to, die });
    } else if (farthest <= 6) {
      // Exact bear-off, or a larger die when no checker sits further from the exit.
      const dist = distance(c, from);
      if (die === dist || dist === farthest) out.push({ from, to: offPos(c), die });
    }
  }
  return out;
}

/** Plays one move, assumed legal. */
export function applyMove(pos: Position, c: Color, m: Move): Position {
  const n: Position = { pts: pos.pts.slice(), bar: { ...pos.bar }, off: { ...pos.off } };
  if (isBar(c, m.from)) n.bar[c]--;
  else n.pts[m.from] -= sign(c);
  if (isOff(c, m.to)) n.off[c]++;
  else {
    if (checkers(n, c, m.to) === -1) {
      n.pts[m.to] = 0;
      n.bar[other(c)]++;
    }
    n.pts[m.to] += sign(c);
  }
  return n;
}

const distinct = (xs: number[]) => [...new Set(xs)];
/** The dice left after playing one `die`. */
export function without(dice: number[], die: number): number[] {
  const i = dice.indexOf(die);
  return dice.filter((_, k) => k !== i);
}

/**
 * How many of `dice` can be played at best. Bearing off the last checker counts as playing them all: the game is won.
 * Doubles reach the same position through many move orders, hence the memo.
 */
function maxPlayable(pos: Position, c: Color, dice: number[], memo: Map<string, number>): number {
  if (dice.length === 0 || pos.off[c] === 15) return dice.length;
  const key = `${dice.length}${dice[0]}|${pos.bar[c]}|${pos.pts}`;
  const known = memo.get(key);
  if (known !== undefined) return known;
  let best = 0;
  search: for (const die of distinct(dice)) {
    for (const m of movesForDie(pos, c, die)) {
      best = Math.max(best, 1 + maxPlayable(applyMove(pos, c, m), c, without(dice, die), memo));
      if (best === dice.length) break search;
    }
  }
  memo.set(key, best);
  return best;
}

/** Legal next moves, honouring "play as many dice as possible, the larger one if only one fits". */
export function legalMoves(pos: Position, c: Color, dice: number[]): Move[] {
  if (pos.off[c] === 15) return [];
  const memo = new Map<string, number>();
  const scored = distinct(dice).flatMap((die) => movesForDie(pos, c, die).map((m) => (
    { m, played: 1 + maxPlayable(applyMove(pos, c, m), c, without(dice, die), memo) }
  )));
  const max = Math.max(0, ...scored.map((x) => x.played));
  const keep = scored.filter((x) => x.played === max).map((x) => x.m);
  if (max > 1 || distinct(dice).length < 2) return keep;
  const larger = Math.max(...keep.map((m) => m.die));
  return keep.filter((m) => m.die === larger);
}

/** Nothing left to do this turn: dice used up, no legal move, or all checkers borne off. */
export const isTurnComplete = (pos: Position, c: Color, remainingDice: number[]) =>
  remainingDice.length === 0 || legalMoves(pos, c, remainingDice).length === 0;

/** All of `c`'s checkers are in their home, and none can be hit any more. It stays so until the game ends. */
export function homeSafe(pos: Position, c: Color): boolean {
  if (pos.bar.w || pos.bar.b) return false;
  let farthest = 0;
  let theirs = 25;
  for (let p = 1; p <= 24; p++) {
    const n = checkers(pos, c, p);
    if (n > 0) farthest = Math.max(farthest, distance(c, p));
    else if (n < 0) theirs = Math.min(theirs, distance(c, p));
  }
  return farthest <= 6 && farthest < theirs;
}

/**
 * The turn that takes a checker off with every die, or null when there is none. There is never more than one such turn,
 * but now and then another way to play is a little better. That is left to the player: nothing may hint at it.
 */
export function takeOff(pos: Position, c: Color, dice: number[]): Move[] | null {
  if (!dice.length || pos.off[c] === 15) return [];
  for (const m of legalMoves(pos, c, dice)) {
    const rest = isOff(c, m.to) && takeOff(applyMove(pos, c, m), c, without(dice, m.die));
    if (rest) return [m, ...rest];
  }
  return null;
}

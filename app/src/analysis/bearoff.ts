// The end of a race, worked out exactly: how many turns each side needs, over all the rolls that can come. The nets are
// weakest here, where one checker more or less decides.
import { ROLLS, type Chances } from './chances';
import type { Side } from './side';

/** With more checkers than this the nets are good enough, and working it out would hold up a phone. */
const MOST = 10;

/** `turns[k]`: the chance of having borne off everything after exactly k turns. */
interface Plan { turns: number[]; mean: number }
/** Checkers on points 1..6 as one number, four bits a point. */
type Home = number;
const DONE: Plan = { turns: [1], mean: 0 };
const plans = new Map<Home, Plan>([[0, DONE]]);

const at = (h: Home, p: number) => (h >> (4 * (p - 1))) & 15;
const one = (p: number) => 1 << (4 * (p - 1));

/** Every way to play one die. Bearing off from the highest point is allowed with more than is needed. */
function play(h: Home, die: number, add: (h: Home) => void) {
  let high = 6;
  while (high && !at(h, high)) high--;
  if (!high) { add(h); return; }
  if (die >= high) { add(h - one(high)); if (die > high) return; }
  for (let p = die; p <= high; p++) if (p !== high || die < high) { if (at(h, p)) add(h - one(p) + (p > die ? one(p - die) : 0)); }
}
function after(h: Home, dice: number[]): Set<Home> {
  let level = new Set([h]);
  for (const die of dice) {
    const next = new Set<Home>();
    for (const x of level) play(x, die, (y) => next.add(y));
    // Between points of the own home a move is always possible, so no die is lost.
    level = next;
  }
  return level;
}

/** Played so that it takes as few turns as possible on average. Worked out once per board, from the end backwards. */
function planOf(h: Home): Plan {
  const known = plans.get(h);
  if (known) return known;
  const turns: number[] = [0];
  for (const { a, b, of36 } of ROLLS) {
    let best: Plan | null = null;
    for (const dice of a === b ? [[a, a, a, a]] : [[a, b], [b, a]]) {
      for (const x of after(h, dice)) {
        const plan = planOf(x);
        if (!best || plan.mean < best.mean) best = plan;
      }
    }
    best!.turns.forEach((share, k) => { turns[k + 1] = (turns[k + 1] ?? 0) + (share * of36) / 36; });
  }
  const plan = { turns, mean: turns.reduce((sum, share, k) => sum + share * k, 0) };
  plans.set(h, plan);
  return plan;
}

/**
 * The chances of the player about to roll when both sides have every checker home and at most MOST left; null otherwise.
 * Both have borne some off then, so no gammon is left.
 */
export function bearOff(s: Side): Chances | null {
  let [mine, theirs, own, other] = [0, 0, 0, 0];
  for (let p = 1; p <= 6; p++) {
    if (s[p] < 0 || s[25 - p] > 0) return null;
    own += s[p];
    other -= s[25 - p];
    mine += s[p] * one(p);
    theirs -= s[25 - p] * one(p);
  }
  // What stands elsewhere is missing from the count.
  for (let p = 0; p < 26; p++) if (s[p] !== 0 && !(p >= 1 && p <= 6) && !(p >= 19 && p <= 24)) return null;
  if (!own || !other || own > MOST || other > MOST) return null;
  const [me, them] = [planOf(mine).turns, planOf(theirs).turns];
  let win = 0;
  let left = 1;
  // I win with my turn k unless they were done in fewer.
  me.forEach((share, k) => { if (k > 0) { left -= them[k - 1] ?? 0; win += share * left; } });
  return [win, 0, 0, 1 - win, 0, 0];
}

// Every way to play a roll, written for speed.
import type { Side } from './side';

/** A number for each point; summed up over all checkers they tell positions apart. */
const MARKS = (() => {
  let x = 1;
  return Array.from({ length: 26 }, () => { x = (x * 48271) % 2147483647; const high = x; x = (x * 48271) % 2147483647; return high * 2 ** 13 + (x % 2 ** 13); });
})();
type Level = Map<number, Side>;

/** All positions after one more checker has moved by `die`. */
function step(from: Level, die: number): Level {
  const out: Level = new Map();
  const add = (s: Side, key: number, p: number) => {
    const to = p - die;
    const hit = to > 0 && s[to] === -1;
    const k = key - MARKS[p] + (to > 0 ? MARKS[to] : 0) + (hit ? MARKS[to] - MARKS[0] : 0);
    if (out.has(k)) return;
    const n = s.slice();
    n[p]--;
    if (hit) { n[to] = 1; n[0]--; } else if (to > 0) n[to]++;
    out.set(k, n);
  };
  for (const [key, s] of from) {
    if (s[25] > 0) {
      if (s[25 - die] > -2) add(s, key, 25);
      continue;
    }
    let last = 24;
    while (last > 0 && s[last] <= 0) last--;
    for (let p = last; p > 0; p--) {
      if (s[p] <= 0) continue;
      if (p > die ? s[p - die] > -2 : last <= 6 && (p === die || p === last)) add(s, key, p);
    }
  }
  return out;
}
const finished = (s: Side) => { for (let p = 1; p < 26; p++) if (s[p] > 0) return false; return true; };

/**
 * Every position one turn can lead to; empty when nothing can be played. The same rules as legalMoves in rules.ts,
 * written for speed: looking ahead asks for it thousands of times. A test compares the two.
 */
export function replies(s: Side, a: number, b: number): Side[] {
  const start: Level = new Map([[0, s]]);
  if (a === b) {
    let level = start;
    const won: Side[] = [];
    for (let i = 0; i < 4; i++) {
      const next = step(level, a);
      if (!next.size) break;
      level = next;
      // Off with fewer dice counts as having played them all.
      for (const [k, x] of level) if (finished(x)) { won.push(x); level.delete(k); }
    }
    return level === start ? won : [...level.values(), ...won];
  }
  const [large, small] = a > b ? [a, b] : [b, a];
  const first = step(start, large);
  const second = step(start, small);
  const both = new Map([...step(first, small), ...step(second, large)]);
  for (const one of [first, second]) for (const [k, x] of one) if (finished(x)) both.set(k, x);
  return [...(both.size ? both : first.size ? first : second).values()];
}

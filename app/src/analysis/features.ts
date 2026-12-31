// What can be seen on a board after a move, as numbers. How much each is worth was learned from the engine's own verdicts
// (tools/engine/reasons.mts), so that the reason given for a move is what really made the difference.
import type { Future } from './engine';
import { count, flip, isRace, type Side } from './side';

/** Where a move leads: the board after it, and what each roll of the other player then brings (as they see it). */
export interface Leads { side: Side; next: Future[] }

export const own = (n: number) => Math.max(0, n);
export const sum = (s: Side, from: number, to: number, f: (n: number) => number) => {
  let total = 0;
  for (let p = from; p <= to; p++) total += f(s[p]);
  return total;
};
/** How far the checkers in the opponent's home still have to climb there. */
export const backSteps = (s: Side) => s.subarray(19, 25).reduce((t, n, i) => t + own(n) * i, 0);
export const held = (s: Side) => Array.from({ length: 24 }, (_, i) => i + 1).filter((p) => s[p] >= 2);
export const homePoints = (s: Side) => held(s).filter((p) => p <= 6).length;

/** Pips the opponent loses to the hits: a checker hit on point p has come p points from the bar. */
export function hitPips(before: Side, after: Side): number {
  let pips = 0;
  // Own checkers may have moved on after hitting, so what counts is where theirs are missing.
  for (let p = 1; p <= 24; p++) pips += p * (own(-before[p]) - own(-after[p]));
  return pips;
}

/** Of the opponent's 36 rolls: after how many they do hit when they play well, and how many cannot be played at all. */
export function nextRolls({ side, next }: Leads) {
  const theirs = flip(side);
  let hit = 0;
  let stuck = 0;
  for (const f of next) {
    if (f.side[0] < theirs[0]) hit += f.share * 36;
    else if (f.side.every((n, p) => n === theirs[p])) stuck += f.share * 36;
  }
  return { hit: Math.round(hit), stuck: Math.round(stuck) };
}

/** The longest row of points held; `behind`: checkers of the other side that still have to get past it. */
export function wall(s: Side) {
  let best = { points: 0, behind: 0 };
  for (let p = 1, run = 0; p <= 24; p++) {
    run = s[p] >= 2 ? run + 1 : 0;
    const behind = -sum(s, 0, p - run, (n) => Math.min(0, n));
    if (run > best.points && behind) best = { points: run, behind };
  }
  return best;
}

export type Features = Record<string, number>;
export function featuresOf(before: Side, leads: Leads): Features {
  const s = leads.side;
  const f: Features = {};
  f.off = count(s).off - count(before).off;
  if (isRace(s)) {
    f.outside = sum(s, 7, 24, own);
    f.far = s.reduce((t, n, p) => t + (p > 6 ? own(n) * (p - 6) : 0), 0);
    f.gaps = sum(s, 1, 6, (n) => (n > 0 ? 0 : 1));
    return f;
  }
  const { hit, stuck } = nextRolls(leads);
  const row = wall(s);
  f.hit = before[0] - s[0];
  f.hitPips = hitPips(before, s);
  f.risk = hit / 36;
  // Being hit costs more the stronger their home is.
  f.riskStrong = (hit / 36) * homePoints(flip(s));
  f.stuck = stuck / 36;
  f.wall = own(row.points - 3) * Math.min(2, row.behind);
  for (let p = 1; p <= 24; p++) f[`p${p}`] = s[p] >= 2 ? 1 : 0;
  f.slot = [3, 4, 5, 7].filter((p) => s[p] === 1).length;
  f.near = sum(s, 8, 11, own);
  f.back = sum(s, 19, 25, own);
  f.backSteps = backSteps(s);
  f.deep = sum(s, 1, 2, own);
  f.stack = own(Math.max(...s.subarray(1, 25)) - 4);
  return f;
}

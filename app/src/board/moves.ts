// What one checker can do with the dice that are left, including going on with a second die.
import { applyMove, checkers, isOff, legalMoves, without, type Color, type Move, type Position } from '../rules';
import { columnX, fromYourSide, isBottom, placeAt, pointOf, type Geometry } from './geometry';

export interface Target { to: number; path: Move[] }

/** The points where `path` hits, in the order it does. */
export const hitPoints = (pos: Position, c: Color, path: Move[]): number[] => {
  const points: number[] = [];
  for (const m of path) {
    if (!isOff(c, m.to) && checkers(pos, c, m.to) === -1) points.push(m.to);
    pos = applyMove(pos, c, m);
  }
  return points;
};

/**
 * For every point (or the bar) with a movable checker: where that one checker can end up, by the fewest dice.
 * Two routes of equal length differ only in what they pass over; the one that hits more is taken.
 */
export function reachable(position: Position, c: Color, dice: number[]): Map<number, Target[]> {
  const out = new Map<number, Target[]>();
  for (const first of legalMoves(position, c, dice)) {
    const targets = new Map((out.get(first.from) ?? []).map((t) => [t.to, t]));
    const walk = (pos: Position, left: number[], path: Move[]) => {
      const last = path[path.length - 1];
      const known = targets.get(last.to);
      const better = !known || path.length < known.path.length
        || (path.length === known.path.length && (hitPoints(position, c, path).length - hitPoints(position, c, known.path).length || known.path[0].die - path[0].die) > 0);
      if (better) targets.set(last.to, { to: last.to, path });
      if (isOff(c, last.to) || left.length === 0) return;
      for (const m of legalMoves(pos, c, left)) if (m.from === last.to) walk(applyMove(pos, c, m), without(left, m.die), [...path, m]);
    };
    walk(applyMove(position, c, first), without(dice, first.die), [first]);
    out.set(first.from, [...targets.values()]);
  }
  return out;
}

/** A turn by checker instead of by die: one that moves on counts once. */
export function journeys(moves: Move[]): { from: number; to: number }[] {
  const paths: { from: number; to: number }[] = [];
  for (const m of moves) {
    const same = paths.find((p) => p.to === m.from);
    if (same) same.to = m.to;
    else paths.push({ from: m.from, to: m.to });
  }
  return paths;
}

/** The move meant by tapping a checker twice: its only destination, or straight off the board. */
export const obvious = (targets: Target[], c: Color): Target | undefined =>
  (targets.length === 1 ? targets[0] : targets.find((t) => isOff(c, t.to) && t.path.length === 1));

/** What a dropped checker was aimed at: the place under the finger, or a target right beside it. */
export function dropTarget(g: Geometry, x: number, y: number, targets: Target[], you: Color): Target | null {
  const exact = targets.find((t) => t.to === pointOf(placeAt(g, x, y), you));
  if (exact) return exact;
  const near = targets.map((t) => {
    if (isOff(you, t.to)) return { t, far: Infinity };
    const n = fromYourSide(t.to, you);
    return { t, far: isBottom(n) !== y >= g.height / 2 ? Infinity : Math.abs(columnX(g, n) - x) };
  }).sort((a, b) => a.far - b.far)[0];
  return near && near.far < g.column * 1.1 ? near.t : null;
}

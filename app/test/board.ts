import type { Position } from '../src/rules.ts';

/** w/b: point → number of checkers. */
export function board(w: Record<number, number>, b: Record<number, number>, extra: Partial<Position> = {}): Position {
  const pts = Array<number>(25).fill(0);
  for (const [p, n] of Object.entries(w)) pts[+p] = n;
  for (const [p, n] of Object.entries(b)) pts[+p] = -n;
  return { pts, bar: { w: 0, b: 0 }, off: { w: 0, b: 0 }, ...extra };
}

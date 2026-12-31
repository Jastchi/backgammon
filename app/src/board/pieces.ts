// Gives each of the 30 checkers an identity, so that a change of position becomes checkers travelling.
import type { Color, Position } from '../rules';

/** A point as in rules.ts, the bar, or borne off. */
export type Where = number | 'bar' | 'off';
export interface Piece {
  id: number;
  color: Color;
  at: Where;
  /** Height in its stack, 0 at the edge of the board. */
  index: number;
  /** Size of that stack. */
  count: number;
  /** The arrangement in which it last changed place; the latest ones are drawn on top. */
  moved: number;
}
/** `pieces` is in the order of their ids. */
export interface Arrangement { position: Position; turn: number; pieces: Piece[] }

const PLACES: Where[] = ['bar', ...Array.from({ length: 24 }, (_, i) => i + 1), 'off'];
const COLORS = ['w', 'b'] as const;
const countAt = (pos: Position, c: Color, at: Where) =>
  (typeof at === 'number' ? Math.max(0, c === 'w' ? pos.pts[at] : -pos.pts[at]) : pos[at][c]);

/** Moves as few checkers as possible to get from one position to the next, always from the top of a stack. */
export function arrange(prev: Arrangement | null, position: Position): Arrangement {
  const turn = (prev?.turn ?? 0) + 1;
  const pieces: Piece[] = [];
  COLORS.forEach((color, side) => {
    const before = prev?.pieces.filter((p) => p.color === color)
      ?? Array.from({ length: 15 }, (_, i): Piece => ({ id: side * 15 + i, color, at: 'off', index: i, count: 15, moved: 0 }));
    const stacks = new Map<Where, Piece[]>();
    for (const at of PLACES) stacks.set(at, before.filter((p) => p.at === at).sort((a, b) => a.index - b.index));
    const spare = PLACES.flatMap((at) => stacks.get(at)!.splice(countAt(position, color, at)));
    for (const at of PLACES) {
      const stack = stacks.get(at)!;
      const count = countAt(position, color, at);
      while (stack.length < count) stack.push({ ...spare.shift()!, moved: prev ? turn : 0 });
      stack.forEach((p, index) => pieces.push({ ...p, at, index, count }));
    }
  });
  return { position, turn, pieces: pieces.sort((a, b) => a.id - b.id) };
}

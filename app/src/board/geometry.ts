// Where everything on the board sits, in points. You play from the bottom, towards the bottom right.
// The renderer numbers points from your side: 1 is in the corner you bear off from, whichever colour you have.
import type { Color, Position } from '../rules';

export interface Spot { x: number; y: number }
export interface Geometry {
  width: number;
  height: number;
  /** Frame at the left and right. */
  side: number;
  /** Frame at the top and bottom; holds the borne-off checkers. */
  rail: number;
  bar: number;
  /** Width of a point. */
  column: number;
  /** Length of a point. */
  reach: number;
  /** Checker radius. */
  r: number;
  die: number;
  cube: number;
}

/** Height over width within which the board looks right. */
export const MIN_RATIO = 1.05;
export const MAX_RATIO = 1.45;

export function boardGeometry(width: number, height: number, thumb = false): Geometry {
  const u = width / 393;
  const side = 6 * u;
  const bar = 26 * u;
  const rail = thumb ? side : 23 * u;
  const column = (width - 2 * side - bar) / 12;
  const die = 36 * u;
  const reach = Math.min(height * 0.4, (height - 2 * rail - die - 14 * u) / 2);
  return { width, height, side, rail, bar, column, reach, r: column / 2 - 0.7 * u, die, cube: 23 * u };
}

/** Your number for a point. The same function turns it back. */
export const fromYourSide = (p: number, you: Color) => (you === 'w' ? p : 25 - p);

export const isBottom = (n: number) => n <= 12;
export function columnX(g: Geometry, n: number): number {
  const i = n <= 12 ? 12 - n : n - 13;
  return g.side + (i + 0.5) * g.column + (i > 5 ? g.bar : 0);
}
const baseY = (g: Geometry, n: number) => (isBottom(n) ? g.height - g.rail : g.rail);

/** Centre of the `i`th checker (from the edge) in a stack of `count`; past five they close up. */
export function stackSpot(g: Geometry, n: number, i: number, count: number): Spot {
  const step = count > 5 ? (8 * g.r) / (count - 1) : 2 * g.r;
  const fromBase = g.r + 0.5 + i * step;
  return { x: columnX(g, n), y: isBottom(n) ? g.height - g.rail - fromBase : g.rail + fromBase };
}

/** Checkers on the bar grow outwards from the cube, yours below it. */
export function barSpot(g: Geometry, yours: boolean, i: number, count: number): Spot {
  const first = g.cube / 2 + g.r + 6 * (g.width / 393);
  const room = g.height / 2 - g.rail - g.cube - 2 * g.r - first;
  const step = count > 1 ? Math.min(2 * g.r, room / (count - 1)) : 0;
  const away = first + i * step;
  return { x: g.width / 2, y: g.height / 2 + (yours ? away : -away) };
}

/** The tray: 15 slots in the frame beside each home, filled from the outer corner. */
export function tray(g: Geometry, yours: boolean) {
  const pad = g.rail * 0.15;
  const width = 6 * g.column;
  return { x: g.width - g.side - width, y: (yours ? g.height - g.rail : 0) + pad, width, height: g.rail - 2 * pad, slot: width / 15 };
}
export function traySpot(g: Geometry, yours: boolean, i: number): Spot {
  const t = tray(g, yours);
  return { x: t.x + t.width - (i + 0.5) * t.slot, y: t.y + t.height / 2 };
}

export type Place = number | 'bar' | 'off';
/** Which place, numbered from your side, lies under a touch. Below your home is the tray, even past the board's edge. */
export function placeAt(g: Geometry, x: number, y: number): Place {
  if (y > g.height - g.rail && x > g.width / 2) return 'off';
  if (Math.abs(x - g.width / 2) <= g.bar / 2) return 'bar';
  const right = x > g.width / 2;
  const i = Math.max(0, Math.min(11, Math.floor((x - g.side - (right ? g.bar : 0)) / g.column)));
  return y >= g.height / 2 ? 12 - i : 13 + i;
}

/** Outline of a point: a slim triangle whose tip is slightly rounded. */
export function pointPath(g: Geometry, n: number): string {
  const x = columnX(g, n);
  const base = baseY(g, n);
  const d = isBottom(n) ? -1 : 1;
  const half = g.column * 0.46;
  const tip = base + d * g.reach;
  const t = g.column * 0.035;
  const before = tip - d * t * 2.4;
  return `M${x - half} ${base}L${x - t} ${before}Q${x} ${tip} ${x + t} ${before}L${x + half} ${base}Z`;
}

/** Every checker still on the board, at rest; the bottom of each stack comes first. */
export function resting(g: Geometry, pos: Position, you: Color): { yours: boolean; spot: Spot }[] {
  const out: { yours: boolean; spot: Spot }[] = [];
  for (let p = 1; p <= 24; p++) {
    const count = Math.abs(pos.pts[p]);
    const yours = (pos.pts[p] > 0) === (you === 'w');
    for (let i = 0; i < count; i++) out.push({ yours, spot: stackSpot(g, fromYourSide(p, you), i, count) });
  }
  for (const c of ['w', 'b'] as const) {
    for (let i = 0; i < pos.bar[c]; i++) out.push({ yours: c === you, spot: barSpot(g, c === you, i, pos.bar[c]) });
  }
  return out;
}

/** Points are addressed as rules.ts numbers them: your bar and the way off are 25 and 0, or the reverse. */
export const exits = (you: Color) => (you === 'w' ? { barAt: 25, offAt: 0 } : { barAt: 0, offAt: 25 });
export function pointOf(place: Place, you: Color): number {
  const { barAt, offAt } = exits(you);
  return place === 'bar' ? barAt : place === 'off' ? offAt : fromYourSide(place, you);
}

/** The middle of the half where a player's dice lie, and the cube offered to them. */
export const halfCentre = (g: Geometry, side: 'you' | 'them') => (side === 'you' ? g.width - g.side - 3 * g.column : g.side + 3 * g.column);

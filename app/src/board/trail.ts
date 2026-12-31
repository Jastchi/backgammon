// Where the checkers of a turn came from: the empty place each one left, and a curved arrow to where it stands now.
// A checker that was hit gets one of its own, from where it stood to the bar.
import { checkers, isBar, isOff, other, type Color, type Move, type Position } from '../rules';
import { barSpot, fromYourSide, stackSpot, traySpot, type Geometry, type Spot } from './geometry';
import { journeys } from './moves';

export interface Trail { by: Color; moves: Move[]; hits: number[] }
export interface Arrow {
  from: Spot;
  to: Spot;
  /** Borne off: it lies in the tray now, too small to be ringed. */
  off: boolean;
  /** The way of a checker that was hit. */
  hit: boolean;
  /** Nobody stands where it was hit any more: the place needs a ring of its own. */
  empty?: boolean;
  /** How long `line` is, so that it can be drawn bit by bit. */
  length: number;
  /** SVG paths. */
  line: string;
  head: string;
}

/** `position` is the board after the turn. */
export function arrows(g: Geometry, position: Position, you: Color, { by, moves, hits }: Trail): Arrow[] {
  const yours = by === you;
  const paths = journeys(moves);
  const moved = paths.map(({ from, to }, i) => {
    // Checkers sharing a place each get their own spot in the stack, in the same order at both ends: their arrows run side by side.
    const left = paths.slice(0, i).filter((p) => p.from === from).length;
    const above = paths.slice(i + 1).filter((p) => p.to === to).length;
    const standing = isBar(by, from) ? position.bar[by] : Math.max(0, checkers(position, by, from));
    const a = isBar(by, from)
      ? barSpot(g, yours, standing + left, standing + paths.filter((p) => p.from === from).length)
      : stackSpot(g, fromYourSide(from, you), standing + left, standing);
    const off = isOff(by, to);
    const count = off ? position.off[by] : checkers(position, by, to);
    const b = off ? traySpot(g, yours, count - 1 - above) : stackSpot(g, fromYourSide(to, you), count - 1 - above, count);
    return { from: a, to: b, off, hit: false, ...curve(g, a, b, off ? g.r * 0.3 : g.r * 1.15, isBar(by, from) ? { x: b.x, y: a.y } : null) };
  });
  const them = other(by);
  return [...moved, ...hits.map((point, i) => {
    const a = stackSpot(g, fromYourSide(point, you), 0, 1);
    // The last one hit lies on top.
    const b = barSpot(g, them === you, position.bar[them] - hits.length + i, position.bar[them]);
    return { from: a, to: b, off: false, hit: true, empty: !position.pts[point], ...curve(g, a, b, g.r * 1.15, { x: a.x, y: b.y }) };
  })];
}

/**
 * Bends towards the middle of the board, and enough to be seen between neighbours. Ends `gap` before `b`.
 * To and from the bar it goes by `via` instead, to meet it sideways: clear of the cube and the others waiting there.
 */
function curve(g: Geometry, a: Spot, b: Spot, gap: number, via: Spot | null) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const inward = -dy * (g.width / 2 - mid.x) + dx * (g.height / 2 - mid.y) < 0 ? -1 : 1;
  const bend = (inward * Math.max(length * 0.35, g.r * 2.4)) / length;
  const c = via ?? { x: mid.x - dy * bend, y: mid.y + dx * bend };
  const towards = (p: Spot, d: number): Spot => {
    const l = Math.hypot(c.x - p.x, c.y - p.y);
    return { x: p.x + ((c.x - p.x) / l) * d, y: p.y + ((c.y - p.y) / l) * d };
  };
  const start = towards(a, g.r);
  const tip = towards(b, gap);
  const neck = towards(b, gap + g.r * 0.48);
  const w = { x: (tip.y - neck.y) * 0.6, y: (neck.x - tip.x) * 0.6 };
  const at = (p: Spot) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  let drawn = 0;
  for (let i = 1, last = start; i <= 16; i++) {
    const t = i / 16;
    const on = (k: keyof Spot) => (1 - t) ** 2 * start[k] + 2 * (1 - t) * t * c[k] + t * t * neck[k];
    const next = { x: on('x'), y: on('y') };
    drawn += Math.hypot(next.x - last.x, next.y - last.y);
    last = next;
  }
  return {
    length: drawn,
    line: `M${at(start)}Q${at(c)} ${at(neck)}`,
    head: `M${at(tip)}L${at({ x: neck.x + w.x, y: neck.y + w.y })}L${at({ x: neck.x - w.x, y: neck.y - w.y })}Z`,
  };
}

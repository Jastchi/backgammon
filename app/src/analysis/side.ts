// A board as the player about to roll sees it: their checkers are positive and move from 24 down to 1.
import type { Color, Position } from '../rules';

/** Points 1..24, own checkers positive. 25 is the own bar, 0 the opponent's (negative). */
export type Side = Int8Array;
export function sideOf(pos: Position, c: Color): Side {
  const s = new Int8Array(26);
  for (let p = 1; p <= 24; p++) s[p] = c === 'w' ? pos.pts[p] : -pos.pts[25 - p];
  s[25] = pos.bar[c];
  s[0] = -pos.bar[c === 'w' ? 'b' : 'w'];
  return s;
}
export function flip(s: Side): Side {
  const out = new Int8Array(26);
  for (let p = 0; p < 26; p++) out[25 - p] = -s[p];
  return out;
}

export function count(s: Side) {
  let own = 0;
  let theirs = 0;
  /** Own checker furthest from home, and theirs. */
  let last = -1;
  let theirLast = 26;
  for (let p = 0; p < 26; p++) {
    if (s[p] > 0) { own += s[p]; last = p; }
    else if (s[p] < 0) { theirs -= s[p]; if (theirLast === 26) theirLast = p; }
  }
  return { off: 15 - own, theirOff: 15 - theirs, last, theirLast };
}
/** Nobody can hit any more. */
export const isRace = (s: Side) => { const { last, theirLast } = count(s); return last <= theirLast; };
export const isOver = (s: Side) => { const { off, theirOff } = count(s); return off === 15 || theirOff === 15; };

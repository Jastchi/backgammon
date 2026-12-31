// What the board is told to draw besides the checkers.
import type { Color } from '../rules';

export interface DiceView {
  /** Same key, same throw: dice only land when it changes. */
  key: string;
  /** Whose half they lie in; in the opening roll each side has one, white's first. */
  by: Color | 'each';
  values: number[];
  used: boolean[];
}
export interface CubeView {
  value: number;
  owner: Color | null;
  /** Set while a double is waiting for an answer: the player who has to give it. */
  offeredTo: Color | null;
}

// Who a sentence is about: the same things are said about you and about your opponent.
import type { Names } from '../format';
import type { Color } from '../rules';

interface Person {
  /** "you" or a name. */
  who: string;
  /** The same at the start of a sentence. A name stays as its owner writes it. */
  Who: string;
  whose: string;
  /** Picks the form of a verb: "you win", "Mara wins". */
  does: (you: string, name: string) => string;
}
/** `me` moved, or has to decide; `them` is the other one. */
export interface Voice {
  me: Person;
  them: Person;
  /** A point, counted by `me` from 24 down to 1, in the numbers that stand on your board. */
  point: (p: number) => string;
}

export function voiceOf(by: Color, names: Names): Voice {
  const you: Person = { who: 'you', Who: 'You', whose: 'your', does: (a) => a };
  const other: Person = { who: names.them, Who: names.them, whose: `${names.them}’s`, does: (_, b) => b };
  const mine = by === names.you;
  return { me: mine ? you : other, them: mine ? other : you, point: (p) => String(mine ? p : 25 - p) };
}

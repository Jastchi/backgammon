// What can come of a game, how likely that is and what it is worth.
/** Chances to win a single game, a gammon, a backgammon, then to lose them. They add up to 1. */
export type Chances = number[];
/** What each of those outcomes is worth. */
export type Worth = readonly number[];

export const flipChances = (c: Chances): Chances => [c[3], c[4], c[5], c[0], c[1], c[2]];
export const winning = (c: Chances) => c[0] + c[1] + c[2];
export const worthOf = (c: Chances, worth: Worth) => c.reduce((sum, x, i) => sum + x * worth[i], 0);

export const average = (rolls: { share: number; chances: Chances }[]): Chances =>
  rolls.reduce((sum, r) => sum.map((x, i) => x + r.share * r.chances[i]), [0, 0, 0, 0, 0, 0]);
/** The same outcomes, valued by the other player: what is good for one is bad for the other. */
export const theirs = (worth: Worth): Worth => flipChances(worth.map((x) => -x));

/** The 21 different rolls and how many of the 36 each stands for. */
export const ROLLS = [1, 2, 3, 4, 5, 6].flatMap((a) => [1, 2, 3, 4, 5, 6].filter((b) => b <= a).map((b) => ({ a, b, of36: a === b ? 1 : 2 })));

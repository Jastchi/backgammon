// What a game is worth at a match score, and whether doubling, taking and dropping are right. Seen by one player ("I").
import type { Future } from './engine';
import { flipChances, winning, worthOf, type Chances, type Worth } from './chances';

export interface Stakes {
  /** Points I still need, and points they need. */
  mine: number;
  theirs: number;
  /** No doubling in this game. */
  crawford: boolean;
  /** Someone needed one point only when this game began. */
  last: boolean;
}
export type Owner = 'me' | 'them' | null;

/** Share of won games that are gammons, for games not played yet. */
const GAMMONS = 0.26;

/**
 * The chance of winning a match when the other side needs one point and I need `n`, before a game with doubling (which I
 * use at once, having nothing to lose) or before the Crawford game.
 */
function comeback(n: number, crawford: boolean): number {
  if (n <= 0) return 1;
  if (n === 1) return 0.5;
  const cube = crawford ? 1 : 2;
  return 0.5 * ((1 - GAMMONS) * comeback(n - cube, false) + GAMMONS * comeback(n - 2 * cube, false));
}

/** The chance of winning the match with `mine` and `theirs` points to go. `crawford`: whether the next game would be that one. */
export function matchChance(mine: number, theirs: number, crawford: boolean): number {
  if (mine <= 0) return 1;
  if (theirs <= 0) return 0;
  if (mine === 1) return 1 - comeback(theirs, crawford);
  if (theirs === 1) return comeback(mine, crawford);
  // Janowski's formula, close to the usual tables.
  const lead = Math.abs(mine - theirs);
  const ahead = 0.5 + (0.85 * lead) / (Math.max(mine, theirs) + 6);
  return mine <= theirs ? ahead : 1 - ahead;
}

/** My chance of winning the match after winning (or, below 0, losing) `points` in this game. */
const after = (s: Stakes, points: number) =>
  matchChance(s.mine - Math.max(0, points), s.theirs - Math.max(0, -points), !s.last);

/** What each outcome is worth with the cube at `cube`: my chance of winning the match from there. */
export const worthAt = (s: Stakes, cube: number): Worth => [1, 2, 3, -1, -2, -3].map((n) => after(s, n * cube));

/** Half the distance between winning and losing the plain cube: turns a loss into the unit players use for errors. */
export const unitAt = (s: Stakes, cube: number) => (after(s, cube) - after(s, -cube)) / 2;

/** How much of the ideal use of the cube is had in practice (Janowski). */
const EFFICIENCY = 0.68;
type Line = [chance: number, value: number][];

const valueAt = (line: Line, x: number) => {
  const i = Math.max(1, line.findIndex(([at]) => at >= x));
  const [[x0, y0], [x1, y1]] = [line[i - 1], line[i]];
  return x1 > x0 ? y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) : y1;
};
const chanceAt = (line: Line, y: number) => {
  const i = line.findIndex(([, v]) => v >= y);
  if (i < 0) return 1;
  if (i === 0) return 0;
  const [[x0, y0], [x1, y1]] = [line[i - 1], line[i]];
  return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
};

/**
 * My value of a game with the cube at `cube`, against having to play it out. It follows Janowski's model: with a perfect
 * cube the value runs in straight lines between the points where one side can cash in.
 */
function cubeful(s: Stakes, chances: Chances, cube: number, owner: Owner): number {
  const win = winning(chances);
  const part = (from: number, share: number, c: number) =>
    (share > 0 ? worthOf(chances.map((x, i) => (i >= from && i < from + 3 ? x / share : 0)), worthAt(s, c)) : after(s, from ? -c : c));
  const live = (c: number, o: Owner): Line => {
    const line: Line = [[0, part(3, 1 - win, c)]];
    if (canDouble(s, 'them', c, o)) line.push([chanceAt(live(2 * c, 'me'), after(s, -c)), after(s, -c)]);
    if (canDouble(s, 'me', c, o)) line.push([chanceAt(live(2 * c, 'them'), after(s, c)), after(s, c)]);
    line.push([1, part(0, win, c)]);
    return line;
  };
  return EFFICIENCY * valueAt(live(cube, owner), win) + (1 - EFFICIENCY) * worthOf(chances, worthAt(s, cube));
}
type Player = 'me' | 'them';
/** The cube is theirs to turn, and they do not win the match with it as it is. */
const canDouble = (s: Stakes, who: Player, cube: number, owner: Owner) => !s.crawford && owner !== (who === 'me' ? 'them' : 'me') && cube < (who === 'me' ? s.mine : s.theirs);

/** What I can expect when `who` is about to roll and may double first. `value`: of playing on with this cube. */
function withDouble(s: Stakes, who: Player, cube: number, owner: Owner, value: (cube: number, owner: Owner) => number): number {
  const roll = value(cube, owner);
  if (!canDouble(s, who, cube, owner)) return roll;
  return who === 'me' ? Math.max(roll, Math.min(value(2 * cube, 'them'), after(s, cube))) : Math.min(roll, Math.max(value(2 * cube, 'me'), after(s, -cube)));
}

/**
 * My value, about to roll, of rolling without a double, of a double that is taken, and of one that is dropped. It is worked
 * out after each roll and not for the average: how far one roll can swing the game is what makes a double urgent. Where
 * their next rolls are known too, both sides' next chance to double is played through; from there on the model takes over.
 */
export function doubling(s: Stakes, rolls: Pick<Future, 'share' | 'chances' | 'next'>[], cube: number, owner: Owner) {
  const later = (r: (typeof rolls)[number]) => (c: number, o: Owner): number => (r.next
    ? r.next.reduce((sum, x) => sum + x.share * withDouble(s, 'me', c, o, (c2, o2) => cubeful(s, flipChances(x.chances), c2, o2)), 0)
    : cubeful(s, r.chances, c, o));
  const over = (c: number, o: Owner) => rolls.reduce((sum, r) => sum + r.share * withDouble(s, 'them', c, o, later(r)), 0);
  return { roll: over(cube, owner), taken: over(2 * cube, 'them'), dropped: after(s, cube) };
}

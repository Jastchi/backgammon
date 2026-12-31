// Turns "what changed in the match" into a short sequence of scenes to show, one after the other.
// Pure: usePlayback.ts holds the state and runs the timer.
import { hitPoints } from '../board/moves';
import type { Trail } from '../board/trail';
import type { CubeView, DiceView } from '../board/views';
import type { Names } from '../format';
import type { GameResult, LogEntry, Match } from '../match';
import { applyMove, expandDice, other, startPosition, type Color, type Position } from '../rules';
import { entryText, wonText } from './words';

export interface Scene {
  position: Position;
  dice: DiceView | null;
  /** null in a single game, where the cube has no use. */
  cube: CubeView | null;
  note: string | null;
  /** The moves of the turn shown so far. */
  trail?: Trail;
  ms: number;
}

export interface Playback {
  match: Match;
  /** Log entries of the current game that are shown or queued. */
  seen: number;
  /** Own entries before this index were made on this screen and need no replay. */
  own: number;
  queue: Scene[];
}

const TIMING = { opening: 1300, land: 650, step: 330, rest: 1200, pass: 1700, cube: 1300, result: 2000 };

/** Which of the expanded `dice` are gone when only `left` remain. */
export function usedDice(dice: number[], left: number[]): boolean[] {
  const rest = [...left];
  // From the right, so that doubles are used up from the left.
  return dice.reduceRight<boolean[]>((used, die, k) => {
    const i = rest.indexOf(die);
    if (i >= 0) { used[k] = false; rest.splice(i, 1); }
    return used;
  }, dice.map(() => true));
}

export const throwKey = (m: Pick<Match, 'game'>, entry: number) => `${m.game}:${entry}`;

/** The match as it stands. */
export function settled(m: Match): Scene {
  const cube = m.length === 1 ? null : m.phase === 'double'
    ? { value: m.cube.value * 2, owner: m.cube.owner, offeredTo: other(m.turn) }
    : { ...m.cube, offeredTo: null };
  let dice: DiceView | null = null;
  const last = m.log[m.log.length - 1];
  if (m.phase === 'move' && m.dice) {
    const values = expandDice(m.dice);
    dice = { key: throwKey(m, m.log.length), by: m.turn, values, used: values.map(() => false) };
  } else if ((m.phase === 'roll' || m.phase === 'dice') && last?.type === 'turn') {
    // Like on a real table, the last throw stays where it is until the next one.
    const values = expandDice(last.dice);
    dice = { key: throwKey(m, m.log.length - 1), by: last.by, values, used: values.map(() => true) };
  }
  return { position: m.position, dice, cube, note: null, ms: 0 };
}


/** What there is to know about one game to show it from its start. */
export type Game = Pick<Match, 'game' | 'length' | 'log' | 'dice'>;
const start = (m: Game): Scene =>
  ({ position: startPosition(), dice: null, cube: m.length === 1 ? null : { value: 1, owner: null, offeredTo: null }, note: null, ms: 0 });

/** What one entry of the record looks like, starting from `at`. The last scene is how it leaves the board. */
export function entryScenes(at: Scene, entry: LogEntry, key: string, names: Names): Scene[] {
  const out: Scene[] = [];
  const show = (patch: Partial<Scene>) => { at = { ...at, note: null, trail: undefined, ...patch }; out.push(at); };
  if (entry.type !== 'turn') {
    const cube = entry.type === 'double' ? { value: entry.value, owner: at.cube?.owner ?? null, offeredTo: other(entry.by) }
      : entry.type === 'take' ? { value: entry.value, owner: entry.by, offeredTo: null }
        : { value: entry.value, owner: at.cube?.owner ?? null, offeredTo: null };
    show({ cube, dice: null, note: entryText(entry, names), ms: TIMING.cube });
    return out;
  }
  const values = expandDice(entry.dice);
  let used = values.map(() => false);
  const dice = { key, by: entry.by, values, used };
  if (entry.moves.length === 0) show({ dice: { ...dice, used: used.map(() => true) }, note: 'No legal move', ms: TIMING.pass });
  else show({ dice, ms: TIMING.land });
  let { position } = at;
  const before = position;
  entry.moves.forEach((move, k) => {
    position = applyMove(position, entry.by, move);
    const first = values.findIndex((d, j) => d === move.die && !used[j]);
    used = used.map((u, j) => u || j === first);
    const done = k === entry.moves.length - 1;
    const moves = entry.moves.slice(0, k + 1);
    show({ position, dice: { ...dice, used }, trail: { by: entry.by, moves, hits: hitPoints(before, entry.by, moves) }, ms: done ? TIMING.step + TIMING.rest : TIMING.step });
  });
  return out;
}

/** Scenes for the log from entry `from` on. `thrown`: the dice of that entry already lie on the board. */
function replay(m: Match, from: number, own: number, thrown: boolean, names: Names): Scene[] {
  const out: Scene[] = [];
  let at = start(m);
  m.log.forEach((entry, i) => {
    const scenes = entryScenes(at, entry, throwKey(m, i), names);
    at = scenes[scenes.length - 1];
    const silent = i < from || (entry.by === names.you && i < own);
    // An unanswered double is the settled state itself.
    const pending = entry.type === 'double' && i === m.log.length - 1;
    if (!silent && !pending) out.push(...(thrown && i === from && scenes.length > 1 ? scenes.slice(1) : scenes));
  });
  // A record that does not lead to the position on the board would move checkers that are not there.
  return samePosition(at.position, m.position) ? out : [];
}
const samePosition = (a: Position, b: Position) =>
  a.pts.every((n, p) => n === b.pts[p]) && a.bar.w === b.bar.w && a.bar.b === b.bar.b && a.off.w === b.off.w && a.off.b === b.off.b;

function opening(m: Game, names: Names): Scene[] {
  const throwOf = m.log[0]?.type === 'turn' ? m.log[0].dice : m.dice;
  if (!throwOf) return [];
  const starts = throwOf[0] > throwOf[1] ? 'w' : 'b';
  return [{
    ...start(m), dice: { key: throwKey(m, 0), by: 'each', values: [...throwOf], used: [false, false] },
    note: starts === names.you ? 'You start' : `${names.them} starts`, ms: TIMING.opening,
  }];
}

/** The opponent's latest turn, to show on the board as it stands while you decide about yours. */
export function theirTrail(m: Match, names: Names): Trail | undefined {
  let at = start(m);
  let trail: Trail | undefined;
  for (const entry of m.log) {
    at = entryScenes(at, entry, '', names).at(-1)!;
    // A double and its answer move nothing.
    if (entry.type === 'turn') trail = at.trail;
  }
  return trail?.by !== names.you && samePosition(at.position, m.position) ? trail : undefined;
}

/** A whole game, one step per entry of its record: first the opening roll, last how it ended, if it has. */
export function gameSteps(game: Game, result: GameResult | null, names: Names): Scene[][] {
  const first = opening(game, names);
  const steps = [first.length ? first : [start(game)]];
  const last = () => steps[steps.length - 1].at(-1)!;
  game.log.forEach((entry, i) => steps.push(entryScenes(last(), entry, throwKey(game, i), names)));
  if (result) steps.push([{ ...last(), dice: null, trail: undefined, note: wonText(result.winner, names), ms: TIMING.result }]);
  return steps;
}

/** Where to begin after an absence: the opponent's latest turn, unless you have answered it since. */
function lastUnanswered(m: Match, you: Color): number {
  let theirs = -1;
  let yours = -1;
  m.log.forEach((e, i) => {
    if (e.by !== you) theirs = i;
    else if (e.type !== 'turn' || e.moves.length) yours = i;
  });
  return theirs > yours ? theirs : m.log.length;
}

/** Fair dice: the game is set up, but its opening roll is still waiting for the players' numbers. */
const unthrown = (m: Match) => m.phase === 'dice' && m.log.length === 0;

/** There is something to watch again. */
export const hasBegun = (m: Match) => (m.phase !== 'ready' && !unthrown(m)) || m.results.length > 0;

const playing = (m: Match) => m.phase === 'roll' || m.phase === 'double' || m.phase === 'move' || (m.phase === 'dice' && !unthrown(m));

function resultNote(m: Match, names: Names): string | null {
  const r = m.results[m.results.length - 1];
  if (!r) return null;
  return `${wonText(r.winner, names)} game ${m.results.length}`;
}

/** The next playback state once `match` has arrived. Give null for `was` when the screen has shown nothing yet. */
export function advance(was: Playback | null, match: Match, names: Names): Playback {
  const seen = match.log.length;
  const fresh = (from: number, before: Scene[] = []): Playback =>
    ({ match, seen, own: 0, queue: [...before, ...replay(match, from, 0, false, names)] });

  if (was && was.match.game === match.game && (playing(was.match) || !playing(match))) {
    const own = was.own;
    // After a long gap (the app was in the background) only the latest turn is worth watching.
    if (seen - was.seen > 4) return fresh(lastUnanswered(match, names.you));
    const thrown = was.match.phase === 'move' && was.match.log.length === was.seen;
    return { match, seen, own, queue: [...was.queue, ...replay(match, was.seen, own, thrown, names)] };
  }
  if (!playing(match)) return { match, seen, own: 0, queue: [] };
  const justBegun = seen <= 1;
  if (!was) return justBegun ? fresh(0, opening(match, names)) : fresh(lastUnanswered(match, names.you));
  // Someone else may have started the next game before we saw how the last one ended.
  const missed = playing(was.match) && resultNote(match, names);
  const before: Scene[] = missed ? [{ ...start(match), note: missed, ms: TIMING.result }] : [];
  return justBegun ? fresh(0, [...before, ...opening(match, names)]) : fresh(lastUnanswered(match, names.you), before);
}

// A match: several games of backgammon to a number of points, with cube, Crawford rule and clock.
// Pure functions of (state, now, rng); shared by the app and the Worker. rules.ts owns the board itself.
import type { MatchSettings } from './contract';
import {
  applyMove, checkers, expandDice, homeSafe, isTurnComplete, legalMoves, other, pipCount, rollDie, startPosition, takeOff,
  type Color, type Move, type Position, type Rng,
} from './rules';
import { fairRng } from './fair-roll';
import { isHash, sha256Hex } from './sha256';

export interface ClockState {
  /** Milliseconds left in each player's bank for this game. */
  bank: Record<Color, number>;
  /** When the current decision began (server time); null while the clock is stopped. */
  startedAt: number | null;
}
/** How a game ended. `points` in GameResult already includes the cube. */
export type Ending = 'single' | 'gammon' | 'backgammon' | 'drop' | 'resign' | 'time';
/** Losing on time or resigning the match ends everything at once: that result has 0 points and the score stays as it was. */
export interface GameResult { winner: Color; points: number; how: Ending }

/** One line of the current game's record. The app animates entries it has not shown yet. */
export type LogEntry =
  | { by: Color; type: 'turn'; dice: [number, number]; moves: Move[] } // moves is empty when nothing could be played
  /** value: the cube as offered (double), as it now stands (take), or the points it cost (drop). */
  | { by: Color; type: 'double' | 'take' | 'drop'; value: number };

/**
 * Fair dice: each player holds a secret chain of numbers, every one the SHA-256 of the next. A die needs one number
 * from both, so nobody can choose or foresee it. `anchors` are the ends of the chains, fixed before the first roll.
 */
export interface FairState {
  anchors: Record<Color, string>;
  /** The number each player showed last; their next one must hash to it. */
  last: Record<Color, string>;
  /** How many pairs of numbers have been used. */
  index: number;
  /** Numbers shown for the roll that is being waited for. */
  sent: Partial<Record<Color, string>>;
  /** Who gave up doubling on their next turn, so that nobody has to wait for them. */
  waived: Partial<Record<Color, boolean>>;
}

export interface Match {
  fair?: FairState;
  length: number;
  clock: { perMove: number; bank: number } | null; // seconds
  score: Record<Color, number>;
  /** 1-based number of the game being played. */
  game: number;
  /** True while the current game is the Crawford game (no doubling). */
  crawford: boolean;
  results: GameResult[];
  /**
   * ready:  before a game; between games position, log and `game` still show the one just played. Waiting for the players named by `ready` (see Action 'ready')
   * roll:   `turn` may roll, or double if canDouble()
   * double: other(turn) must take or drop
   * move:   `turn` must play `dice`
   * over:   the match has ended; without a winner it is a draw, see `draw`
   * dice:   fair dice only: waiting for the players' numbers, actor() says whose
   */
  phase: 'ready' | 'roll' | 'double' | 'move' | 'over' | 'dice';
  ready: Record<Color, boolean>;
  position: Position;
  turn: Color;
  dice: [number, number] | null;
  cube: { value: number; owner: Color | null };
  log: LogEntry[];
  time: ClockState | null;
  winner: Color | null;
  /**
   * Fair dice: a phone that cannot check the match may offer to end it with no winner; the other decides. Once per
   * player, because the server cannot tell whether a check really failed.
   */
  draw?: Partial<Record<Color, 'offered' | 'declined'>>;
  /** Whose turns are played for them, for the rest of this game, whenever every die takes a checker off. See canTakeOff(). */
  takingOff?: Partial<Record<Color, boolean>>;
  /** How often each has switched that in this game. The server allows only so many. */
  switched?: Partial<Record<Color, number>>;
}

/** The actions about a draw. They need no number and count on no check, which is what failed. */
export const isDraw = (type: string) => type === 'offerDraw' || type === 'acceptDraw' || type === 'declineDraw';

/** `link`: the player's next number (fair dice), sent along with whatever makes a roll due. */
export type Action = { link?: string } & (
  | { type: 'link' } // only the number
  | { type: 'ready' }
  | { type: 'roll' }
  | { type: 'double' }
  | { type: 'take' }
  | { type: 'drop' }
  | { type: 'move'; moves: Move[]; waive?: boolean } // the whole turn at once; waive: no double on the next one
  | { type: 'takeOff'; on: boolean } // at any time in the game, also on the other's turn
  | { type: 'offerDraw' | 'acceptDraw' | 'declineDraw' }
  | { type: 'resign'; scope: 'game' | 'match' });

/** Tolerated beyond a player's time, so that a slow network does not lose a match. */
export const GRACE_MS = 1500;
/** Between games of a timed match the next one starts after this, ready or not. */
export const BREAK_MS = 60_000;

/** The player tried something the rules do not allow; `message` can be shown to them. */
export class IllegalAction extends Error {}

const COLORS: Color[] = ['w', 'b'];

/** A match before its first game. Timed matches wait for both players; untimed ones are meant to startGame() at once. */
export function createMatch(settings: MatchSettings, anchors?: Record<Color, string>): Match {
  return {
    ...(anchors && { fair: { anchors, last: { ...anchors }, index: 0, sent: {}, waived: {} } }),
    length: settings.length,
    clock: settings.clock && { ...settings.clock },
    score: { w: 0, b: 0 },
    game: 1,
    crawford: false,
    results: [],
    phase: 'ready',
    ready: { w: false, b: false },
    position: startPosition(),
    turn: 'w',
    dice: null,
    cube: { value: 1, owner: null },
    log: [],
    time: settings.clock && { bank: fullBanks(settings.clock.bank), startedAt: null },
    winner: null,
  };
}

const fullBanks = (seconds: number) => ({ w: seconds * 1000, b: seconds * 1000 });
const startClock = (m: Match, now: number): ClockState | null => m.time && { ...m.time, startedAt: now };

/** Sets up the next game and makes the opening roll: one die each, the higher side plays both. */
export function startGame(m: Match, now: number, rng: Rng): Match {
  const next: Match = {
    ...m,
    game: m.results.length + 1,
    crawford: isCrawford(m),
    phase: 'dice',
    ready: { w: false, b: false },
    position: startPosition(),
    turn: 'w',
    dice: null,
    cube: { value: 1, owner: null },
    log: [],
    time: m.clock && { bank: fullBanks(m.clock.bank), startedAt: now },
    ...(m.fair && { fair: { ...m.fair, sent: {}, waived: {} } }),
  };
  return next.fair ? next : openingRoll(next, rng);
}

function openingRoll(m: Match, rng: Rng): Match {
  let white: number;
  let black: number;
  let attempt = 0;
  do {
    white = rollDie(rng, `${m.game}.0.${attempt}.0`);
    black = rollDie(rng, `${m.game}.0.${attempt}.1`);
    attempt++;
  } while (white === black);
  return { ...m, phase: 'move', turn: white > black ? 'w' : 'b', dice: [white, black] };
}

/** Whether the game after `results` is the one right after someone first got to one point from winning. */
export function isCrawford(m: Pick<Match, 'length' | 'score' | 'results'>): boolean {
  const last = m.results.at(-1);
  if (!last || m.length === 1) return false;
  const before = (c: Color) => m.score[c] - (last.winner === c ? last.points : 0);
  return COLORS.some((c) => m.score[c] === m.length - 1) && COLORS.every((c) => before(c) < m.length - 1);
}

/** The points each side has once the first `games` of `results` are played. */
export const scoreAfter = (results: GameResult[], games: number): Record<Color, number> => results.slice(0, games)
  .reduce((score, r) => ({ ...score, [r.winner]: score[r.winner] + r.points }), { w: 0, b: 0 });

/**
 * Fair dice: whether `c` may already have seen a roll, so that the match can no longer be called off. Whoever's number
 * is the second one can work the roll out before sending it.
 */
export const hasRolled = (m: Match, c: Color) =>
  m.fair!.index > 0 || m.results.length > 0 || (Object.keys(m.fair!.sent).length > 0 && actor(m) === c);

/** Who has to act now; null between games and once the match is over. */
export function actor(m: Match): Color | null {
  if (m.phase === 'ready' || m.phase === 'over') return null;
  if (m.phase === 'dice') {
    // The one who did not make the match starts the opening. Later the roller goes first only after choosing to roll;
    // otherwise the other player sends theirs along with what they did, and nobody waits.
    const first: Color = m.log.length === 0 ? 'b' : cubeChoice(m, m.turn) ? m.turn : other(m.turn);
    return m.fair!.sent[first] ? other(first) : first;
  }
  return m.phase === 'double' ? other(m.turn) : m.turn;
}

/** The cube is of use to `c`: they may turn it, and winning at its present value would not already win the match. */
export const cubeAvailable = (m: Pick<Match, 'length' | 'crawford' | 'cube' | 'score'>, c: Color) =>
  m.length > 1 && !m.crawford && m.cube.owner !== other(c) && m.score[c] + m.cube.value < m.length;

/** Whether `c` may have their checkers taken off for them: all home, nothing left to hit, and no double left to think about. */
export const canTakeOff = (m: Match, c: Color) =>
  m.phase !== 'ready' && m.phase !== 'over' && homeSafe(m.position, c) && !cubeAvailable(m, c);

/** Whether `c` is asked before their dice are thrown. */
const cubeChoice = (m: Match, c: Color) => cubeAvailable(m, c) && !m.fair?.waived[c];

/**
 * Whether `c` may give up the current game now; either player may while one is running. With fair dice only the one to
 * act: their number can be on its way to the server only on their own turn, so nothing the other does can cross it.
 * And not while a roll waits for numbers, or whoever sees a bad one coming could pay one point instead of playing it.
 */
export const canResignGame = (m: Match, c: Color) =>
  (m.phase === 'roll' || m.phase === 'double' || m.phase === 'move') && (!m.fair || actor(m) === c);

export const canDouble = (m: Match, c: Color) => m.phase === 'roll' && m.turn === c && cubeAvailable(m, c);

/** Milliseconds `c` has left, for display; null in an untimed match. Outside their own decision nothing runs down. */
export function timeLeft(m: Match, c: Color, now: number): { perMove: number; bank: number } | null {
  if (!m.clock || !m.time) return null;
  const free = freeMs(m);
  const used = actor(m) === c && m.time.startedAt !== null ? Math.max(0, now - m.time.startedAt) : 0;
  return { perMove: Math.max(0, free - used), bank: Math.max(0, m.time.bank[c] - Math.max(0, used - free)) };
}

/** The free seconds of a decision. Sending a number takes no thought, but somebody has to open the app for it. */
const freeMs = (m: Match) => (m.phase === 'dice' ? Math.max(m.clock!.perMove, 60) : m.clock!.perMove) * 1000;

/** Server time from which expire() changes the match (grace included); null when nothing is running. */
export function deadline(m: Match): number | null {
  if (!m.clock || !m.time || m.time.startedAt === null) return null;
  const who = actor(m);
  if (who) return m.time.startedAt + freeMs(m) + m.time.bank[who] + GRACE_MS;
  return m.phase === 'ready' ? m.time.startedAt + BREAK_MS : null;
}

/** Applies whatever the clock has decided by `now`; the same reference when that is nothing. */
export function expire(m: Match, now: number, rng: Rng): Match {
  const at = deadline(m);
  if (at === null || now < at) return m;
  const late = actor(m);
  return late ? endMatch(m, other(late), 'time') : startGame(m, now, rng);
}

/**
 * Whether `action` left the turn as it was: a switch of "taking off" that played nothing, or an offer of a draw. Either
 * may be sent at any moment, so what the other player has laid out or sent meanwhile stays good, or it would be a way to
 * hold them up in their last seconds.
 */
export const leavesTurn = (action: { type: string; link?: string }, before: Match, after: Match): boolean =>
  ((action.type === 'takeOff' && !action.link) || action.type === 'offerDraw')
  && after.game === before.game && after.phase === before.phase && after.log.length === before.log.length;

/** Whether the match waits for `c`: to play, to answer a double, or to say they are ready. */
export const awaits = (m: Match, c: Color): boolean => (m.phase !== 'over' && m.draw?.[other(c)] === 'offered')
  || (m.phase === 'ready' ? !m.ready[c] : actor(m) === c);
/**
 * Whether the match goes on waiting as before: nothing was played, no game began or ended, and it waits for nobody new. So a roll,
 * or a number for fair dice, does not begin a new wait for a player who then has to move.
 */
export const sameWait = (before: Match, after: Match): boolean =>
  after.phase !== 'over' && (before.phase === 'ready') === (after.phase === 'ready') && before.log.length === after.log.length
  && COLORS.every((c) => !awaits(after, c) || awaits(before, c));

/**
 * What giving up the current game would cost `c`, cube included. A gammon (or backgammon) counts as soon as `c` is
 * further from saving it than the winner is from finishing, so resigning is no way out of one.
 * ponytail: compares pips only; a closed-out player with few pips left still gets off with a single game.
 */
export function resignCost(m: Match, c: Color): number {
  const { position } = m;
  const winner = other(c);
  // Pips `c` needs to bring every checker within `reach` points of bearing off.
  const pipsTo = (reach: number) => {
    let sum = position.bar[c] * (25 - reach);
    for (let p = 1; p <= 24; p++) sum += Math.max(0, checkers(position, c, p)) * Math.max(0, (c === 'w' ? p : 25 - p) - reach);
    return sum;
  };
  const left = pipCount(position, winner);
  const worst = lossFactor(position, c);
  if (worst === 3 && pipsTo(18) >= left) return m.cube.value * 3;
  const gammon = position.off[winner] > 0 || pipsTo(6) >= left;
  return m.cube.value * (gammon ? Math.min(worst, 2) : 1);
}

/** 1, or 2 for a gammon, or 3 for a backgammon, if `loser` lost with this position. */
function lossFactor(pos: Position, loser: Color): 1 | 2 | 3 {
  if (pos.off[loser] > 0) return 1;
  const home = loser === 'b' ? 1 : 19; // first point of the winner's home
  const trapped = [0, 1, 2, 3, 4, 5].some((i) => checkers(pos, loser, home + i) > 0);
  return pos.bar[loser] > 0 || trapped ? 3 : 2;
}

function endMatch(m: Match, winner: Color, how: 'time' | 'resign'): Match {
  return {
    ...m, phase: 'over', winner, results: [...m.results, { winner, points: 0, how }], time: m.time && { ...m.time, startedAt: null },
  };
}

function endGame(m: Match, winner: Color, points: number, how: Ending, now: number): Match {
  const score = { ...m.score, [winner]: m.score[winner] + points };
  const over = score[winner] >= m.length;
  return {
    ...m,
    takingOff: undefined, // asked for one game at a time
    switched: undefined,
    score,
    results: [...m.results, { winner, points, how }],
    phase: over ? 'over' : 'ready',
    ready: { w: false, b: false },
    winner: over ? winner : null,
    time: m.time && { ...m.time, startedAt: over ? null : now },
  };
}

/** Gives the turn to `c`, rolling for them unless they have the choice to double first. */
function beginTurn(m: Match, c: Color, now: number, rng: Rng): Match {
  if (cubeChoice(m, c)) return { ...m, turn: c, phase: 'roll', dice: null, time: startClock(m, now) };
  return rollFor(m, c, now, rng);
}

function rollFor(m: Match, c: Color, now: number, rng: Rng): Match {
  if (m.fair) return { ...m, turn: c, phase: 'dice', dice: null, time: startClock(m, now) };
  return throwFor(m, c, now, rng);
}

function throwFor(m: Match, c: Color, now: number, rng: Rng): Match {
  // Which roll of the game this is: the opening is 0.
  const roll = m.log.filter((e) => e.type === 'turn').length;
  const dice: [number, number] = [rollDie(rng, `${m.game}.${roll}.0.0`), rollDie(rng, `${m.game}.${roll}.0.1`)];
  if (isTurnComplete(m.position, c, expandDice(dice))) {
    return beginTurn({ ...m, log: [...m.log, { by: c, type: 'turn', dice, moves: [] }] }, other(c), now, rng);
  }
  return playForThem({ ...m, turn: c, phase: 'move', dice, time: startClock(m, now) }, now, rng);
}

/** Plays the roll of a player who asked for it, if every die takes a checker off; any other roll stays theirs. */
function playForThem(m: Match, now: number, rng: Rng): Match {
  if (m.phase !== 'move' || !m.takingOff?.[m.turn] || !canTakeOff(m, m.turn)) return m;
  const moves = takeOff(m.position, m.turn, expandDice(m.dice!));
  return moves ? playTurn(m, m.turn, moves, now, rng) : m;
}

function setTakingOff(m: Match, c: Color, on: boolean, now: number, rng: Rng): Match {
  if (on === !!m.takingOff?.[c]) return m;
  if (on && !canTakeOff(m, c)) throw new IllegalAction('Your checkers cannot be taken off for you now.');
  const next = { ...m, takingOff: { ...m.takingOff, [c]: on }, switched: { ...m.switched, [c]: (m.switched?.[c] ?? 0) + 1 } };
  if (!on || m.turn !== c || m.phase !== 'move') return next;
  const charged = chargeClock(next, c, now);
  const played = playForThem(charged, now, rng);
  // If the roll stays theirs, so does the decision, and its time is charged when they make it.
  return played === charged ? next : played;
}

function playTurn(m: Match, c: Color, moves: unknown, now: number, rng: Rng): Match {
  if (!Array.isArray(moves) || !m.dice) throw new IllegalAction('That move is not allowed.');
  let { position } = m;
  let dice = expandDice(m.dice);
  const played: Move[] = [];
  for (const wanted of moves) {
    const move = legalMoves(position, c, dice).find((l) => l.from === wanted?.from && l.to === wanted?.to && l.die === wanted?.die);
    if (!move) throw new IllegalAction('That move is not allowed.');
    position = applyMove(position, c, move);
    dice.splice(dice.indexOf(move.die), 1);
    played.push(move);
  }
  if (!isTurnComplete(position, c, dice)) throw new IllegalAction('You still have dice to play.');
  const next: Match = { ...m, position, log: [...m.log, { by: c, type: 'turn', dice: m.dice, moves: played }] };
  if (position.off[c] < 15) return beginTurn(next, other(c), now, rng);
  const factor = lossFactor(position, other(c));
  // The roll is in the log now; left here it would count as one that was never played.
  return endGame({ ...next, dice: null }, c, factor * m.cube.value, (['single', 'gammon', 'backgammon'] as const)[factor - 1], now);
}

/** Takes `c`'s number for the roll that is due, and throws the dice once both are there. */
function release(m: Match, c: Color, link: unknown, now: number): Match {
  if (m.phase !== 'dice' || actor(m) !== c) throw new IllegalAction('No number is needed from you now.');
  const at = deadline(m);
  if (at !== null && now >= at) throw new IllegalAction('Your time ran out.');
  const fair = m.fair!;
  if (!isHash(link) || sha256Hex(link) !== fair.last[c]) {
    throw new IllegalAction('That number does not fit the list it should come from.');
  }
  const mine = chargeClock(m, c, now);
  const sent = { ...fair.sent, [c]: link };
  if (!sent.w || !sent.b) return { ...mine, fair: { ...fair, sent }, time: startClock(mine, now) };
  const links = sent as Record<Color, string>;
  const rng = fairRng(fair.anchors, fair.index, links);
  const used: Match = { ...mine, fair: { ...fair, index: fair.index + 1, last: links, sent: {}, waived: { ...fair.waived, [m.turn]: false } } };
  return m.log.length === 0 ? { ...openingRoll(used, rng), time: startClock(used, now) } : throwFor(used, m.turn, now, rng);
}

/** Takes what `c` used of their bank for the decision they are making. */
function chargeClock(m: Match, c: Color, now: number): Match {
  if (!m.time) return m;
  return { ...m, time: { ...m.time, bank: { ...m.time.bank, [c]: timeLeft(m, c, now)!.bank } } };
}

/**
 * The match after `c` did `action`; the same reference if it was already done (ready twice). Throws IllegalAction.
 * Call expire() first: acting after one's time ran out is refused here.
 */
export function act(m: Match, c: Color, action: Action, now: number, rng: Rng): Match {
  const next = step(m, c, action, now, rng);
  return action.link === undefined ? next : release(next, c, action.link, now);
}

function step(m: Match, c: Color, action: Action, now: number, rng: Rng): Match {
  if (m.phase === 'over') throw new IllegalAction('This match is over.');
  if (action.type === 'resign' && action.scope === 'match') return endMatch(m, other(c), 'resign');
  if (isDraw(action.type)) return draw(m, c, action.type);
  // Whoever plays on takes their offer back, or the other could keep it and accept once a roll goes badly.
  if (m.draw?.[c] === 'offered') m = { ...m, draw: { ...m.draw, [c]: 'declined' } };
  if (action.type === 'ready') return markReady(m, c, now, rng);
  if (action.type === 'link') return m;
  if (m.phase === 'ready') throw new IllegalAction('The next game has not started yet.');
  if (action.type === 'takeOff') return setTakingOff(m, c, action.on === true, now, rng);
  if (action.type === 'resign' && action.scope === 'game') {
    if (m.phase === 'dice') throw new IllegalAction('Wait for the roll, or resign the match.');
    if (!canResignGame(m, c)) throw new IllegalAction('With fair dice you can give up a game only on your turn.');
    return endGame(m, other(c), resignCost(m, c), 'resign', now);
  }

  if (actor(m) !== c) throw new IllegalAction('It is not your turn.');
  const at = deadline(m);
  if (at !== null && now >= at) throw new IllegalAction('Your time ran out.');
  const mine = chargeClock(m, c, now);
  const log = (type: 'double' | 'take' | 'drop', value: number): LogEntry[] => [...m.log, { by: c, type, value }];
  const doubled = m.cube.value * 2;
  switch (`${m.phase}/${action.type}`) {
    case 'roll/roll':
      return rollFor(mine, c, now, rng);
    case 'roll/double':
      if (!canDouble(m, c)) throw new IllegalAction('You cannot double now.');
      return { ...mine, phase: 'double', log: log('double', doubled), time: startClock(mine, now) };
    case 'double/take':
      // The doubler has just given the cube away, so there is nothing left to decide before rolling.
      return rollFor({ ...mine, cube: { value: doubled, owner: c }, log: log('take', doubled) }, other(c), now, rng);
    case 'double/drop':
      return endGame({ ...mine, log: log('drop', m.cube.value) }, other(c), m.cube.value, 'drop', now);
    case 'move/move': {
      const { moves, waive } = action as { moves: unknown; waive?: boolean };
      const before = waive && mine.fair ? { ...mine, fair: { ...mine.fair, waived: { ...mine.fair.waived, [c]: true } } } : mine;
      return playTurn(before, c, moves, now, rng);
    }
    default:
      throw new IllegalAction(m.phase === 'double' ? 'Take or drop the double first.' : 'You cannot do that now.');
  }
}

/** The clock keeps running: an offer must not be a way to stop it. */
function draw(m: Match, c: Color, type: string): Match {
  if (!m.fair) throw new IllegalAction('A draw can only be offered with fair dice.');
  if (type === 'offerDraw') {
    if (m.draw?.[c]) throw new IllegalAction('You have already offered a draw in this match.');
    return { ...m, draw: { ...m.draw, [c]: 'offered' } };
  }
  if (m.draw?.[other(c)] !== 'offered') throw new IllegalAction('There is no draw to answer.');
  if (type === 'declineDraw') return { ...m, draw: { ...m.draw, [other(c)]: 'declined' } };
  return { ...m, phase: 'over', winner: null, dice: null, time: m.time && { ...m.time, startedAt: null } };
}

function markReady(m: Match, c: Color, now: number, rng: Rng): Match {
  // A second "ready" with a number can arrive once the game waits for that number.
  if (m.phase === 'dice' && m.log.length === 0) return m;
  if (m.phase !== 'ready') throw new IllegalAction('The game has already started.');
  if (m.ready[c]) return m;
  const ready = { ...m.ready, [c]: true };
  return !m.clock || ready[other(c)] ? startGame(m, now, rng) : { ...m, ready };
}

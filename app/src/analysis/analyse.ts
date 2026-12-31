// Goes through one finished game and judges every decision both players had. Pure apart from giving way to the screen.
import { cubeAvailable, isCrawford, scoreAfter, type LogEntry, type Match } from '../match';
import { applyMove, expandDice, legalMoves, other, startPosition, without, type Color, type Move, type Position } from '../rules';
import { evaluate, futuresFar } from './engine';
import { average, flipChances, theirs, winning, worthOf, type Chances } from './chances';
import { flip, sideOf } from './side';
import { percent, type Names } from '../format';
import { ideaOf, situation } from './plan';
import { reasons, type Outcome } from './reasons';
import { doubling, unitAt, worthAt, type Owner, type Stakes } from './stakes';
import { voiceOf, type Voice } from './voice';

export type Grade = 'best' | 'good' | 'slip' | 'mistake' | 'blunder';
export interface Decision {
  /** Index into the game's record. */
  entry: number;
  by: Color;
  /** `roll`: rolled where a double was right. */
  kind: 'move' | 'double' | 'take' | 'drop' | 'roll';
  grade: Grade;
  /** The chance of winning the match (in a single game, the game) that this gave away. */
  lost: number;
  /** What to do instead; null when nothing was better. */
  better: LogEntry | null;
  why: string[];
  /** What the move that was played was for, as "hit a checker"; null when nothing stands out. */
  idea: string | null;
  /** What the game was about at that moment. */
  situation: string;
}
export type PlayedMatch = Pick<Match, 'length' | 'results'>;

/** From these losses on, in half the value of the game (what players call equity), the word gets harsher. */
const LIMITS: [Grade, number][] = [['blunder', 0.16], ['mistake', 0.08], ['slip', 0.04], ['good', 0.01]];
const gradeOf = (loss: number): Grade => LIMITS.find(([, from]) => loss >= from)?.[0] ?? 'best';
/** The nets sort all plays. Of the first few, those within this much of the best are compared by looking further ahead. */
const CLOSE_LOOK = { plays: 5, within: 0.12 };
/** How far. Measured with tools/engine/exam.mts: 2 loses 0.0008 points a decision against GNU Backgammon, 1 about 0.003. */
const ROLLS_AHEAD = 2;

interface Turn { moves: Move[]; position: Position }
const keyOf = (p: Position, dice: number[]) => `${p.pts}|${p.bar.w}|${p.bar.b}|${dice.length > 1 ? dice.length : dice}`;

/** Every position the roll can lead to, with one way of getting there. */
export function turnsOf(position: Position, c: Color, roll: [number, number]): Turn[] {
  const done = new Map<string, Turn>();
  const seen = new Set<string>();
  const open: (Turn & { dice: number[] })[] = [{ position, moves: [], dice: expandDice(roll) }];
  for (let t = open.pop(); t; t = open.pop()) {
    const next = t.dice.length ? legalMoves(t.position, c, t.dice) : [];
    if (!next.length) done.set(keyOf(t.position, []), t);
    for (const m of next) {
      const position_ = applyMove(t.position, c, m);
      const dice = without(t.dice, m.die);
      const key = keyOf(position_, dice);
      if (!seen.has(key)) { seen.add(key); open.push({ position: position_, moves: [...t.moves, m], dice }); }
    }
  }
  return [...done.values()];
}

/** Lets the screen be drawn now and then: on a phone a whole game takes some seconds. */
function breather() {
  let last = performance.now();
  return async () => {
    if (performance.now() - last < 12) return;
    await new Promise<void>((go) => { setTimeout(go, 0); });
    last = performance.now();
  };
}

export async function analyse(match: PlayedMatch, game: number, log: LogEntry[], names: Names, onProgress: (share: number) => void = () => {}): Promise<Decision[]> {
  const { length } = match;
  const results = match.results.slice(0, game - 1);
  const score = scoreAfter(results, results.length);
  const crawford = isCrawford({ length, score, results });
  const last = score.w === length - 1 || score.b === length - 1;
  const stakesOf = (c: Color): Stakes => ({ mine: length - score[c], theirs: length - score[other(c)], crawford, last });

  const breathe = breather();
  const out: Decision[] = [];
  let position = startPosition();
  let cube: Match['cube'] = { value: 1, owner: null };
  const add = (entry: number, kind: Decision['kind'], lost: number, better: LogEntry | null, why: string[], idea: string | null = null) => {
    const { by } = log[entry];
    const grade = gradeOf(lost / unitAt(stakesOf(by), cube.value));
    out.push({ entry, by, kind, idea, situation: situation(sideOf(position, by), voiceOf(by, names)), grade, lost: grade === 'best' ? 0 : lost, better: grade === 'best' ? null : better, why });
  };
  /** The three ways a double can go, for `c` about to roll, and what they can expect. */
  const cubeOf = async (c: Color, ahead = ROLLS_AHEAD) => {
    const s = stakesOf(c);
    const rolls = await futuresFar(sideOf(position, c), worthAt(s, cube.value), ahead, breathe);
    const owner: Owner = cube.owner === null ? null : cube.owner === c ? 'me' : 'them';
    return { chances: average(rolls), ...doubling(s, rolls, cube.value, owner) };
  };

  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    onProgress(i / log.length);
    const by = e.by;
    const stakes = stakesOf(by);
    const unit = unitAt(stakes, cube.value);
    const voice = voiceOf(by, names);
    if (e.type !== 'turn') {
      const d = await cubeOf(e.type === 'double' ? by : other(by));
      if (e.type === 'double') add(i, 'double', d.roll - Math.min(d.taken, d.dropped), null, aboutDoubling(d, voice));
      else {
        const lost = (d.taken - d.dropped) * (e.type === 'take' ? 1 : -1);
        const better: LogEntry = e.type === 'take' ? { by, type: 'drop', value: cube.value } : { by, type: 'take', value: 2 * cube.value };
        add(i, e.type, lost, better, aboutTaking(d, cube.value, voice));
      }
      if (e.type === 'take') cube = { value: e.value, owner: by };
      continue;
    }
    if (i > 0 && log[i - 1].type === 'turn' && cubeAvailable({ length, crawford, cube, score }, by)) {
      const missed = (x: Awaited<ReturnType<typeof cubeOf>>) => Math.min(x.taken, x.dropped) - x.roll;
      // Most of the time nobody thinks of doubling, and a short look is enough to see that.
      let d = await cubeOf(by, 1);
      if (missed(d) / unit > -0.1) d = await cubeOf(by);
      const lost = missed(d);
      // Rolling on is right most of the time, so it is only worth a word when it was not.
      if (lost / unit >= 0.04) add(i, 'roll', lost, { by, type: 'double', value: 2 * cube.value }, aboutDoubling(d, voice));
    }
    const played = e.moves.reduce((p, m) => applyMove(p, by, m), position);
    const turns = turnsOf(position, by, e.dice);
    if (turns.length > 1) {
      const worth = worthAt(stakes, cube.value);
      const quick = turns.map((t) => ({ t, side: sideOf(t.position, by) })).map((x) => ({ ...x, value: worthOf(flipChances(evaluate(flip(x.side))), worth) }))
        .sort((a, b) => b.value - a.value);
      const same = keyOf(played, []);
      const isPlayed = (t: Turn) => keyOf(t.position, []) === same;
      const looked: ({ t: Turn } & Outcome)[] = [];
      for (const x of quick.filter((q, n) => n < 2 || isPlayed(q.t) || (n < CLOSE_LOOK.plays && quick[0].value - q.value < CLOSE_LOOK.within * unit))) {
        const next = await futuresFar(flip(x.side), theirs(worth), ROLLS_AHEAD, breathe);
        const chances = flipChances(average(next));
        looked.push({ ...x, next, chances, value: worthOf(chances, worth) });
      }
      looked.sort((a, b) => b.value - a.value);
      const mine = looked.find((x) => isPlayed(x.t))!;
      const lost = looked[0].value - mine.value;
      const right = gradeOf(lost / unit) === 'best';
      // A right move is explained against the best of the others.
      const [better, against] = right ? [mine, looked.find((x) => x !== mine)!] : [looked[0], mine];
      const gammons = worth[1] !== worth[0] || worth[4] !== worth[3];
      const before = sideOf(position, by);
      const why = right && better.value - against.value < 0.01 * unit ? ['There was more than one good way to play this roll.'] : reasons(before, better, against, voice, gammons);
      add(i, 'move', lost, { ...e, moves: better.t.moves }, why, ideaOf(before, mine, looked.filter((x) => x !== mine), voice));
    }
    position = played;
  }
  onProgress(1);
  return out;
}

type Cube = ReturnType<typeof doubling> & { chances: Chances };
const gammonShare = (c: Chances) => c[1] + c[2];

/** `me` is the player who may double. */
function aboutDoubling({ chances, roll, taken, dropped }: Cube, { me, them }: Voice): string[] {
  const facts = `Before the roll ${me.who} ${me.does('win', 'wins')} ${percent(winning(chances))} of games from here, ${percent(gammonShare(chances))} with a gammon.`;
  if (roll >= Math.min(taken, dropped)) {
    return [facts, dropped < taken ? 'That is too good to double: playing on for a gammon is worth more than the points for a drop.'
      : `That is too little for a double at this score: ${them.who} ${them.does('take', 'takes')}, and the cube is then ${them.does('yours', 'theirs')} to use.`];
  }
  return [facts, dropped < taken ? `That is enough to win the game at once: ${them.who} should drop.` : `That is enough for a double. ${them.Who} should still take it.`];
}

/** `me` is the player who was asked. */
function aboutTaking({ chances, taken, dropped }: Cube, stake: number, { me }: Voice): string[] {
  const facts = `${me.Who} still ${me.does('win', 'wins')} ${percent(1 - winning(chances))} of games from here, and ${me.does('lose', 'loses')} ${percent(gammonShare(chances))} by a gammon.`;
  return [facts, taken < dropped ? `At this score that is enough to play on. A drop costs ${stake} for certain.` : `At this score that is too little. It is better to lose ${stake} and start afresh.`];
}

// How the dice of a match fell, and what fair dice usually do. Pure.
import type { LogEntry } from '../match';
import { expandDice, type Color } from '../rules';

export interface DiceCount {
  rolls: number;
  /** Doubles count four times, as they are played. */
  pips: number;
  doubles: number;
  /** How often each number came up; index 0 is a one. */
  faces: number[];
  /** How often each throw came up: `pairs[first die - 1][second die - 1]`. */
  pairs: number[][];
}

const nothing = (): DiceCount => ({ rolls: 0, pips: 0, doubles: 0, faces: Array<number>(6).fill(0), pairs: Array.from({ length: 6 }, () => Array<number>(6).fill(0)) });

/** Counts each player's rolls. The opening roll of a game is left out: it is rolled again until it is no double, one die each. */
export function countDice(logs: LogEntry[][]): Record<Color, DiceCount> {
  const count = { w: nothing(), b: nothing() };
  for (const log of logs) {
    // A game always begins with the opening roll, so the first entry is the turn it was played in.
    for (const e of log.slice(1)) {
      if (e.type !== 'turn') continue;
      const c = count[e.by];
      c.rolls++;
      c.pips += expandDice(e.dice).reduce((sum, die) => sum + die, 0);
      if (e.dice[0] === e.dice[1]) c.doubles++;
      for (const die of e.dice) c.faces[die - 1]++;
      c.pairs[e.dice[0] - 1][e.dice[1] - 1]++;
    }
  }
  return count;
}

/** Every roll of a match with tabs in between, which spreadsheets take as a table. `logs[0]` is game 1; null has no record. */
export function rollTable(logs: (LogEntry[] | null)[], names: Record<Color, string>): string {
  const rows = logs.flatMap((log, game) => (log ?? []).flatMap((e, i) =>
    (e.type === 'turn' ? [[game + 1, names[e.by], ...e.dice, i === 0 ? 'opening' : ''].join('\t')] : [])));
  return [['Game', 'Player', 'Die 1', 'Die 2', 'Note'].join('\t'), ...rows].join('\n');
}

/** Of 36 rolls: 294 pips together, and 3066 when each is squared first. */
const MEAN_PIPS = 294 / 36;
const SD_PIPS = Math.sqrt(3066 / 36 - MEAN_PIPS ** 2);

/** Between what the average pips of `rolls` fair rolls lie, about 19 times out of 20. */
export function usualPips(rolls: number): [low: number, high: number] {
  const off = (1.96 * SD_PIPS) / Math.sqrt(rolls);
  return [Math.max(3, MEAN_PIPS - off), Math.min(24, MEAN_PIPS + off)];
}

/** Between what the number of doubles in `rolls` fair rolls lies, at least 19 times out of 20. */
export function usualDoubles(rolls: number): [low: number, high: number] {
  let chance = (5 / 6) ** rolls; // of exactly k doubles
  let upTo = chance; // of k doubles or fewer
  let low = -1;
  for (let k = 0; ; k++) {
    if (low < 0 && upTo > 0.025) low = k;
    if (upTo >= 0.975 || k === rolls) return [low, k];
    chance *= (rolls - k) / (k + 1) / 5;
    upTo += chance;
  }
}

/** The share of all dice that showed `face + 1`. */
export const faceShare = ({ rolls, faces }: DiceCount, face: number) => (rolls ? faces[face] / (2 * rolls) : 0);

/** Compares with what fair dice do; `text` is how the numbers are written. */
export function comparedWith(value: number, [low, high]: [number, number], text: (n: number) => string): string {
  const usual = `${text(low)} to ${text(high)}`;
  // As written: 7.17 is not below a limit of 7.21 when both read 7.2.
  const [shown, least, most] = [value, low, high].map((n) => Number(text(n)));
  return shown < least ? `Below usual, which is ${usual}` : shown > most ? `Above usual, which is ${usual}` : `Usual is ${usual}`;
}

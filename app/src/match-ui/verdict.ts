// The analysis in words: how good a decision was, what was done, and what would have been better. Pure.
import type { Decision, Grade } from '../analysis/analyse';
import { percent, plural, type Names } from '../format';
import type { LogEntry } from '../match';
import type { Color } from '../rules';
import { nameOf, turnText } from './words';

const GRADES: Record<Grade, string> = { best: 'Best move', good: 'Good move', slip: 'Small slip', mistake: 'Mistake', blunder: 'Blunder' };
export const isRight = (d: Decision) => d.grade === 'best' || d.grade === 'good';
export const gradeName = (d: Decision) => (d.kind !== 'move' && isRight(d) ? 'Right decision' : GRADES[d.grade]);

const costOf = (lost: number) => (lost < 0.005 ? 'less than 1%' : percent(lost));
/** "Cost you 12%" */
export const shortCost = (d: Decision, names: Names) => `Cost ${d.by === names.you ? 'you' : names.them} ${costOf(d.lost)}`;
/** The same as a sentence; null where nothing was lost. */
export const costText = (d: Decision, names: Names, length: number) => (d.lost > 0
  ? `That cost ${d.by === names.you ? 'you' : names.them} ${costOf(d.lost)} of ${d.by === names.you ? 'your' : 'their'} chance to win the ${length === 1 ? 'game' : 'match'}.` : null);

export const ideaText = (d: Decision) => d.idea && (isRight(d) ? `The idea: to ${d.idea}.` : `The idea was probably to ${d.idea}.`);

/** What was done, and what was better. */
export function didText(d: Decision, e: LogEntry, names: Names): { did: string; better: string | null } {
  const who = nameOf(d.by, names);
  const own = (x: LogEntry) => (x.type === 'turn' ? turnText(x.moves, d.by, names.you) : x.type === 'double' ? 'double first' : x.type === 'take' ? 'take the double' : 'drop the double');
  const did = d.kind === 'roll' ? `${who} rolled without doubling.`
    : d.kind === 'double' ? `${who} doubled.` : d.kind === 'take' ? `${who} took the double.` : d.kind === 'drop' ? `${who} dropped the double.`
      : `${who} played ${own(e)}.`;
  if (d.grade === 'best') return { did, better: null };
  return { did, better: d.kind === 'double' ? 'Better: roll without doubling.' : d.better && `Better: ${own(d.better)}.` };
}

/** "You, 6 and 1" or "Anna, missed double" */
export const decisionTitle = (d: Decision, e: LogEntry, names: Names) =>
  `${nameOf(d.by, names)}, ${d.kind === 'roll' ? 'missed double' : e.type === 'turn' ? `${e.dice[0]} and ${e.dice[1]}` : e.type}`;

/** How one player did in a game, in two lines. `short`: next to each other there is room for few words. */
export function gameScore(decisions: Decision[], by: Color, names: Names, short: boolean): { title: string; detail: string | null } {
  const own = decisions.filter((d) => d.by === by);
  const bad = own.filter((d) => !isRight(d));
  const good = own.length - bad.length;
  const who = nameOf(by, names);
  const parts = (['blunder', 'mistake', 'slip'] as const).map((g) => ({ g, n: bad.filter((d) => d.grade === g).length })).filter(({ n }) => n)
    .map(({ g, n }) => plural(n, GRADES[g].toLowerCase()));
  return {
    title: short ? `${who}: ${good} of ${own.length} good` : !own.length ? `${who} had nothing to decide` : !bad.length ? `${who} decided everything well`
      : `${who} decided well ${good} of ${own.length} times`,
    detail: !own.length ? null : parts.length ? `${parts.join(', ')}.` : 'No mistakes in this game.',
  };
}

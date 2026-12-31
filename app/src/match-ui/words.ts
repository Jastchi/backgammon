// What happened in a match, in plain sentences.
import type { MatchView } from '../contract';
import type { GameResult, LogEntry, Match } from '../match';
import { fromYourSide } from '../board/geometry';
import { journeys } from '../board/moves';
import { isBar, isOff, other, type Color, type Move } from '../rules';
import { plural, type Names } from '../format';

export const points = (n: number) => plural(n, 'point');

export const nameOf = (c: Color | null, names: Names) => (c === names.you ? 'You' : names.them);
export const wonText = (winner: Color | null, names: Names) => `${nameOf(winner, names)} won`;

/** 65_000 → "1:05". Rounded up, so that 0:00 means it is over. */
export function clockFace(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function how(r: GameResult, names: Names): string {
  const loser = r.winner === names.you ? names.them : 'You';
  const worth = points(r.points);
  switch (r.how) {
    case 'single': return worth;
    case 'gammon': return `Gammon, ${worth}`;
    case 'backgammon': return `Backgammon, ${worth}`;
    case 'drop': return `${loser} dropped the double, ${worth}`;
    case 'resign': return `${loser} resigned${r.points ? `, ${worth}` : ' the match'}`;
    case 'time': return `${loser} ran out of time`;
  }
}

/** How a game ended, without who won. In a single game the points say nothing. */
export function endingText(r: GameResult, length: number, names: Names): string {
  if (length > 1) return how(r, names);
  return r.how === 'single' ? 'Single game' : r.points ? how(r, names).split(', ')[0] : how(r, names);
}

/** Headline and detail for the end of a game or of the match. */
export function outcome(m: Match, names: Names): { title: string; detail: string } {
  // A draw ends the match in the middle of a game, so there is no result for it.
  if (m.phase === 'over' && !m.winner) return { title: 'Draw', detail: 'The dice couldn’t be checked' };
  const r = m.results[m.results.length - 1];
  const won = wonText(r.winner, names);
  const score = `${m.score[names.you]}–${m.score[other(names.you)]}`;
  const over = m.phase === 'over';
  if (m.length === 1) return { title: won, detail: endingText(r, m.length, names) };
  if (!over) return { title: `${won} game ${m.results.length}`, detail: `${how(r, names)}. It’s ${score} in a match to ${m.length}.` };
  return { title: `${won} the match`, detail: r.points ? `${score} in a match to ${m.length}` : `${how(r, names)} at ${score}` };
}

const stop = (n: number, c: Color, you: Color) => (isBar(c, n) ? 'bar' : isOff(c, n) ? 'off' : String(fromYourSide(n, you)));
const moveText = (m: Move, c: Color, you: Color) => `${stop(m.from, c, you)} to ${stop(m.to, c, you)}`;

/** A whole turn in few words: a checker that moves on counts once, and equal moves are put together. */
export function turnText(moves: Move[], c: Color, you: Color): string {
  const counts = new Map<string, number>();
  for (const p of journeys(moves)) {
    const text = `${stop(p.from, c, you)} to ${stop(p.to, c, you)}`;
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return [...counts].map(([text, n]) => (n > 1 ? `${text} (${n} times)` : text)).join(', ');
}

/** One entry of the record in a few words. */
export function entryText(e: LogEntry, names: Names): string {
  if (e.type !== 'turn') return `${nameOf(e.by, names)} ${e.by === names.you ? e.type : `${e.type}s`}`;
  return `${nameOf(e.by, names)}, ${e.dice[0]} and ${e.dice[1]}`;
}

/** The same in full for a screen reader, in your point numbers. */
export function entrySentence(e: LogEntry, names: Names): string {
  if (e.type !== 'turn') return `${entryText(e, names)}.`;
  const moves = e.moves.map((x) => moveText(x, e.by, names.you)).join(', ');
  return `${nameOf(e.by, names)} rolled ${e.dice[0]} and ${e.dice[1]}${moves ? ` and played ${moves}` : ' and could not move'}.`;
}

/** The opponent's latest turn for a screen reader. */
export function lastTurnText(m: Match, names: Names): string {
  const e = m.log[m.log.length - 1];
  return e?.type === 'turn' && e.by !== names.you ? entrySentence(e, names) : '';
}

/** Who sits where, seen from `me`. */
export function sidesOf(view: MatchView, me: string) {
  const you: Color = view.white.id === me ? 'w' : 'b';
  const [mine, theirs] = you === 'w' ? [view.white, view.black] : [view.black, view.white];
  return { you, them: other(you), opponent: theirs, yourName: mine?.name ?? 'You', theirName: theirs?.name ?? 'Your opponent' };
}

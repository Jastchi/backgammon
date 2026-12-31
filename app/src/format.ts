// Words for matches, clocks, results and times, so that every screen says the same thing the same way.
import type { ClockSetting, MatchSettings, MatchSummary, Person, Presence } from './contract';
import type { Color } from './rules';

/** Whose side is told about a match, and what the other one is called. */
export interface Names { you: Color; them: string }

type Score = { you: number; them: number };

/** "45 s", "90 s", "10 min" */
export const duration = (seconds: number) => (seconds >= 60 && seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds} s`);

/** "1 roll", "2 rolls" */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const percent = (share: number) => `${Math.round(share * 100)}%`;

/** "45 seconds", "10 minutes"; `adjective` goes in between: "1 free minute" */
const longDuration = (seconds: number, adjective = '') =>
  (seconds >= 60 && seconds % 60 === 0 ? plural(seconds / 60, `${adjective}minute`) : plural(seconds, `${adjective}second`));

export const lengthText = (length: number) => (length === 1 ? 'Single game' : `Match to ${length}`);

export function clockText(clock: ClockSetting | null): string {
  if (!clock) return 'No time limit';
  const { perMove, bank } = clock;
  if (!perMove) return `${duration(bank)} per game`;
  return bank ? `${duration(bank)} + ${duration(perMove)} per move` : `${duration(perMove)} per move`;
}

export const settingsText = (s: MatchSettings) => `${lengthText(s.length)}, ${clockText(s.clock).replace('No', 'no')}${s.fair ? ', provably fair dice' : ''}`;

/** What people read before they turn fair dice on or accept them. */
export const fairSentence = 'Your two phones each make a secret list of numbers. Every roll needs one number from both, so nobody can pick or foresee it, not even the server.';

/** What "Keep taking off" does. That it is not always the best move stays unsaid: it would be a hint. */
export const takingOffText = (fair: boolean, notified: boolean): string[] => [
  `When every die can take a checker off, your turn is played for you${fair ? '' : ', even with the app closed'}.`,
  'If it can play the roll you have now, it does so at once.',
  `Any other roll you play yourself.${notified ? ' You get a notification when it’s your turn.' : ''}`,
  ...(fair ? ['With provably fair dice, you both need to have the app open for every roll.'] : []),
  'It lasts until this game ends. You can switch it off at any time.',
];

/** What a time setting means at the board, in a sentence or two. */
export function clockSentence(clock: ClockSetting | null): string {
  if (!clock) return 'Take as long as you like, minutes or days.';
  const { perMove, bank } = clock;
  if (!perMove) return `You each have ${longDuration(bank)} per game. If they run out, you lose the match.`;
  if (!bank) return `You each have ${longDuration(perMove)} for every move. If time runs out, you lose the match.`;
  const banked = longDuration(bank);
  return `Every move starts with ${longDuration(perMove, 'free ')}. After that, your ${banked} ${bank === 60 ? 'runs' : 'run'}. If ${bank === 60 ? 'it runs' : 'they run'} out, you lose the match.`;
}

export const scoreText = (s: Score) => `${s.you}–${s.them}`;

/** "2–1 in a match to 5" */
export const standingText = (m: Pick<MatchSummary, 'settings' | 'score'>) =>
  (m.settings.length === 1 ? 'Single game' : `${scoreText(m.score)} in a match to ${m.settings.length}`);

/** Losing on time or resigning leaves the score as it was, so the result is said in words. */
export const resultText = (m: Pick<MatchSummary, 'won'>) => (m.won === null ? 'Draw' : m.won ? 'You won' : 'You lost');

export function recordText({ won, lost }: { won: number; lost: number }, name: string): string {
  if (!won && !lost) return 'No wins or losses yet';
  if (won === lost) return `Level at ${won}–${lost}`;
  return won > lost ? `You lead ${won}–${lost}` : `${name} leads ${lost}–${won}`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", "12 Dec" */
export function ago(t: number, now: number): string {
  const passed = now - t;
  if (passed < MINUTE) return 'just now';
  if (passed < HOUR) return `${Math.floor(passed / MINUTE)} min ago`;
  const days = Math.round((midnight(now) - midnight(t)) / DAY); // rounded: a day is 23 or 25 hours when the clocks change
  if (days === 0) return `${Math.floor(passed / HOUR)} h ago`;
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  const date = new Date(t);
  const year = date.getFullYear() === new Date(now).getFullYear() ? '' : ` ${date.getFullYear()}`;
  return `${date.getDate()} ${MONTHS[date.getMonth()]}${year}`;
}

/** "Online", "Last online 5 min ago"; null for someone who has never been here. */
export function presenceText({ online, lastSeen }: Presence, now: number, short = false): string | null {
  if (online) return 'Online';
  if (lastSeen === null) return null;
  return short ? 'Offline' : `Last online ${ago(lastSeen, now)}`;
}

/** Where a pasted invite link, friend link or bare match code leads in the app; null when it is none of them. */
export function invitePath(text: string): `/j/${string}` | `/add/${string}` | null {
  const link = text.match(/\/(j|add)\/([\w-]+)\/?(?:[?#].*)?$/);
  if (link) return `/${link[1] as 'j' | 'add'}/${link[2]}`;
  const code = text.replace(/[\s-]/g, '').toUpperCase();
  return /^[A-Z0-9]{6}$/.test(code) ? `/j/${code}` : null;
}

export const NAME_RULE = 'Use 2 to 16 letters, numbers, - or _.';
export const isName = (name: string) => /^[\p{L}\p{N}_-]{2,16}$/u.test(name);

/** Online friends first, then whoever was here last. */
export const byPresence = (a: Person & Presence, b: typeof a) =>
  Number(b.online) - Number(a.online) || (b.lastSeen ?? 0) - (a.lastSeen ?? 0) || a.name.localeCompare(b.name);

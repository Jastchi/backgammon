// What is worth telling someone who is not looking: the Worker sends it as a notification, the app shows it as a banner.
import { other } from './rules';
import type { Home, MatchSummary } from './contract';
import { actor, awaits, type Match } from './match';
import type { Color } from './rules';

export interface News {
  title: string;
  body: string;
  /** Where it leads in the app. A newer one for the same path replaces the older. */
  path: string;
}
/** What a match can want from a player: the news when it begins, and what a reminder says it is waiting for. */
const ASKED = {
  move: ['It’s your turn.', 'your move'],
  double: ['Wants to double.', 'your answer to the double'],
  number: ['Open the app so they can roll.', 'you to open the app so they can roll'], // fair dice: the other player's roll waits for this phone
  ready: ['The next game is ready.', 'you'],
  draw: ['Offers a draw.', 'your answer to the draw offer'],
} as const;
/** What the match wants from `you` now; null if nothing. Playing on comes before a draw offer, which it leaves open. */
function asked(m: Match, you: Color): keyof typeof ASKED | null {
  if (!awaits(m, you)) return null;
  if (m.phase === 'ready' && !m.ready[you]) return 'ready';
  if (actor(m) !== you) return 'draw';
  return m.phase === 'double' ? 'double' : m.phase === 'dice' && m.turn !== you ? 'number' : 'move';
}

const match = (title: string, body: string, code: string): News => ({ title, body, path: `/match/${code}` });
export const joined = (name: string, code: string) => match(name, 'Joined your match.', code);
export const challenge = (name: string, code: string): News => ({ ...match(name, 'Challenges you to a match.', code), path: `/j/${code}` });
export const friendRequest = (name: string): News => ({ title: name, body: 'Wants to be your friend.', path: '/friends' });
const yourTurn = (name: string, code: string) => match(name, ASKED.move[0], code);
const over = (name: string, won: boolean | null, code: string) =>
  match(name, `The match is over. ${won === null ? 'It’s a draw.' : won ? 'You won.' : 'You lost.'}`, code);

/** What a change of a match means for `you`; null if it asks nothing new of you. */
export function matchNews(before: Match, after: Match, you: Color, name: string, code: string): News | null {
  if (after.phase === 'over') return before.phase === 'over' ? null : over(name, after.winner && after.winner === you, code);
  const them = other(you);
  if (after.draw?.[them] === 'offered' && !before.draw?.[them]) return match(name, ASKED.draw[0], code);
  if (after.draw?.[you] === 'declined' && before.draw?.[you] === 'offered') return match(name, 'Declined your draw.', code);
  // The turn alone: a draw offer that still waited for an answer must not hide that it is now your move.
  const toPlay = (m: Match) => asked({ ...m, draw: undefined }, you);
  const now = toPlay(after);
  return now && !toPlay(before) ? match(name, ASKED[now][0], code) : null;
}

/** For a match that has waited for `days`; null if it does not wait for `you`. */
export function reminder(now: Match, you: Color, name: string, code: string, days: number): News | null {
  const what = asked(now, you);
  if (!what) return null;
  // Between games the opponent has not done anything either, so it is not them who waits.
  const [is, has] = what === 'ready' ? ['The next game is', 'The next game has'] : ['Is', 'Has'];
  return match(name, `${days > 1 ? `${has} been waiting ${days} days for` : `${is} still waiting for`} ${ASKED[what][1]}.`, code);
}

/** What is new for you in `next`, compared with what this device showed before. */
export function homeNews(old: Home, next: Home): News[] {
  const news: News[] = [];
  const before = new Map(old.matches.map((m) => [m.code, m]));
  const nameOf = (m: MatchSummary) => m.opponent?.name ?? 'Someone';
  for (const m of next.matches) {
    const was = before.get(m.code);
    if (m.incoming && !was) news.push(challenge(nameOf(m), m.code));
    else if (m.status === 'finished' && was?.status === 'active') news.push(over(nameOf(m), m.won, m.code));
    else if (m.status === 'active' && was?.status === 'open' && !was.incoming) news.push(joined(nameOf(m), m.code));
    else if (m.yourMove && was?.status === 'active' && !was.yourMove) news.push(yourTurn(nameOf(m), m.code));
  }
  const asked = new Set(old.requests.map((p) => p.id));
  return [...news, ...next.requests.filter((p) => !asked.has(p.id)).map((p) => friendRequest(p.name))];
}

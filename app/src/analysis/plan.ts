// What a move was for, and what the game is about at that moment: read off the board, for either player.
// Nobody can know what somebody thought; this names what the move does on the board that players do on purpose.
import { ROLLS } from './chances';
import { replies } from './replies';
import { count, flip, isRace, type Side } from './side';
import { backSteps, held, hitPips, homePoints, nextRolls, own, sum, wall } from './features';
import { pipText, pointName, type Outcome } from './reasons';
import type { Voice } from './voice';

const pips = (s: Side) => Array.from(s).reduce((t, n, p) => t + own(n) * p, 0);
const checkers = (n: number, a = 'a') => (n === 1 ? `${a} checker` : `${n} checkers`);

/** How much players want a point: the ones that block most, then a safe place in the opponent's home. */
const VALUE: Record<number, number> = { 5: 7, 4: 6, 7: 6, 20: 6, 21: 5, 6: 5, 18: 5, 3: 4, 8: 3, 22: 3, 2: 2, 9: 3, 10: 2, 11: 2 };

/** Of the own 36 rolls next turn: how many lead to a position like this. */
function rollsThat(s: Side, wanted: (next: Side) => boolean) {
  return ROLLS.reduce((n, { a, b, of36 }) => n + (replies(s, a, b).some(wanted) ? of36 : 0), 0);
}

/** What the move from `before` was for, next to the strongest `others`, as "hit a checker and ...", or null when nothing stands out. */
export function ideaOf(before: Side, played: Outcome, others: Outcome[], voice: Voice): string | null {
  const after = played.side;
  const { me, them } = voice;
  const found: [weight: number, text: string][] = [];
  const say = (weight: number, text: string) => { found.push([weight, text]); };

  const off = count(after).off - count(before).off;
  if (off) say(8, `bear off ${checkers(off)}`);
  const outside = sum(before, 7, 25, own) - sum(after, 7, 25, own);
  if (isRace(before)) {
    if (outside > 0) say(6, `bring ${checkers(outside)} home, so that bearing off can start`);
    else if (!off) say(4, sum(before, 7, 25, own) ? `bring the last checkers closer to home` : 'fill gaps at home, so that later rolls are not wasted');
  } else {
    const hit = before[0] - after[0];
    const next = nextRolls(played);
    if (hit) {
      const strong = homePoints(after);
      const stuck = strong >= 3 && next.stuck >= 9 ? ` while ${me.whose} home is strong: ${next.stuck} of 36 rolls cannot be played` : ` and send ${them.who} back ${pipText(hitPips(before, after))}`;
      say(10, `hit ${checkers(hit)}${stuck}`);
    }
    if (isRace(after)) say(8, `get past ${them.who}, so that nothing can be hit any more`);
    const made = held(after).filter((p) => before[p] < 2 && (VALUE[p] ?? 1) > 1).sort((p, q) => (VALUE[q] ?? 1) - (VALUE[p] ?? 1));
    if (made.length) {
      const [p] = made;
      say(VALUE[p] + 1, p >= 18 ? `hold ${pointName(p, voice)}` : p <= 7 ? `block ${them.whose} way with ${pointName(p, voice)}` : `make ${pointName(p, voice)}, a safe place to land`);
    }
    const slot = [5, 4, 7, 3].find((p) => after[p] === 1 && before[p] === 0);
    if (slot && !hit) {
      const cover = rollsThat(after, (s) => s[slot] >= 2);
      if (cover >= 12) say(5, `start ${pointName(slot, voice)} with one checker and cover it next turn, which ${cover} of 36 rolls do`);
    }
    const back = sum(before, 19, 25, own) - sum(after, 19, 25, own);
    if (back > 0) say(5, `bring ${checkers(back, 'a back')} out of ${them.whose} home`);
    else if (before[25] === 0 && backSteps(before) > backSteps(after)) say(2.5, 'move a back checker up, to get out more easily');
    const risk = Math.max(0, ...others.map((o) => nextRolls(o).hit));
    if (next.hit === 0 ? risk >= 3 : next.hit <= 15 && risk - next.hit >= 6) say(3 + (risk - next.hit) / 8, next.hit ? `play it safe: only ${next.hit} of ${them.whose} 36 rolls hit now` : 'play it safe, with nothing left to hit');
    if ([8, 9, 10, 11].some((p) => after[p] > own(before[p]))) say(1.5, 'bring a checker closer, to make a new point with it');
    if (before[25] > 0) say(1, 'come in from the bar');
  }
  const top = found.sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, text]) => text);
  return top.length ? top.join(', and to ') : null;
}

/** What matters for the player about to move, in one sentence. */
export function situation(s: Side, { me, them }: Voice): string {
  const theirs = flip(s);
  const [mine, other] = [pips(s), pips(theirs)];
  const lead = Math.abs(mine - other);
  const level = lead <= Math.max(mine, other) * 0.06;
  const is = me.does('are', 'is');
  const race = level ? 'The race is about level' : `${me.Who} ${is} ${pipText(lead)} ${mine < other ? 'ahead' : 'behind'}`;
  if (isRace(s)) return `${race}, and nobody can hit any more: only speed counts.`;
  const closed = homePoints(theirs);
  const outside = sum(s, 7, 25, own);
  if (!outside && s[25] === 0) return `${me.Who} can bear off, but ${them.who} can still hit: safety counts more than speed.`;
  if (s[25] > 0 && closed >= 3) return `${me.Who} ${is} on the bar against ${closed} closed points: coming in is what counts.`;
  if (s[0] < 0 && homePoints(s) >= 5) return `${them.Who} can hardly get in from the bar: time to bring everyone home.`;
  if (s[0] < 0 && homePoints(s) >= 3) return `${them.Who} ${them.does('are', 'is')} on the bar against ${homePoints(s)} closed points: a good time to attack.`;
  const [ours, against] = [wall(s), wall(theirs)].map((x) => (x.points >= 4 ? x : { points: 0, behind: 0 }));
  if (against.points > ours.points) return `${against.points} points in a row stand before ${checkers(against.behind)} of ${me.who === 'you' ? 'yours' : me.whose}: getting out in time is what counts.`;
  if (ours.points) return `${me.Who} ${me.does('hold', 'holds')} ${ours.points} points in a row before ${checkers(ours.behind)} of ${them.who === 'you' ? 'yours' : them.whose}: keeping that wall is what counts.`;
  if (level) return `${race}, so the better points decide.`;
  if (mine < other) return `${race}, so getting home safely is what counts.`;
  return `${race}, so hitting or blocking is what counts.`;
}

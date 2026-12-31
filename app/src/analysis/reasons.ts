// Why one way of playing a roll is better than another, in plain sentences: what differs on the board, counted exactly,
// and what the engine expects to come of it. Sides are seen by the player who moved, after the move.
import { percent, plural } from '../format';
import { ROLLS, winning, type Chances } from './chances';
import { count, isRace, type Side } from './side';
import { featuresOf, nextRolls, own, sum, wall, type Leads } from './features';
import type { Voice } from './voice';
import { WORTHS } from './worths';

export interface Outcome extends Leads { chances: Chances; value: number }

export const pipText = (n: number) => plural(n, 'pip');
const more = (n: number) => `${n === 1 ? 'one' : n} more checker${n === 1 ? '' : 's'}`;

/** The rolls that make most of the difference, when a few of them do. */
function decidingRolls(better: Outcome, other: Outcome, { me, them }: Voice): string | null {
  if (better.next.length !== 21 || other.next.length !== 21) return null;
  const all = better.next.map((f, i) => ({ roll: ROLLS[i], share: f.share, mine: 1 - winning(f.chances), yours: 1 - winning(other.next[i].chances) }))
    .map((x) => ({ ...x, gain: x.share * (x.mine - x.yours) })).sort((a, b) => b.gain - a.gain);
  const total = all.reduce((sum, x) => sum + Math.max(0, x.gain), 0);
  const top = all.slice(0, 3);
  const part = top.reduce((sum, x) => sum + x.gain, 0);
  const share = top.reduce((sum, x) => sum + x.share, 0);
  if (top.some((x) => x.gain <= 0) || part < 0.45 * total || part < 0.12 * share) return null;
  const mean = (of: 'mine' | 'yours') => percent(top.reduce((sum, x) => sum + x.share * x[of], 0) / share);
  const [a, b, c] = top.map(({ roll }) => `${roll.a}-${roll.b}`);
  return `It matters most when ${them.who} ${them.does('roll', 'rolls')} ${a}, ${b} or ${c}: ${me.who} then ${me.does('win', 'wins')} ${mean('mine')} of games instead of ${mean('yours')}.`;
}

/** A point with what it is for. In your own numbers no more needs to be said; the opponent's count the other way round. */
export function pointName(p: number, { me, them, point }: Voice): string {
  if (p >= 19) return `point ${point(p)}, a safe place in ${them.whose} home`;
  const name = `${me.whose} ${p === 7 ? 'bar' : p} point`;
  return p === 7 || me.who !== 'you' ? `${name} (${point(p)} on the board)` : name;
}

/** What one thing on the board does for a move: how much it is worth, and how to say that it has it, or that it gives it up. */
interface Point { worth: number; gain: string; loss: string }

function contactPoints(before: Side, better: Outcome, other: Outcome, voice: Voice): Point[] {
  const { me, them } = voice;
  const [a, b] = [featuresOf(before, better), featuresOf(before, other)];
  const worth = (...names: string[]) => names.reduce((total, name) => total + (WORTHS[name] ?? 0) * (a[name] - b[name]), 0);
  const [mine, theirs] = [nextRolls(better), nextRolls(other)];
  const gap = (name: string) => Math.abs(a[name] - b[name]);
  const out: Point[] = [
    {
      worth: worth('hit', 'hitPips'),
      gain: `hits${a.hit - b.hit > 1 || b.hit > 0 ? ' more' : ''}, which sends ${them.who} back ${pipText(own(a.hitPips - b.hitPips))}${b.hit > 0 ? '' : ` and makes ${them.who === 'you' ? 'you' : 'them'} enter first`}`,
      loss: a.hit > 0 ? 'hits less' : 'does not hit',
    },
    {
      worth: worth('risk', 'riskStrong'),
      gain: mine.hit === 0 ? `leaves nothing to hit. Otherwise ${theirs.hit} of ${them.whose} 36 rolls would hit` : `is safer: ${mine.hit} of ${them.whose} 36 rolls hit, instead of ${theirs.hit}`,
      loss: `is hit more often (${mine.hit} of 36 rolls instead of ${theirs.hit})`,
    },
    {
      worth: worth('stuck'),
      gain: `keeps ${them.who} stuck: ${mine.stuck} of 36 rolls cannot be played, instead of ${theirs.stuck}`,
      loss: `lets ${them.who} play more rolls`,
    },
    { worth: worth('back', 'backSteps'), gain: a.back < b.back ? `gets ${more(gap('back'))} out of ${them.whose} home` : `gets ${me.whose} back checkers moving before they are shut in`, loss: a.back > b.back ? `leaves ${more(gap('back'))} in ${them.whose} home` : `keeps ${me.whose} back checkers further behind` },
    { worth: worth('stack'), gain: 'uses spare checkers instead of piling them on one point', loss: 'piles checkers on one point' },
    { worth: worth('near', 'slot'), gain: 'brings checkers to where they can make a new point', loss: 'brings fewer checkers to where a new point is needed' },
  ];
  // Two checkers deep at home make a point there as well: what counts is both together.
  let deep = worth('deep');
  for (let p = 1; p <= 24; p++) {
    const name = `p${p}`;
    if (a[name] === b[name]) continue;
    const made = a[name] > b[name];
    let value = worth(name);
    if (p <= 2) { value += deep; deep = 0; }
    out.push({ worth: value, gain: `${before[p] >= 2 ? 'keeps' : 'makes'} ${pointName(p, voice)}${p <= 7 && made && before[p] < 2 ? `, which blocks ${them.whose} way` : ''}`, loss: `${before[p] >= 2 ? 'gives up' : 'does not make'} ${pointName(p, voice)}` });
  }
  if (deep) out.push({ worth: deep, gain: `keeps ${me.whose} checkers useful. Deep at home, on points ${voice.point(1)} and ${voice.point(2)}, they hardly block anything`, loss: `puts ${more(gap('deep'))} deep at home` });
  if (worth('wall')) {
    const longer = wall(better.side).points - wall(other.side).points;
    out.push({
      worth: worth('wall'),
      gain: longer > 0 ? `makes ${me.whose} row of points longer, which is hard to get past` : `keeps more of ${them.whose} checkers behind ${me.whose} row of points`,
      loss: longer < 0 ? `makes ${me.whose} row of points shorter` : `keeps fewer of ${them.whose} checkers behind ${me.whose} row of points`,
    });
  }
  const off = count(better.side).off - count(other.side).off;
  if (off > 0) out.push({ worth: 0.05 * off, gain: `bears off ${more(off)}`, loss: '' });
  if (off < 0) out.push({ worth: 0.05 * off, gain: '', loss: `bears off ${-off === 1 ? 'one checker' : `${-off} checkers`} less` });
  return out;
}

function racePoints([a, b]: Side[], { me }: Voice): Point[] {
  const out: Point[] = [];
  const off = count(a).off - count(b).off;
  if (off > 0) out.push({ worth: 3, gain: `bears off ${more(off)}`, loss: '' });
  const outside = [a, b].map((s) => sum(s, 7, 24, own));
  if (outside[0] < outside[1]) out.push({ worth: 2, gain: `brings ${more(outside[1] - outside[0])} home, and only then can ${me.who} bear off`, loss: '' });
  const filled = [a, b].map((s) => sum(s, 1, 6, (n) => (n > 0 ? 1 : 0)));
  if (filled[0] > filled[1]) out.push({ worth: 1, gain: `leaves fewer gaps in ${me.whose} home, so fewer rolls are wasted later`, loss: '' });
  return out;
}

/** Less than this, in points, is not worth a sentence. */
const LEAST = 0.015;

/** The reasons for `better` over `other`, the weightiest first, and what it costs in return. `before`: the board they were played from. */
export function reasons(before: Side, better: Outcome, other: Outcome, voice: Voice, gammons: boolean): string[] {
  const { me } = voice;
  const racing = isRace(better.side) && isRace(other.side);
  const mixed = isRace(better.side) !== isRace(other.side);
  const points = racing ? racePoints([better.side, other.side], voice) : mixed ? [] : contactPoints(before, better, other, voice);
  if (mixed) points.push({ worth: 1, gain: isRace(better.side) ? 'gets past, so that nothing can be hit any more' : 'keeps the chance to hit. The other way it is only a race', loss: '' });
  points.sort((x, y) => y.worth - x.worth);
  const [first] = points;
  // A second reason only if it matters next to the first.
  const top = points.filter((x, i) => x.gain && x.worth >= LEAST && (i === 0 || (i === 1 && x.worth > first.worth / 4))).map((x) => `It ${x.gain}.`);
  const seen = top.length > 0;
  const last = points.at(-1);
  if (seen && last && last.loss && last.worth < -LEAST && -last.worth > first.worth / 4) top.push(`In return it ${last.loss}, but that matters less here.`);

  if (gammons) {
    const share = (o: Outcome, from: number) => o.chances[from] + o.chances[from + 1];
    const wins = share(better, 1) - share(other, 1);
    const losses = share(other, 4) - share(better, 4);
    if (Math.max(wins, losses) >= 0.03) {
      top.push(wins > losses ? `It wins a gammon more often: ${percent(share(better, 1))} instead of ${percent(share(other, 1))}.`
        : `It loses a gammon less often: ${percent(share(better, 4))} instead of ${percent(share(other, 4))}.`);
    }
  }
  const [w, v] = [winning(better.chances), winning(other.chances)];
  if (Math.round(w * 100) > Math.round(v * 100)) top.push(`${me.Who} then ${me.does('win', 'wins')} ${percent(w)} of games instead of ${percent(v)}.`);
  const deciding = decidingRolls(better, other, voice);
  if (deciding) top.push(deciding);
  if (Math.min(w, v) > 0.985 || Math.max(w, v) < 0.015) top.push('By then the game was as good as decided.');
  // Better not to make up a reason.
  if (!seen) top.unshift('No single thing on the board stands out. It works out better over all the rolls that can follow.');
  return top;
}

// Judges backgammon positions with two small neural nets of our own, on the device itself. How they were made: tools/engine/.
import { bearOff } from './bearoff';
import { average, flipChances, ROLLS, theirs, worthOf, type Chances, type Worth } from './chances';
import { net, type Feed } from './net';
import { replies } from './replies';
import { count, flip, isOver, type Side } from './side';
import { contact, quick, race } from './weights';

// Unpacked on first use: most visits to the app never look at an analysis.
let loaded: Record<'contact' | 'quick' | 'race', ReturnType<typeof net>> | null = null;
const nets = () => (loaded ??= { contact: net(contact), quick: net(quick), race: net(race) });
/** The quick net picks this many plays of a roll, and only those are judged by the real one. Measured: it loses next to nothing. */
const PICKED = 4;

/** Four inputs say how many checkers of one player stand on a point. */
function feedPoint(feed: Feed, input: number, count: number, sign = 1) {
  if (count === 1) feed(input, sign);
  else if (count === 2) feed(input + 1, sign);
  else if (count > 2) {
    feed(input + 2, sign);
    if (count > 3) feed(input + 3, sign * (count - 3));
  }
}
function feedBoard(feed: Feed, s: Side, off: number, theirOff: number) {
  if (off) feed(0, off);
  if (theirOff) feed(1, theirOff);
  feedPoint(feed, 2, s[25]);
  for (let p = 1; p <= 24; p++) feedPoint(feed, 2 + 4 * p, s[p]);
  for (let p = 0; p <= 24; p++) feedPoint(feed, 102 + 4 * p, -s[p]);
}

/** The position that `evaluate` works from: only what differs is counted anew, which more than halves the time. */
let kept: { side: Side; off: number; theirOff: number; racing: boolean } | null = null;
/** Say this before judging many positions that differ little from `s`. It changes nothing about the results. */
function compareWith(s: Side) {
  const { off, theirOff, last, theirLast } = count(s);
  kept = { side: s, off, theirOff, racing: last <= theirLast };
  for (const use of kept.racing ? [nets().race] : [nets().contact, nets().quick]) use.keep((feed) => feedBoard(feed, s, off, theirOff));
}

/** The chances of the player about to roll, without looking ahead. `rough`: from the quick net where there is one. */
export function evaluate(s: Side, rough = false): Chances {
  const { off, theirOff, last, theirLast } = count(s);
  if (off === 15) return theirOff > 0 ? [1, 0, 0, 0, 0, 0] : theirLast <= 6 ? [0, 0, 1, 0, 0, 0] : [0, 1, 0, 0, 0, 0];
  if (theirOff === 15) return off > 0 ? [0, 0, 0, 1, 0, 0] : last >= 19 ? [0, 0, 0, 0, 0, 1] : [0, 0, 0, 0, 1, 0];
  const racing = last <= theirLast;
  const exact = racing && bearOff(s);
  if (exact) return exact;
  const use = nets()[racing ? 'race' : rough ? 'quick' : 'contact'];
  if (kept?.racing !== racing) return use.run((feed) => feedBoard(feed, s, off, theirOff));
  const was = kept;
  return use.run((feed) => {
    if (off !== was.off) feed(0, off - was.off);
    if (theirOff !== was.theirOff) feed(1, theirOff - was.theirOff);
    for (let p = 0; p <= 25; p++) {
      const a = was.side[p];
      const b = s[p];
      if (a === b) continue;
      if (a > 0) feedPoint(feed, p === 25 ? 2 : 2 + 4 * p, a, -1); else if (a < 0) feedPoint(feed, 102 + 4 * p, -a, -1);
      if (b > 0) feedPoint(feed, p === 25 ? 2 : 2 + 4 * p, b); else if (b < 0) feedPoint(feed, 102 + 4 * p, -b);
    }
  }, 'kept');
}

export interface Future { share: number; chances: Chances; /** The board it leads to, before the other player rolls. */ side: Side; /** What they can then roll, as they see it, if it was looked at. */ next?: Future[] }
/** What each roll leads to for the player about to roll, when it is played in the way worth most. `share` of all rolls. */
export function futures(s: Side, worth: Worth): Future[] {
  if (isOver(s)) return [{ share: 1, chances: evaluate(s), side: s }];
  compareWith(flip(s));
  const against = theirs(worth);
  return ROLLS.map(({ a, b, of36 }) => {
    let next = replies(s, a, b);
    if (next.length > PICKED) {
      next = next.map((x) => ({ x, value: worthOf(evaluate(flip(x), true), against) })).sort((x, y) => x.value - y.value).slice(0, PICKED).map(({ x }) => x);
    }
    let best: Chances = [];
    let side = s;
    let most = -Infinity;
    for (const x of next.length ? next : [s]) {
      const chances = flipChances(evaluate(flip(x)));
      const value = worthOf(chances, worth);
      if (value > most) { most = value; best = chances; side = x; }
    }
    return { share: of36 / 36, chances: best, side };
  });
}
/**
 * Like `futures`, but looks `rolls` rolls ahead instead of one. Every further roll takes about 20 times as long, so it
 * gives way in between.
 */
export async function futuresFar(s: Side, worth: Worth, rolls: number, breathe: () => Promise<void>): Promise<Future[]> {
  await breathe();
  const near = futures(s, worth);
  if (rolls === 1 || isOver(s)) return near;
  const out: Future[] = [];
  for (const f of near) {
    const next = isOver(f.side) ? undefined : await futuresFar(flip(f.side), theirs(worth), rolls - 1, breathe);
    out.push({ ...f, next, chances: next ? flipChances(average(next)) : f.chances });
  }
  return out;
}

// Provably fair dice without trusting the server: each phone holds a secret chain of numbers, and a die needs the next
// one from both. match.ts throws the dice; here is what a phone checks before it shows a number. Pure.
import type { MatchSettings } from './contract';
import { act, actor, createMatch, expire, isDraw, leavesTurn, startGame, type Action, type Match } from './match';
import type { Color, Move, Rng } from './rules';
import { sha256Hex } from './sha256';

export const CHAIN = 4096;
const noRng: Rng = () => { throw new Error('Fair dice take no random numbers'); };

const hashed = (value: string, times: number) => { for (let i = 0; i < times; i++) value = sha256Hex(value); return value; };
/** Roll `index` uses the list from its far end, so that a shown number says nothing about later ones. */
export const linkAt = (seed: string, index: number) => {
  if (index >= CHAIN) throw new Error('This match has used up its numbers.');
  return hashed(seed, CHAIN - 1 - index);
};
/** The seal of a list: published before the first roll, and fixes every number in it. */
export const anchorOf = (seed: string) => hashed(seed, CHAIN);
/** A player's own secret: long enough, and varied enough, that trying likely values gets nowhere. */
export const OWN_MIN = 20;
const OWN_KINDS = 8;
/** What people type first, and what follows by itself on a keyboard or in the alphabet. */
const COMMON = /pass?word|passwort|backgammon|geheimnis|geheim|secret|letmein|iloveyou|ichliebedich|welcome|willkommen|admin/g;
const ROWS = ['abcdefghijklmnopqrstuvwxyz', '01234567890', 'qwertyuiop', 'qwertzuiop', 'asdfghjkl', 'zxcvbnm', 'yxcvbnm'];
const RUNS = [...ROWS, ...ROWS.map((r) => [...r].reverse().join(''))];
/** How many characters are left once those are out that follow from the ones before: 1234, aaaa, qwertz, or the same bit again. */
function unforeseen(text: string): number {
  const t = text.toLowerCase().replace(COMMON, '*');
  return [...t].length && Array.from({ length: t.length }, (_, i) => t.slice(Math.max(0, i - 2), i + 1))
    .filter((three, i) => three.length < 3 || !(/^(.)\1\1$/su.test(three) || RUNS.some((r) => r.includes(three)) || t.indexOf(three) < i - 2)).length;
}
const OWN_UNFORESEEN = 18;
/** The text as it is hashed. Keyboards differ in how they spell an accented letter; this is the one spelling. */
const typedText = (text: string) => text.trim().normalize('NFC');
export const ownLength = (text: string) => typedText(text).length;
/** Why a typed text cannot be a secret yet; null if it can. */
export function ownProblem(text: string): string | null {
  const typed = typedText(text);
  if (typed.length < OWN_MIN) return `Your own secret needs ${OWN_MIN - typed.length} more characters.`;
  if (new Set(typed).size < OWN_KINDS) return 'Your own secret needs more different characters.';
  if (unforeseen(typed) < OWN_UNFORESEEN) return 'Your own secret is too easy to guess. Add something random to it.';
  return null;
}
/** `2026-12-28 18:20:41`, on the phone's clock: what makes the same text a new list in every match. */
export const stamp = (d: Date) => {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};
/**
 * The secret a typed text makes. The phone adds nothing but the time, which the player sees, so anyone can work it out
 * with their own SHA-256 and compare the seal. The text goes in as UTF-8, as every such tool reads it.
 */
export function typedSeed(text: string, made: string): string {
  const problem = ownProblem(text);
  if (problem) throw new Error(problem);
  return sha256Hex(encodeURIComponent(`${typedText(text)} ${made}`).replace(/%(..)/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))));
}
/** What both players compare once, outside the app. Two lines of four groups, so a narrow screen strands none. */
export const checkCode = (white: string, black: string) =>
  sha256Hex(`${white}${black}`).slice(0, 32).replace(/(.{4})(?=.)/g, '$1 ').replace(/^(.{19}) /, '$1\n');

/** Everything that happened in a fair match, in order. `by` null: the clock. */
export interface MatchEvent { by: Color | null; action: Action | { type: 'expire' }; at: number }

export interface Roll { index: number; game: number; links: Record<Color, string>; dice: [number, number] }

/** The match as the events make it. The server, both phones and the check after the match all use this. */
export function replay(settings: MatchSettings, anchors: Record<Color, string>, events: MatchEvent[], onRoll?: (roll: Roll) => void, onEvent?: (before: Match, after: Match) => void): Match {
  let m = createMatch(settings, anchors);
  if (!settings.clock) m = startGame(m, 0, noRng);
  for (const { by, action, at } of events) {
    // The server wrote this. Whatever verify() would not recognise as a player's own action must not count as one here.
    if (by !== null && by !== 'w' && by !== 'b') throw new Error('Nobody of that name plays here.');
    const next = by === null ? expire(m, at, noRng) : act(m, by, tidy(action), at, noRng);
    // The server records the clock only when it decides something. An empty entry would hide what follows it from verify().
    if (by === null && next === m) throw new Error('The clock changed nothing.');
    if (onRoll && next.fair!.index > m.fair!.index) {
      // A roll that could not be played is already in the record; the others are waiting to be played.
      const passed = next.log.filter((e) => e.type === 'turn').at(-1);
      const dice = next.phase === 'move' ? next.dice! : passed!.dice;
      onRoll({ index: m.fair!.index, game: next.game, links: next.fair!.last, dice });
    }
    onEvent?.(m, next);
    m = next;
  }
  return m;
}

/**
 * Only what an action consists of, in one order: the server stores this, and a phone recognises its own by it. Anything
 * else must go, or a player could fill the record until the match cannot be saved. Phones compare with what older
 * versions noted, so the order has to stay.
 */
export function tidy(action: MatchEvent['action']): Action {
  const { type, link, moves, scope, waive, on } = action as { type: Action['type']; link?: string; moves?: Partial<Move>[]; scope?: string; waive?: boolean; on?: boolean };
  return JSON.parse(JSON.stringify({
    type,
    ...(type === 'move' && { moves: Array.isArray(moves) ? moves.map((m) => ({ from: m?.from, to: m?.to, die: m?.die })) : [], waive: waive === true || undefined }),
    ...(type === 'resign' && { scope }),
    ...(type === 'takeOff' && { on: on === true }),
    link,
  })) as Action;
}

/** An action as a phone notes it, and recognises it again. */
const spell = (action: MatchEvent['action']) => JSON.stringify(tidy(action));

/** What a phone remembers about a match, so that the server cannot tell it two different stories. */
export interface Pin {
  match: string; // settings and both seals, as first seen
  /** How many events were seen, and their fingerprint. */
  seen: number;
  digest: string;
  /** Every action this phone sent. */
  sent: string[];
  /**
   * How many events there were when it sent each of them. Beside `sent` and not in it, because older versions read that
   * too; what they sent has no place noted, nor has what needs none.
   */
  places?: { own: string; at: number }[];
  /** A request is out that got no answer: what the server did with it has to be asked before the next number. */
  unsure?: boolean;
  /**
   * The first action this phone sent with its place, and when, on this phone's own clock. The server cannot have it any
   * earlier, so no more time can have passed since in the events than has passed here.
   */
  first?: { at: number; time: number };
  /** The events were ahead of that at some moment: a loss on time cannot be taken for real. */
  ahead?: boolean;
  /** The last number shown: where it has to turn up in the events, and for which roll it was. */
  shown: { at: number; link: string; index: number; gaveUp?: string } | null;
}
export class Tampered extends Error {}
/** What a player reads, whatever it was that did not add up. */
export const STOP = 'This match can’t be checked any more. Please don’t continue it.';
/** The same after the end, where the likeliest innocent reason is a second device. */
export const ENDING = 'This phone can’t confirm how this match ended. Was it ended on another device?';
/** For a loss on time that came too soon. A clock that was set back looks the same. */
export const TOO_SOON = 'By this phone’s clock your time wasn’t up yet. Was the phone’s clock changed?';
const bad = () => new Tampered(STOP);

export interface Claim { settings: MatchSettings; anchors: Record<Color, string>; events: MatchEvent[] }
const identity = ({ settings, anchors }: Claim) => JSON.stringify([settings.length, settings.clock, anchors.w, anchors.b]);
const fingerprint = (events: MatchEvent[]) => sha256Hex(JSON.stringify(events));

export const firstPin = (claim: Claim): Pin => ({ match: identity(claim), seen: 0, digest: fingerprint([]), sent: [], shown: null });

/** Whether the end the server shows is the one that the record leads to. */
export function sameEnd(worked: Match, told: Match): boolean {
  const end = (m: Match) => JSON.stringify([m.phase, m.winner, m.score.w, m.score.b]);
  return end(worked) === end(told);
}

/** Two parts of the server need not have quite the same time. More than this between two events is a made-up one. */
const BACK_MS = 10_000;

/** Checks what the server says against what this phone saw and did; returns the match the phone works out itself. */
export function verify(pin: Pin, claim: Claim, me: Color): { match: Match; pin: Pin } {
  const { events } = claim;
  if (identity(claim) !== pin.match || claim.anchors.w === claim.anchors.b) throw bad();
  let digest: string;
  try {
    if (events.length < pin.seen || fingerprint(events.slice(0, pin.seen)) !== pin.digest) throw bad();
    digest = fingerprint(events);
  } catch { throw bad(); }
  // The clock is worked out from these times.
  if (events.some(({ at }, i) => !Number.isFinite(at) || (i > 0 && at < events[i - 1].at - BACK_MS))) throw bad();
  // Where the turn stayed as it was.
  const quiet: boolean[] = [];
  let match: Match;
  try {
    match = replay(claim.settings, claim.anchors, events, undefined, (before, after) => { quiet.push(leavesTurn(events[quiet.length].action, before, after)); });
  } catch { throw bad(); }
  const mine = [...pin.sent];
  const places = [...pin.places ?? []];
  // An action counts where it was sent: one whose answer got lost must not turn up when it suits the server. An honest
  // one refuses what comes too late, by the same rule (good_since in the Worker).
  let from = 0;
  events.forEach((e, at) => {
    if (e.by === me) {
      const own = spell(e.action);
      const i = mine.indexOf(own);
      if (i < 0) throw bad();
      const place = places.findIndex((p) => p.own === own && p.at >= from && p.at <= at);
      if (place >= 0) places.splice(place, 1);
      else if (mine.filter((s) => s === own).length <= places.filter((p) => p.own === own).length) throw bad();
      mine.splice(i, 1);
    }
    if (!quiet[at]) from = at + 1;
  });
  const { shown } = pin;
  // What followed the number this phone showed has to be that very number. Both players' "ready" may cross on the way,
  // and so may switching "taking off", which either may do at any time and which changes no roll. A draw may be offered or declined, but not accepted: they may
  // have seen the roll before they took up an older offer of mine.
  const mayCross = ({ type, link }: Action) => type === 'ready' || (type === 'takeOff' && !link) || (isDraw(type) && type !== 'acceptDraw');
  const isShown = (e: MatchEvent) => e.by === me && (e.action as Action).link === shown!.link;
  const next = shown && events.slice(shown.at).find((e) => isShown(e) || !mayCross(e.action as Action));
  if (next && !isShown(next) && next.action.type !== 'expire'
    // The other giving up one game instead would let whoever has seen the roll buy their way out of it. An honest phone
    // never does: canResignGame() allows it only on one's own turn, and this number was sent on mine. My own drop or
    // game resignation is fine if this phone prepared it after the number: the roll needs the other's number as well,
    // so a number that got lost told me nothing. One prepared earlier is not: the server could have held it back.
    && !(next.action.type === 'resign' && next.action.scope === 'match')
    && !(next.by === me && spell(next.action) === shown!.gaveUp)) throw bad();
  return { match, pin: { ...pin, seen: events.length, digest } };
}

/** Notes when this phone sent its first action, `at` events into the match. */
export const noteTime = (pin: Pin, at: number, phoneNow: number): Pin => (pin.first ? pin : { ...pin, first: { at, time: phoneNow } });
/** Compares the times of the events with the time that has passed on this phone, which need not know the right time for that. */
export function paced(pin: Pin, { events }: Claim, me: Color, phoneNow: number): Pin {
  const own = pin.first && events.slice(pin.first.at).find((e) => e.by === me);
  if (!own || pin.ahead) return pin;
  return events.at(-1)!.at - own.at > phoneNow - pin.first!.time + BACK_MS ? { ...pin, ahead: true } : pin;
}
/** Whether `me` lost on time in a match whose times were ahead. */
export const lostTooSoon = (pin: Pin, { events }: Claim, me: Color, winner: Color | null) =>
  !!pin.ahead && winner !== null && winner !== me && events.at(-1)?.action.type === 'expire';

/** Notes what this phone is about to send, when there are `at` events. A number fits one roll only, and "ready" means the same whenever it comes. */
export function noteSent(pin: Pin, action: Action, at: number): Pin {
  const own = spell(action);
  const placed = !action.link && action.type !== 'ready';
  return { ...pin, sent: [...pin.sent, own], ...(placed && { places: [...pin.places ?? [], { own, at }] }) };
}
/** Forgets the latest of these again, which the server has refused. */
export function noteRefused(pin: Pin, action: Action): Pin {
  const own = spell(action);
  const last = pin.sent.lastIndexOf(own);
  const place = pin.places?.map((p) => p.own).lastIndexOf(own);
  return { ...pin, sent: pin.sent.filter((_, i) => i !== last), ...(pin.places && { places: pin.places.filter((_, i) => i !== place) }) };
}

/**
 * What this phone sends for `action` on a verified match: with its next number, if the action makes it due. The pin has
 * to be stored before the request leaves.
 */
export function prepare(pin: Pin, match: Match, me: Color, seed: string, action: Action, now: number): { action: Action; pin: Pin } {
  // Having shown a number for a roll, this phone takes that roll: no double after having had the chance to see it.
  if (action.type === 'double' && pin.shown?.index === match.fair!.index) throw new Error('You already rolled.');
  const next = act(match, me, action, now, noRng);
  let { shown } = pin;
  let full = action;
  if (next.phase === 'dice' && actor(next) === me) {
    const link = linkAt(seed, next.fair!.index);
    full = { ...action, link };
    shown = { at: pin.seen, link, index: next.fair!.index };
  }
  const own = spell(full);
  if (shown && (action.type === 'drop' || action.type === 'resign')) shown = { ...shown, gaveUp: own };
  return { action: full, pin: noteSent({ ...pin, shown }, full, pin.seen) };
}

/**
 * Whether this phone itself ended the match this way: by giving up or by a draw, if that is still the last thing it sent.
 * For the end of a match that no longer checks out, which a player may well have ended for that very reason.
 */
export function agreed({ sent, shown }: Pin, { events }: Claim, me: Color, winner: Color | null): boolean {
  if (winner !== null) return winner !== me && sent.at(-1) === spell({ type: 'resign', scope: 'match' });
  if (sent.at(-1) === spell({ type: 'acceptDraw' })) return true;
  // An offer from before the last number is none for the roll that the number was for.
  const offered = events.map((e) => e.by === me && e.action.type === 'offerDraw').lastIndexOf(true);
  return sent.at(-1) === spell({ type: 'offerDraw' }) && !(shown && offered < shown.at);
}

/** How a die is made. Published as public/fair-dice.txt; a test keeps the two the same. */
export const METHOD = `- SHA-256 of an ASCII string, written as lowercase hex.
- Before the first roll each phone picks a random 32-byte secret and hashes it 4096 times in a row (each time over the hex text of the last result). The final result is the phone's seal. The secret never leaves the phone.
- A player may type the secret instead. It is then sha256 of: the typed text (UTF-8 in Unicode NFC form, no spaces at either end), one space, and the date and time the phone shows for it, like 2026-12-28 18:20:41.
- The check code is the first 32 characters of sha256(seal_w followed by seal_b). The players compare it outside the app.
- Roll number i (counted from 0 over the whole match) uses one number from each list: number i of a list hashes to number i-1, and number 0 hashes to the seal.
- Each die has a label "game.roll.attempt.die". game counts from 1, roll is the position of the roll within its game from 0 (the opening roll), die is 0 or 1. attempt is 0, except that the opening roll is thrown again with attempt 1, 2, ... while both dice are equal.
- A die: h = sha256("seal_w:seal_b:i:label:number_w:number_b"). Read h as bytes from the start and take the first byte below 252. The die is (byte modulo 6) + 1.`;

/** Everything someone outside the app needs to check a match: the method, the seals and every roll, for an AI agent. */
export function checkPrompt(code: string, claim: Claim): string {
  const rolls: string[] = [];
  let roll = 0;
  let game = 0;
  replay(claim.settings, claim.anchors, claim.events, (r) => {
    roll = r.game === game ? roll + 1 : 0;
    game = r.game;
    rolls.push(`${r.index} ${r.game}.${roll} ${r.links.w} ${r.links.b} ${r.dice.join('-')}`);
  });
  return `Check the dice of a backgammon match. Do not trust the app that gave you this text: write and run your own code.

METHOD
${METHOD}

MATCH ${code}
seal_w = ${claim.anchors.w}
seal_b = ${claim.anchors.b}

ROLLS: i, game.roll, number_w, number_b, dice as "die0-die1"
${rolls.join('\n') || 'none yet'}

TASK
1. Check that every number hashes to the one before it in its column, and the first one to the seal.
2. Work out every roll and compare. Report each difference.
3. Ask me for the check code I noted before the match and compare it with yours.
4. Ask me whether these rolls are the ones I saw while playing.
5. Tell me what this cannot show: it relies on the app on both phones being the published one. A changed app could give away a player's secret, or show something false.`;
}

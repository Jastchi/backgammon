// What this phone remembers about fair dice: its secret lists, and what it has seen and shown in each match.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MatchView } from '../contract';
import type { Claim, Pin } from '../fair';
import type { Color } from '../rules';
import { getState } from '../store';

const read = async <V>(key: string) => JSON.parse((await AsyncStorage.getItem(key)) ?? 'null') as V | null;
const write = (key: string, value: unknown) => AsyncStorage.setItem(key, JSON.stringify(value));

export const isFairMatch = (view: MatchView) => !!view.settings.fair && !!view.fair?.joiner;
export const colorOf = (view: MatchView): Color => (view.white.id === getState().home?.me.id ? 'w' : 'b');
export const claimOf = (view: MatchView): Claim => ({ settings: view.settings, anchors: { w: view.fair!.creator, b: view.fair!.joiner! }, events: view.fair!.events });
/** The secret list of this player in this match; null on a phone that does not have it. */
export const sealOf = (view: MatchView) => (isFairMatch(view) ? claimOf(view).anchors[colorOf(view)] : null);

const seedKey = (seal: string) => `backgammon.list.${seal}`;
export const seedOf = (seal: string | null) => (seal ? read<string>(seedKey(seal)) : Promise.resolve(null));
export const seedFor = (view: MatchView) => seedOf(sealOf(view));
export const saveSeed = (seal: string, seed: string) => write(seedKey(seal), seed);
export const dropSeed = (seal: string) => AsyncStorage.removeItem(seedKey(seal));

/**
 * By this player's own seal: an account id is only what the server says it is, and under another one this phone would
 * find nothing and start afresh.
 */
const pinKey = (view: MatchView) => `backgammon.seen.${sealOf(view)}.${view.code}`;
/**
 * Where older versions keep it. One of them may still be open in another tab, so both places are written, and what such
 * a tab has added since counts. ponytail: can go once no tab from before 2027 is open and those matches are over.
 */
const oldPinKey = (view: MatchView) => `backgammon.seen.${getState().home?.me.id}.${view.code}`;
/** Whether `a` goes on from `b`. The server names the account, so an outdated copy under some id must not bring back what was before. */
const isLater = (a: Pin, b: Pin) => a.seen >= b.seen && a.sent.length >= b.sent.length && (a.seen > b.seen || a.sent.length > b.sent.length)
  && b.sent.every((action, i) => a.sent[i] === action) && (!b.shown || (!!a.shown && a.shown.index >= b.shown.index));
export async function readPin(view: MatchView) {
  const [pin, old] = await Promise.all([read<Pin>(pinKey(view)), read<Pin>(oldPinKey(view))]);
  if (!pin || !old) return pin ?? old;
  return old.match === pin.match && isLater(old, pin) ? old : pin;
}
export async function writePin(view: MatchView, pin: Pin) {
  await write(pinKey(view), pin);
  await write(oldPinKey(view), pin);
}

/** One short note under a name. */
const note = (key: (name: string) => string) => ({
  read: (name: string) => AsyncStorage.getItem(key(name)),
  write: (name: string, value: string) => AsyncStorage.setItem(key(name), value),
  drop: (name: string) => AsyncStorage.removeItem(key(name)),
});
/** By match: the seal this phone plays it with, as first seen. */
export const mine = note((code) => `backgammon.mine.${code}`);
/** By seal: the account that played with it, because both players of a match can have signed in on one device. */
const player = note((seal) => `backgammon.player.${seal}`);
export async function playsWith(code: string, seal: string) {
  await mine.write(code, seal);
  const { home } = getState();
  if (home) await player.write(seal, home.me.id);
}
/** Whether this account has played this match here with a seal that is not its own any more: another one, or now the other side's. */
export async function hasOtherSeal(view: MatchView) {
  const own = await mine.read(view.code);
  if (!own || own === sealOf(view)) return false;
  return !Object.values(claimOf(view).anchors).includes(own) || (await player.read(own)) === getState().home?.me.id;
}
/** Every match this phone has had a secret for. */
export const minePlayed = async () => (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('backgammon.mine.')).map((k) => k.slice('backgammon.mine.'.length));
/** By match: the other side's seal, from before ours went out. */
export const theirs = note((code) => `backgammon.theirs.${code}`);
/** By seal: the match its list was first used in. */
export const used = note((seal) => `backgammon.used.${seal}`);
/** Whether this phone has taken part in this match, whatever the server says about it. */
export async function hasPlayed(code: string) {
  const seal = await mine.read(code);
  return !!seal && (await used.read(seal)) === code;
}
/** By seal: the time added to a typed secret, for a list made from one. */
export const made = note((seal) => `backgammon.made.${seal}`);
/** When the list behind one of these seals was made from a typed secret; null if this phone chose it, or has neither. */
export async function madeFor(seals: string[]) {
  for (const seal of seals) {
    const at = await made.read(seal);
    if (at) return { seal, made: at };
  }
  return null;
}
/** By match: that it was over and checked out, so the secret has been deleted. The check itself needs only the pin. */
export const done = note((code) => `backgammon.done.${code}`);

/** The match no longer needs this phone's secret. */
export async function finishWith(code: string, seal: string) {
  await done.write(code, '1');
  await dropSeed(seal);
}
const isRunning = ({ status }: { status: string }) => status === 'active' || status === 'open';
/** The secrets on this device for this player's own matches that go on. `fair`: the match needs it, or it was only made in case. */
export async function runningSecrets(): Promise<{ code: string; seal: string; fair: boolean }[]> {
  const found = await Promise.all((getState().home?.matches ?? []).filter(isRunning).map(async ({ code, settings }) => {
    const seal = await mine.read(code);
    return seal && await seedOf(seal) ? [{ code, seal, fair: !!settings.fair }] : [];
  }));
  return found.flat();
}
/** These matches cannot be played on afterwards, here or anywhere else. */
export const dropSecrets = async (secrets: { seal: string }[]) => {
  await Promise.all(secrets.flatMap(({ seal }) => [dropSeed(seal), made.drop(seal)]));
};

/** By match: that this phone asked for fair dice, so that the server cannot quietly turn them off. */
export const wanted = note((code) => `backgammon.fair.${code}`);

// Two tabs must not each decide, from the same memory, what to show. One queue per `name`, a match as a rule, so that
// a request that hangs in one does not stop the others.
const queues = new Map<string, Promise<unknown>>();
export function locked<V>(name: string, work: () => Promise<V>): Promise<V> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (locks) return locks.request(`backgammon.dice.${name}`, work) as Promise<V>;
  const next = (queues.get(name) ?? Promise.resolve()).then(work, work);
  queues.set(name, next.catch(() => {}));
  return next;
}

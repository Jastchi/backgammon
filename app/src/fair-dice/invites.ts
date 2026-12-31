// Entering a fair match: making a secret list, and asking for or accepting a match with its seal.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getRandomBytes } from 'expo-crypto';
import { api } from '../api';
import type { MatchView } from '../contract';
import { anchorOf, ownProblem, stamp, typedSeed } from '../fair';
import { OWN_KEY } from '../store';
import { dropSeed, made, playsWith, saveSeed, theirs, wanted } from './memory';

/** What the player typed as their own secret. Kept, so that every way into a match uses it; the time added to it makes each list a new one. */
export const ownText = { read: async () => (await AsyncStorage.getItem(OWN_KEY)) ?? '', write: (text: string) => AsyncStorage.setItem(OWN_KEY, text) };
/** 32 random bytes as hex: the secret this phone picks. */
export const newSecret = () => Array.from(getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Makes a secret list and returns its seal. Stored first: a seal without its list would be worthless. `fair`: the dice
 * are wanted now, so a typed secret that is too short is an error and not quietly left out.
 */
async function newSeal(fair: boolean | undefined): Promise<string> {
  const own = await ownText.read();
  const typed = own.trim() !== '' && (fair || !ownProblem(own));
  const at = stamp(new Date());
  const seed = typed ? typedSeed(own, at) : newSecret();
  const seal = anchorOf(seed);
  if (typed) await made.write(seal, at);
  await saveSeed(seal, seed);
  return seal;
}

/** Which match a new secret is for. One that did not get into it, because an earlier one is in there, is of no use. */
async function entered(view: MatchView, seal: string) {
  if (view.fair?.creator === seal || view.fair?.joiner === seal) await playsWith(view.code, seal);
  else await dropSeed(seal);
  return view;
}
const markFair = async (code: string, fair: boolean | undefined) => { if (fair) await wanted.write(code, '1'); };

export async function create(settings: MatchView['settings'], friendId?: string) {
  const seal = await newSeal(settings.fair);
  const view = await entered(await api.createMatch(settings, friendId, seal), seal);
  await markFair(view.code, settings.fair);
  return view;
}
/**
 * The other side's seal is kept before ours goes out, so that it cannot be swapped afterwards. `shown` is the one the
 * invite showed; without it, ask now.
 */
async function meet(code: string, shown: string | null) {
  const invite = shown ? null : await api.invite(code);
  const seal = shown ?? invite!.seal;
  if (seal) await theirs.write(code, seal);
  await markFair(code, invite?.settings.fair);
  return !!invite?.settings.fair;
}
export async function join(code: string, fair: boolean | undefined, shown: string | null) {
  const asked = await meet(code, shown);
  const seal = await newSeal(fair);
  // Off means the invite does not ask for them either, so a mark from an earlier try that failed goes.
  if (fair || asked) await markFair(code, true);
  else await wanted.drop(code);
  return entered(await api.join(code, { seal, fair }), seal);
}
export async function rematch(finished: MatchView) {
  // Asking for a rematch that the other already asked for accepts it, so their seal is kept first here too.
  if (finished.rematch) await meet(finished.rematch, null);
  // There is no field for it where a rematch is asked for.
  const typed = finished.settings.fair ? await ownText.read() : '';
  const problem = typed.trim() ? ownProblem(typed) : null;
  if (problem) throw new Error(`${problem} You find it under New match.`);
  const seal = await newSeal(finished.settings.fair);
  const view = await entered(await api.rematch(finished.code, { seal }), seal);
  await markFair(view.code, finished.settings.fair);
  return view;
}

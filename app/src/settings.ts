// The match settings used last on this device; the next match starts from them.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MatchSettings } from './contract';

const KEY = 'backgammon.settings';
export const DEFAULT_CLOCK = { perMove: 60, bank: 600 };
export interface NewMatch extends MatchSettings {
  /** Kept while the time limit is off, so that switching it back on brings the same values. */
  lastClock: { perMove: number; bank: number };
}
let current: NewMatch = { length: 5, clock: null, lastClock: DEFAULT_CLOCK };
export const lastSettings = () => current;

export async function restoreSettings() {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null') as NewMatch | null;
    if (saved?.length && saved.lastClock) current = saved;
  } catch { /* unreadable: the defaults are fine */ }
}
export function rememberSettings(next: NewMatch) {
  current = next;
  void AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
}

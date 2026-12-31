// Web only: whether and how this browser can put the app on the home screen.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { signal } from './signal';

type Prompt = Event & { prompt: () => Promise<unknown> };
/** `ios`: by hand, and the new app starts signed out. `prompt`: the browser asks by itself. `menu`: by hand, stays signed in. */
export type Install = 'ios' | 'prompt' | 'menu' | null;

let offered: Prompt | null = null;
const { emit, subscribe } = signal();
const offer = (next: Prompt | null) => { offered = next; emit(); };

const web = Platform.OS === 'web' && typeof window !== 'undefined';
// The browser offers this once, soon after loading, so listen before any screen does.
if (web) {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer(e as Prompt); });
  window.addEventListener('appinstalled', () => offer(null));
}

const agent = web ? navigator.userAgent : '';
// iPads call themselves Macs, but no Mac has a touch screen.
const ios = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

const way = (): Install => {
  if (!web || installed()) return null;
  if (ios) return 'ios';
  if (offered) return 'prompt';
  return /Android/.test(agent) ? 'menu' : null;
};
export const useInstall = () => useSyncExternalStore(subscribe, way, () => null);

/** A prompt can be shown only once; the browser offers a new one if it was declined. */
export async function promptInstall() {
  const prompt = offered;
  offer(null);
  await prompt?.prompt();
}
/** On an iPhone the home-screen app does not share the browser's storage. */
export const startsSignedOut = () => ios && installed();

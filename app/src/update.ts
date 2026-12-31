// Web only: a home-screen app is often resumed instead of loaded, and would keep running an old version for days.
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

/** The bundle's file name holds a hash of its content, so another name means another version. */
export const bundleIn = (html: string) => html.match(/\/_expo\/static\/js\/web\/[\w.-]+\.js/)?.[0] ?? null;

let holds = 0;
/** While `on`, no reload: there is something on the screen that it would throw away. */
export function useHold(on: boolean) {
  useEffect(() => {
    if (!on) return;
    holds++;
    return () => { holds--; };
  }, [on]);
}
const typing = () => document.activeElement instanceof HTMLInputElement && document.activeElement.value !== '';

const TRIED = 'backgammon.update';
async function check() {
  const running = bundleIn(document.documentElement.innerHTML);
  const res = await fetch('/', { cache: 'no-cache' });
  const newest = res.ok ? bundleIn(await res.text()) : null;
  if (!running || !newest || newest === running || holds || typing()) return;
  // Once per version: if a reload brings the old one again, do not go round in circles.
  if (sessionStorage.getItem(TRIED) === newest) return;
  sessionStorage.setItem(TRIED, newest);
  location.reload();
}

/** Looks for a new version each time the app comes back to the front. */
export function keepUpToDate() {
  if (Platform.OS !== 'web') return;
  // Without a connection there is nothing to do; the next return tries again.
  AppState.addEventListener('change', (s) => { if (s === 'active') check().catch(() => {}); });
}

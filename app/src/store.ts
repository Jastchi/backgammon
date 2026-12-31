// Session, home data and live matches. The Worker is the truth; the socket only tells us what changed.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { api, ApiError, ORIGIN, setToken } from './api';
import { keepConnected } from './connection';
import type { Home, MatchView, Presence, Push, Session } from './contract';
import { finishLeaving } from './account/leaving';
import { awaits } from './match';
import { homeNews, type News } from './news';
import { other } from './rules';
import { restoreSettings } from './settings';
import { signal } from './signal';

interface Store {
  /** undefined while the stored session is being read. */
  token: string | null | undefined;
  home: Home | null;
  /** Why there is nothing to show yet; null as soon as a home has loaded. */
  homeError: string | null;
  matches: Record<string, MatchView>;
  connected: boolean;
  /** The latest thing that happened elsewhere, until it is shown or no longer news. */
  news: News | null;
  /** Fair matches this phone will not go on with, and why (fair-dice/). */
  trouble: Record<string, string>;
}
let state: Store = { token: undefined, home: null, homeError: null, matches: {}, connected: false, news: null, trouble: {} };
const { emit, subscribe } = signal();
const set = (patch: Partial<Store>) => { state = { ...state, ...patch }; emit(); };
export const getState = () => state;
export const watchStore = subscribe;
export const setTrouble = (code: string, why: string) => { if (state.trouble[code] !== why) set({ trouble: { ...state.trouble, [code]: why } }); };
export const useStore = <V>(pick: (s: Store) => V) => useSyncExternalStore(subscribe, () => pick(state), () => pick(state));
/** Server clock minus device clock, in ms. */
let skew = 0;
export const serverNow = () => Date.now() + skew;

const KEY = 'backgammon.token';
const vault = Platform.OS === 'web'
  ? { get: () => AsyncStorage.getItem(KEY), set: (v: string) => AsyncStorage.setItem(KEY, v), drop: () => AsyncStorage.removeItem(KEY) }
  : { get: () => SecureStore.getItemAsync(KEY), set: (v: string) => SecureStore.setItemAsync(KEY, v), drop: () => SecureStore.deleteItemAsync(KEY) };

// The last home is kept on the device, so that opening the app shows your matches at once.
const HOME = 'backgammon.home';
const readHome = async (): Promise<Home | null> => JSON.parse((await AsyncStorage.getItem(HOME)) ?? 'null');

export async function restore() {
  const [token, home] = await Promise.all([vault.get().catch(() => null), readHome().catch(() => null), restoreSettings()]);
  setToken(token);
  set({ token, home: token ? home : null });
  if (token) { connect(); void refreshHome(); }
  void finishLeaving();
}
export async function begin(session: Session) {
  await vault.set(session.token);
  setToken(session.token);
  set({ token: session.token, home: null, homeError: null, matches: {}, trouble: {} });
  connect();
  void finishLeaving();
  await refreshHome();
}
/** Where a typed secret for fair dice is kept; see fair-dice/. */
export const OWN_KEY = 'backgammon.own';
export async function end() {
  setToken(null);
  set({ token: null, home: null, homeError: null, matches: {}, news: null, trouble: {} });
  clearTimeout(soon);
  disconnect();
  // The typed secret is this player's: whoever signs in next must neither read it nor play with it.
  await Promise.all([vault.drop(), AsyncStorage.removeItem(HOME), AsyncStorage.removeItem(OWN_KEY)]);
}

export const dismissNews = () => set({ news: null });

function showHome(home: Home) {
  const news = state.home ? homeNews(state.home, home).at(-1) : undefined;
  set({ home, homeError: null, ...(news && { news }) });
  void AsyncStorage.setItem(HOME, JSON.stringify(home)).catch(() => {});
}
let asks = 0;
let shown = 0;
export async function refreshHome() {
  const { token, matches } = state;
  if (!token) return;
  const ask = ++asks;
  try {
    const home = await api.home();
    // A slower, older answer must not undo a newer one.
    if (state.token !== token || ask < shown) return;
    shown = ask;
    showHome(home);
    // Moves that arrived while this answer was on its way may be missing from it.
    Object.values(state.matches).filter((m) => m !== matches[m.code]).forEach(patchHome);
  } catch (e) {
    if (state.token !== token) return;
    if (e instanceof ApiError && e.status === 401) await end();
    else if (!state.home) set({ homeError: (e as Error).message });
  }
}

/** Keeps the newest version of a match, whichever of HTTP or socket delivers it first, and the home data in step with it. */
export function receive(match: MatchView, pushed = false) {
  if (!state.token) return; // signed out while this was on its way
  const ahead = match.now - Date.now();
  // A push may have waited for a sleeping device, and the clock would then show time that is long gone.
  if (!pushed || ahead > skew) skew = ahead;
  const old = state.matches[match.code];
  // Pushes can overtake each other, and every change raises the version.
  if (old && old.version >= match.version) return;
  set({ matches: { ...state.matches, [match.code]: match } });
  if (patchHome(match)) return;
  if (pushed) refreshHomeSoon();
  else void refreshHome();
}
/** A move changes one row of the home data. False for a match that starts, ends or is new: that needs the server's full answer. */
function patchHome({ code, status, match, white, updatedAt }: MatchView) {
  const { home } = state;
  const row = home?.matches.find((m) => m.code === code);
  if (!home || !row || !match || status !== 'active' || row.status !== 'active') return false;
  const you = white.id === home.me.id ? 'w' : 'b';
  const next = {
    ...row, yourMove: awaits(match, you), score: { you: match.score[you], them: match.score[other(you)] }, position: match.position, updatedAt,
  };
  showHome({ ...home, matches: home.matches.map((m) => (m === row ? next : m)) });
  return true;
}
/** Someone opened or left the app. Not kept on the device: it is old by the next start. */
function showPresence(id: string, { online, lastSeen }: Presence) {
  const { home } = state;
  if (!home) return;
  const update = <P extends { id: string; lastSeen?: number | null }>(p: P): P => (p.id === id ? { ...p, online, lastSeen: lastSeen ?? p.lastSeen ?? null } : p);
  set({ home: { ...home, friends: home.friends.map(update), matches: home.matches.map((m) => (m.status === 'active' && m.opponent?.id === id ? { ...m, opponent: update(m.opponent) } : m)) } });
}
export const loadMatch = async (code: string) => { const m = await api.match(code); receive(m); return m; };

function loadLiveMatches() {
  for (const m of Object.values(state.matches)) if (m.status === 'open' || m.status === 'active') loadMatch(m.code).catch(() => {});
}

/** The server closes with this when the session is gone: signed out elsewhere, or the account was deleted. */
const SIGNED_OUT = 4001;
const { connect, disconnect, check, send, isOpen, hurry } = keepConnected({
  open: () => (state.token ? new WebSocket(`${ORIGIN.replace(/^http/, 'ws')}/api/socket`, ['backgammon', state.token]) : null),
  onChange: (connected) => { if (state.connected !== connected) set({ connected }); },
  onOpen: () => {
    if (AppState.currentState === 'background') send('away');
    // Whatever happened while we were away was not pushed to us.
    void refreshHome();
    loadLiveMatches();
  },
  onMessage: (text) => {
    const push = JSON.parse(text) as Push;
    if (push.type === 'match') receive(push.match, true);
    else if (push.type === 'presence') showPresence(push.id, push);
    else refreshHomeSoon();
  },
  onClose: (code, opened) => {
    if (code === SIGNED_OUT) { void end(); return false; }
    // A refused connection does not say why; asking for the home data does, and ends a session that is gone.
    if (!opened) void refreshHome();
    return true;
  },
});
// A turn can push several messages; one refetch covers them.
let soon: ReturnType<typeof setTimeout> | undefined;
function refreshHomeSoon() { clearTimeout(soon); soon = setTimeout(refreshHome, 400); }

AppState.addEventListener('change', (s) => {
  if (s === 'active') void finishLeaving();
  if (!state.token) return;
  const open = isOpen();
  // Decides whether others see you online, and whether news comes as a notification.
  if (open && s !== 'inactive') send(s === 'active' ? 'here' : 'away');
  if (s !== 'active') return;
  if (open) { check(); loadLiveMatches(); void refreshHome(); } else hurry();
});

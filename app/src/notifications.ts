// Web only: notifications while the app is closed. public/sw.js shows them.
import { router, type Href } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { api, ApiError } from './api';
import { leaveLater } from './account/leaving';
import { signal } from './signal';
import { end, getState } from './store';

/** `new`: never asked. `blocked`: refused, which only the browser's settings can change. null: not possible here, or not known yet. */
export type Notifications = 'new' | 'on' | 'off' | 'blocked' | null;

// On an iPhone only the app on the home screen has these.
const able = Platform.OS === 'web' && typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
let state: Notifications = null;
const { emit, subscribe } = signal();
const set = (next: Notifications) => { state = next; emit(); };
export const useNotifications = () => useSyncExternalStore(subscribe, () => state, () => null);

const worker = () => navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready);

async function report(subscription: PushSubscription) {
  const { endpoint, keys } = subscription.toJSON();
  await api.subscribe({ endpoint: endpoint!, p256dh: keys!.p256dh, auth: keys!.auth });
}

/** Must be called right from a tap: browsers ask for permission only then. */
export async function turnOn() {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    set(permission === 'denied' ? 'blocked' : 'new');
    throw new Error('Notifications were not allowed.');
  }
  const key = getState().home?.pushKey;
  if (!key) throw new Error('Notifications are not available right now. Try again later.');
  await register(key);
  set('on');
}
async function register(applicationServerKey: string) {
  await report(await (await worker()).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey }));
}
export async function turnOff() {
  await api.unsubscribe();
  await forget();
  set('off');
}
/** Ends this browser's own address, so that whatever is still sent to it arrives nowhere. */
async function forget() {
  await (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription())?.unsubscribe();
}

/**
 * Signs out here even without a connection. The server hears of it later, and until then goes on sending notifications,
 * which the next person at this browser must not see.
 */
export async function signOut() {
  const { token } = getState();
  try {
    await api.signOut();
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    if (token && e.status !== 401) await leaveLater(token);
    if (able) void forget().catch(() => {}); // not awaited: the browser may wait for a connection
  }
  await end();
}

const madeWith = ({ options }: PushSubscription, key: string) => {
  const own = options.applicationServerKey;
  return !own || btoa(String.fromCharCode(...new Uint8Array(own))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '') === key;
};

/** After signing in and at every start: tells the server where this device is, and finds out what the state is. */
export async function checkNotifications() {
  if (!able) return;
  if (Notification.permission !== 'granted') return set(Notification.permission === 'denied' ? 'blocked' : 'new');
  const subscription = await (await worker()).pushManager.getSubscription();
  const key = getState().home?.pushKey;
  // The server has another key than when this address was made: nothing it sends would arrive, and whoever has the old
  // key still could.
  if (subscription && key && !madeWith(subscription, key)) {
    await subscription.unsubscribe();
    await register(key);
  } else if (subscription) await report(subscription);
  set(subscription ? 'on' : 'off');
}

if (able) {
  navigator.serviceWorker.addEventListener('message', (e) => { if (typeof e.data?.path === 'string') router.navigate(e.data.path as Href); });
  // Once the app is in front, what is waiting in the notification centre is old news.
  AppState.addEventListener('change', async (s) => {
    if (s !== 'active') return;
    const shown = await (await navigator.serviceWorker.getRegistration())?.getNotifications();
    shown?.forEach((n) => n.close());
  });
}

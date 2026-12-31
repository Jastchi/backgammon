// Stands in for the native modules the store uses; see resolve.mjs.
const stored = new Map<string, string>();
export default {
  getItem: async (key: string) => stored.get(key) ?? null,
  setItem: async (key: string, value: string) => { stored.set(key, value); },
  removeItem: async (key: string) => { stored.delete(key); },
  getAllKeys: async () => [...stored.keys()],
  all: () => stored,
};
export const Platform = { OS: 'web' };
export const router = { navigate: (_: string) => {} };

type Listener = (state: string) => void;
const onAppState: Listener[] = [];
export const AppState = {
  currentState: 'active',
  addEventListener: (_: 'change', listener: Listener) => { onAppState.push(listener); } };
/** Tells the store that the app went to the background or came back. */
export const appState: Listener = (state) => onAppState.forEach((listener) => listener(state));
export const getRandomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

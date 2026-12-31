// Sessions this device has left without a connection. Until the server hears of it, a copied token would still work.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, ApiError } from '../api';
import { sha256Hex } from '../sha256';

const KEY = 'backgammon.leaving';
/** What the server knows a session by. It opens nothing, so it may stay on the device. */
const read = async () => JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]') as string[];
const write = (sessions: string[]) => (sessions.length ? AsyncStorage.setItem(KEY, JSON.stringify(sessions)) : AsyncStorage.removeItem(KEY));

export const leaveLater = async (token: string) => write([...await read(), sha256Hex(token)]);

/** At every start, after signing in and when the app comes to the front, until it works. */
export async function finishLeaving() {
  try {
    for (const session of await read()) {
      await api.signOutLate(session);
      await write((await read()).filter((s) => s !== session));
    }
  } catch (e) {
    if (!(e instanceof ApiError)) console.error('leaving', e);
  }
}

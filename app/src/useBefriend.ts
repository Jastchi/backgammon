import { api } from './api';
import type { Person } from './contract';
import { refreshHome, useStore } from './store';
import { useAction } from './useAction';

/** Asking someone you have played to be your friend, as one row; null when there is nothing to ask. */
export function useBefriend(them: Person | null) {
  const { error, run, clear } = useAction();
  const home = useStore((s) => s.home);
  const among = (people: { id: string }[]) => people.some((p) => p.id === them?.id);
  if (!home || !them || among(home.friends)) return { row: null, error, clear };
  if (among(home.requested)) return { row: { title: 'Friend request sent', detail: `Waiting for ${them.name} to accept` }, error, clear };
  // Asking someone who has asked you accepts their request.
  const onPress = () => void run(async () => { await api.addFriend(them.name, them.id); await refreshHome(); });
  const row = among(home.requests)
    ? { title: 'Accept friend request', detail: `${them.name} wants to be your friend`, onPress }
    : { title: 'Add friend', detail: `Send ${them.name} a friend request`, onPress };
  return { row, error, clear };
}

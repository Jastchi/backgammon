import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Match } from '../match';
import type { Names } from '../format';
import { advance, settled, type Playback, type Scene } from './playback';

// Kept while the app runs, so that leaving a match and returning does not replay what was already watched.
const remembered = new Map<string, Playback>();

/** What the board shows right now: the scenes leading up to a change, then the match as it is. Waits while another screen covers it. */
export function usePlayback(code: string, match: Match, names: Names) {
  const [state, setState] = useState(() => {
    const was = remembered.get(code);
    return advance(was ? { ...was, queue: [] } : null, match, names);
  });
  let current = state;
  // During render rather than in an effect, so that the final position never flashes up before its replay.
  if (state.match !== match) {
    current = advance(state, match, names);
    setState(current);
  }
  useEffect(() => { remembered.set(code, current); }, [code, current]);

  const playing: Scene | undefined = current.queue[0];
  const watched = useIsFocused();
  useEffect(() => {
    if (!playing || !watched) return;
    const t = setTimeout(() => setState((s) => (s.queue[0] === playing ? { ...s, queue: s.queue.slice(1) } : s)), playing.ms);
    return () => clearTimeout(t);
  }, [playing, watched]);

  const rest = useMemo(() => settled(match), [match]);
  return {
    scene: playing ?? rest,
    playing: !!playing,
    skip: useCallback(() => setState((s) => ({ ...s, queue: [] })), []),
    /** Call before sending an action whose outcome is already on the board. */
    expectOwn: useCallback(() => setState((s) => ({ ...s, own: s.match.log.length + 1 })), []),
  };
}

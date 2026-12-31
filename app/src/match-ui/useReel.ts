import { useEffect } from 'react';
import type { Scene } from './playback';
import { tick, type Reel } from './reel';

/** Lets time pass for `reel`: the next scene, or the next step, once the current one has been seen. */
export function useReel(steps: Scene[][], reel: Reel, set: (next: Reel) => void) {
  useEffect(() => {
    if (!reel.queue.length && !reel.auto) return;
    const t = setTimeout(() => set(tick(steps, reel)), reel.queue[0]?.ms ?? 0);
    return () => clearTimeout(t);
  });
}

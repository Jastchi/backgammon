// Moving through a game step by step or letting it run. Pure: Replay.tsx holds the state and runs the timer.
import type { Scene } from './playback';

export interface Reel {
  /** Index into the game's steps. */
  step: number;
  /** What is still to be shown of that step, the current scene first; empty once it rests. */
  queue: Scene[];
  /** Goes on to the next step by itself. */
  auto: boolean;
}

/** Straight to how the board stands after `step`. */
export const jump = (step: number): Reel => ({ step, queue: [], auto: false });
export const run = (steps: Scene[][]): Reel => ({ step: 0, queue: steps[0], auto: true });

/** Shows the next step happening. At the end it stays there. */
export const forward = (steps: Scene[][], r: Reel): Reel =>
  (r.step + 1 < steps.length ? { ...r, step: r.step + 1, queue: steps[r.step + 1] } : { ...r, queue: [], auto: false });

/** Once the current scene has had its time. */
export function tick(steps: Scene[][], r: Reel): Reel {
  if (r.queue.length > 1) return { ...r, queue: r.queue.slice(1) };
  return r.auto ? forward(steps, r) : { ...r, queue: [] };
}

export const sceneOf = (steps: Scene[][], r: Reel): Scene => r.queue[0] ?? steps[r.step].at(-1)!;

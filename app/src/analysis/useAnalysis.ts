import { useEffect, useSyncExternalStore } from 'react';
import type { LogEntry } from '../match';
import type { Names } from '../format';
import { signal } from '../signal';
import { analyse, type Decision, type PlayedMatch } from './analyse';

interface Work { decisions: Decision[] | null; failed: boolean; share: number }
// A finished game never changes, so its analysis is kept while the app runs.
const works = new Map<string, Work>();
const { emit, subscribe } = signal();
const START: Work = { decisions: null, failed: false, share: 0 };

function put(key: string, work: Work) {
  works.set(key, work);
  emit();
}

/** Analyses a finished game, both sides of it, on this device. It goes on when the screen is left. No `log`: nothing to do yet. */
export function useAnalysis(code: string, match: PlayedMatch, game: number, log: LogEntry[] | null, names: Names): Work {
  const key = `${code}:${game}`;
  const over = !!match.results[game - 1];
  const now = () => works.get(key) ?? START;
  const work = useSyncExternalStore(subscribe, now, now);
  useEffect(() => {
    if (!log || !over || (works.has(key) && !works.get(key)!.failed)) return;
    put(key, START);
    analyse(match, game, log, names, (share) => put(key, { ...START, share }))
      .then((decisions) => put(key, { decisions, failed: false, share: 1 }), () => put(key, { ...START, failed: true }));
  }, [key, over, log, match, game, names]);
  return work;
}

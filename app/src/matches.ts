// Lists of matches. Pure.
import type { MatchSummary } from './contract';

export const latestFirst = (matches: MatchSummary[]) => [...matches].sort((a, b) => b.updatedAt - a.updatedAt);

/** The matches with one player. `live` is up to date but holds only the latest ones; `history` has the older ones too. */
export function between(id: string, live: MatchSummary[], history: MatchSummary[]) {
  const recent = latestFirst(live.filter((m) => m.opponent?.id === id));
  const latest = recent.filter((m) => m.status === 'finished');
  const finished = [...latest, ...history.filter((m) => !latest.some((l) => l.code === m.code))];
  return {
    active: recent.filter((m) => m.status === 'active'), finished, opponent: recent[0]?.opponent ?? null,
    record: { won: finished.filter((m) => m.won).length, lost: finished.filter((m) => m.won === false).length },
  };
}

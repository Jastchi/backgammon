import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useAnalysis } from '../analysis/useAnalysis';
import type { MatchView } from '../contract';
import { ENDING } from '../fair';
import type { Names } from '../format';
import { deadline, type Action, type Match } from '../match';
import { other } from '../rules';
import { useServerNow } from '../useServerNow';
import { Panel, RowButton } from './Panel';
import { useRematch } from './Rematch';
import { clockFace, outcome } from './words';

/** Before a timed game, between games, and after the match. */
export function Stopped({ view, match, names, panel, send, busy, error, trouble, continueHere }: {
  view: MatchView; match: Match; names: Names; panel: { height: number; bottom: number; compact: boolean }; send: (a: Action) => void; busy: string | null; error: string | null;
  trouble: string | null; continueHere: ReactNode;
}) {
  const until = match.phase === 'ready' ? deadline(match) : null;
  const now = useServerNow(until !== null);
  const rematch = useRematch(view, names.them);
  const button = { compact: panel.compact };
  // It starts as soon as a game is over, so that it is ready when somebody wants to see it.
  useAnalysis(view.code, match, match.game, match.log, names);
  // After a draw in the first game there is no finished game to look at.
  const analysis = match.log.length > 0 && (match.phase !== 'over' || match.results.length > 0) && (
    <RowButton {...button} kind="quiet" label="Analysis" onPress={() => router.navigate(`/analysis/${view.code}`)} />
  );
  if (match.phase === 'over') {
    const { title, detail } = outcome(match, names);
    return (
      <Panel {...panel} title={title} detail={rematch?.line ? `${detail}. ${rematch.line}.` : detail} error={(match.winner === null && trouble !== ENDING ? null : trouble) ?? rematch?.error ?? null}>
        {analysis}
        {rematch && <RowButton {...button} wide label={rematch.label} busy={rematch.busy} onPress={rematch.onPress} />}
      </Panel>
    );
  }
  const waiting = match.ready[names.you];
  const ready = match.ready[other(names.you)];
  const first = match.results.length === 0;
  const last = first ? { title: ready ? `${names.them} is ready` : 'Ready to play?', detail: 'The clock starts when you’re both ready' } : outcome(match, names);
  return (
    <Panel {...panel} title={waiting ? `Waiting for ${names.them}` : last.title} detail={last.detail} note={until === null ? null : `Next game in ${clockFace(Math.max(0, until - now))}`} error={error}>
      {!first && analysis}
      {continueHere ?? (!waiting && <RowButton {...button} wide={!first} label={first ? 'Ready' : 'Next game'} busy={busy === 'ready'} onPress={() => send({ type: 'ready' })} />)}
    </Panel>
  );
}

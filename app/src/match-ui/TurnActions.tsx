import type { ReactNode } from 'react';
import { api } from '../api';
import type { MatchView } from '../contract';
import type { Names } from '../format';
import { actor, hasRolled, type Action, type Match } from '../match';
import { receive } from '../store';
import type { useAction } from '../useAction';
import type { useFairTable } from './Fair';
import type { useSizes } from './Frame';
import { Actions, RowButton } from './Panel';
import type { Scene } from './playback';
import type { useTurn } from './useTurn';
import { lastTurnText, points } from './words';

/** While a game is running: what is going on, and what you can do now. */
export function TurnActions({ view, match, names, size, scene, playing, turn, onUndo, waive, request, send, fairTable, continueHere }: {
  view: MatchView; match: Match; names: Names; size: ReturnType<typeof useSizes>;
  scene: Scene; playing: boolean;
  turn: ReturnType<typeof useTurn>; onUndo: () => void;
  /** Fair dice: give up doubling on the next turn. */
  waive: boolean;
  request: ReturnType<typeof useAction>; send: (a: Action) => void;
  fairTable: ReturnType<typeof useFairTable>; continueHere: ReactNode;
}) {
  const { you, them: theirName } = names;
  const { busy, error, run } = request;
  const { fair, trouble, elsewhere } = fairTable;
  const { left } = turn;
  const sending = busy !== null;
  const yours = actor(match) === you;
  const button = { compact: size.compact };
  const common = { bottom: size.bottom, compact: size.compact, height: size.actions, error };
  const untouched = fair && !hasRolled(match, you);
  const callOff = (
    <RowButton {...button} wide kind="quiet" label="Call off match" busy={busy === 'cancel'}
      onPress={() => void run(async () => receive(await api.cancel(view.code)), 'cancel')} />
  );
  // Resigning stays possible from the match menu.
  if (trouble) {
    const mine = match.draw?.[you];
    const waits = mine === 'offered';
    return (
      <Actions {...common} status={waits ? `Draw offered. Waiting for ${theirName}.` : trouble} error={error ?? (waits ? null : trouble)}>
        {untouched ? callOff : elsewhere ? continueHere : match.fair && !mine ? (
          <RowButton {...button} wide label="Offer a draw" busy={busy === 'offerDraw'} onPress={() => send({ type: 'offerDraw' })} />
        ) : null}
      </Actions>
    );
  }
  if (elsewhere) {
    return (
      <Actions {...common} status="This match is on another device">
        {continueHere}
      </Actions>
    );
  }
  if (!playing && match.phase === 'dice') {
    if (yours) return <Actions {...common} status="Rolling" />;
    return (
      <Actions {...common} status={`Waiting for ${theirName} to open the app`}>
        {untouched ? callOff : null}
      </Actions>
    );
  }
  if (playing || !yours) {
    const opening = playing && scene.dice?.by === 'each';
    // What is being replayed may be your own turn, above all one without a legal move.
    const own = playing && scene.dice?.by === you;
    const asked = !playing && match.phase === 'double';
    return <Actions {...common} status={opening ? 'Each rolls one die, the higher one starts' : asked ? `Waiting for ${theirName} to take or drop` : own ? 'Your turn' : `${theirName}’s turn`} />;
  }
  const heard = lastTurnText(match, names);
  if (match.phase === 'roll') {
    const to = points(match.cube.value * 2);
    return (
      <Actions {...common} status={`Your turn. Roll, or double to ${to}`} describe={`${heard} Your turn. Roll, or double to ${to}.`}>
        <RowButton {...button} kind="quiet" label="Double" busy={busy === 'double'} disabled={sending} onPress={() => send({ type: 'double' })} />
        <RowButton {...button} wide label="Roll" busy={busy === 'roll'} disabled={sending} onPress={() => send({ type: 'roll' })} />
      </Actions>
    );
  }
  if (match.phase === 'double') {
    const [stake, doubled] = [match.cube.value, match.cube.value * 2];
    return (
      <Actions {...common} status={size.roomy ? `${theirName} wants to double` : `Doubled to ${doubled}, dropping costs ${stake}`}
        describe={`${theirName} wants to double. Take it to play for ${points(doubled)}, or drop it and lose ${points(stake)}.`}>
        <RowButton {...button} kind="quiet" label={size.roomy ? `Drop, lose ${stake}` : 'Drop'} busy={busy === 'drop'} disabled={sending} onPress={() => send({ type: 'drop' })} />
        <RowButton {...button} label={size.roomy ? `Take, play for ${doubled}` : 'Take'} busy={busy === 'take'} disabled={sending} onPress={() => send({ type: 'take' })} />
      </Actions>
    );
  }
  const entering = !sending && left.length > 0 && turn.position.bar[you] > 0;
  const status = turn.complete ? 'Finish your turn, or undo' : entering ? 'Enter from the bar first' : turn.moves.length ? 'Keep going' : 'Your move';
  return (
    <Actions {...common} status={status} describe={turn.moves.length ? status : `${heard} ${status}. You have ${left.join(', ')}.`}>
      <RowButton {...button} kind="quiet" label="Undo" disabled={!turn.moves.length || sending} onPress={onUndo} />
      <RowButton {...button} wide label="Done" busy={busy === 'move'} disabled={!turn.complete} onPress={() => send({ type: 'move', moves: turn.moves, ...(waive && { waive }) })} />
    </Actions>
  );
}

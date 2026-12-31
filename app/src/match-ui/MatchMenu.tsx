import { useCallback, useState } from 'react';
import { View } from 'react-native';
import type { Person } from '../contract';
import { clockSentence, lengthText } from '../format';
import { canResignGame, resignCost, type Action, type Match } from '../match';
import { other, type Color } from '../rules';
import { useCopy } from '../share';
import { space } from '../theme';
import { Button, Group, Intro, Problem, Row, Sheet, T, Toggle } from '../ui';
import { useAction, useLoad } from '../useAction';
import { useBefriend } from '../useBefriend';
import { points } from './words';

type Scope = 'game' | 'match';
interface Props {
  match: Match; you: Color; them: string;
  /** Null once they have deleted their account. */
  opponent: Person | null;
  act: (a: Action) => Promise<unknown>; onDice?: () => void; onHistory: () => void;
  /** Fair dice: give up doubling on the next turn, so that nobody has to wait for this phone. */
  waive?: { on: boolean; set: (on: boolean) => void };
  /** Fair dice: what to paste on another device, and what happens here once it is copied. */
  onMove?: () => Promise<string>; onMoved: (copied: string) => Promise<void>;
  /** This device cannot vouch for a single game's end, so only the whole match can be given up here. */
  matchOnly?: boolean;
}

/** The menu of a match, and what follows from it. One sheet whose content changes: phones cannot open a second one while the first is closing. */
export function MatchMenu({ visible, onClose, ...props }: Props & { visible: boolean; onClose: () => void }) {
  const [asking, setAsking] = useState<Scope | 'move' | null>(null);
  // Kept here and not in what the sheet shows: a request that is still running has to be known when the menu opens again.
  const request = useAction();
  const befriend = useBefriend(props.opponent);
  const close = () => { onClose(); setAsking(null); request.clear(); befriend.clear(); };
  const { match, them, act, onMove, onMoved } = props;
  if (asking === 'move' && onMove) {
    return (
      <Sheet visible={visible} onClose={close} title="Continue on another device">
        <MoveOut request={request} onMove={onMove} onMoved={onMoved} close={close} />
      </Sheet>
    );
  }
  if (asking === 'game' || asking === 'match') {
    const game = asking === 'game';
    return (
      <Sheet visible={visible} onClose={close} title={game ? 'Resign this game?' : match.length === 1 ? 'Resign?' : 'Resign the whole match?'} label={game ? 'Resign game' : 'Resign match'}>
        <Resign request={request} scope={asking} match={match} you={props.you} them={them} act={act} close={close} />
      </Sheet>
    );
  }
  return (
    <Sheet visible={visible} onClose={close} title={lengthText(match.length)} label="Match options">
      <Options {...props} befriend={befriend} close={close} ask={setAsking} />
    </Sheet>
  );
}

/** The rules of this match in short, how its dice fell, your matches against the other player, making them a friend, and the ways to give up. */
function Options({ match, you, them, befriend, onDice, onHistory, waive, onMove, matchOnly, close, ask }: Props & { befriend: ReturnType<typeof useBefriend>; close: () => void; ask: (what: Scope | 'move') => void }) {
  const single = match.length === 1;
  return (
    <>
      <View style={{ gap: space.sm, marginBottom: space.sm }}>
        <T dim>{clockSentence(match.clock)}</T>
        {!single && <T dim>{match.crawford
          ? 'This is the Crawford game: someone is one point from winning, so nobody can double.'
          : `Before rolling you can double what the game is worth. Nobody can in the first game after someone reaches ${points(match.length - 1)} (Crawford rule).`}</T>}
      </View>
      {waive && <Toggle label="Next turn, roll for me (no double)" value={waive.on} onChange={waive.set} />}
      <Problem>{befriend.error}</Problem>
      <Group>
        {onDice && <Row title="Dice statistics" detail="Doubles, pips and numbers, next to what is usual" onPress={() => { close(); onDice(); }} />}
        <Row title={`You and ${them}`} detail="Every match between you" onPress={() => { close(); onHistory(); }} />
        {befriend.row && <View accessibilityLiveRegion="polite"><Row {...befriend.row} /></View>}
        {onMove && match.phase !== 'over' && <Row title="Continue on another device" detail="Play this match on another phone or computer" onPress={() => ask('move')} />}
        {!single && canResignGame(match, you) && !matchOnly && <Row title="Resign game" detail={`${them} gets ${points(resignCost(match, you))}`} onPress={() => ask('game')} />}
        {match.phase !== 'over' && <Row title={single ? 'Resign' : 'Resign match'} detail={`${them} wins${single ? '' : ' the match'}`} onPress={() => ask('match')} />}
      </Group>
      <Button kind="quiet" label="Close" onPress={close} />
    </>
  );
}

function Resign({ request, scope, match, you, them, act, close }: { request: ReturnType<typeof useAction>; scope: Scope; close: () => void } & Pick<Props, 'match' | 'you' | 'them' | 'act'>) {
  const { busy, error, run } = request;
  const single = match.length === 1;
  const cost = resignCost(match, you);
  const loses = match.score[other(you)] + cost >= match.length;
  return (
    <>
      <Intro>
        {scope === 'game' ? `${them} gets ${points(cost)}${loses ? ' and wins the match' : ''}.` : single ? `${them} wins.` : `${them} wins the match, whatever the score.`}
      </Intro>
      <Problem>{error}</Problem>
      <Button kind="danger" label={scope === 'game' ? 'Resign game' : single ? 'Resign' : 'Resign match'} busy={!!busy}
        onPress={() => void run(() => act({ type: 'resign', scope })).then((ok) => { if (ok) close(); })} />
      <Button kind="quiet" label="Keep playing" onPress={close} />
    </>
  );
}

function MoveOut({ request, onMove, onMoved, close }: { request: ReturnType<typeof useAction>; onMove: () => Promise<string>; close: () => void } & Pick<Props, 'onMoved'>) {
  const { copy } = useCopy('Copy');
  const { busy, error, run } = request;
  const secret = useLoad(useCallback(() => onMove(), [onMove]));
  const move = async () => {
    if (!await copy(secret.data!)) throw new Error('Copying was blocked. Nothing was moved.');
    await onMoved(secret.data!);
  };
  return (
    <>
      <Intro>This copies your secret list. Send it only to yourself and paste it on the other device. You can’t play here after that.</Intro>
      <Problem>{error ?? secret.problem?.message}</Problem>
      <Button label="Copy and move" busy={!!busy} disabled={!secret.data} onPress={() => void run(move).then((ok) => { if (ok) close(); else secret.load(); })} />
      <Button kind="quiet" label="Stay on this device" onPress={close} />
    </>
  );
}

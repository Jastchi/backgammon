import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api';
import { Board } from '../board/Board';
import * as fairDevice from '../fair-dice';
import type { MatchView } from '../contract';
import { lengthText, type Names } from '../format';
import { goHome } from '../nav';
import { actor, canTakeOff, cubeAvailable, deadline, type Action, type Match } from '../match';
import { loadMatch, receive, serverNow, useStore } from '../store';
import { usePageTitle } from '../ui';
import { useHold } from '../update';
import { useAction } from '../useAction';
import { CompareSheet, MoveInSheet, useFairTable } from './Fair';
import { Frame, useSizes } from './Frame';
import { MatchBar } from './MatchBar';
import { MatchMenu } from './MatchMenu';
import { Panel, RowButton } from './Panel';
import { hasBegun, theirTrail, usedDice } from './playback';
import { PlayerStrip } from './PlayerStrip';
import { Stopped } from './Stopped';
import { TakingOffSwitch } from './TakingOffSwitch';
import { TurnActions } from './TurnActions';
import { usePlayback } from './usePlayback';
import { useTurn } from './useTurn';
import { sidesOf } from './words';

/** The server applies what the clock decided when it is asked, so ask once the time has passed. */
function useDeadline(view: MatchView, match: Match) {
  useEffect(() => {
    const at = deadline(match);
    if (at === null) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = (ms: number) => { timer = setTimeout(() => { loadMatch(view.code).catch(() => {}); wait(3000); }, ms); };
    wait(Math.max(0, at - serverNow()) + 150);
    return () => clearTimeout(timer);
  }, [view.code, match]);
}

export function Table({ view, match, me }: { view: MatchView; match: Match; me: string }) {
  const { you, them, opponent, yourName, theirName } = sidesOf(view, me);
  const presence = useStore((s) => s.home?.matches.find((m) => m.code === view.code)?.opponent);
  const names = useMemo<Names>(() => ({ you, them: theirName }), [you, theirName]);

  const { scene, playing, skip, expectOwn } = usePlayback(view.code, match, names);
  const turn = useTurn(match, you);
  useHold(turn.moves.length > 0);
  const request = useAction();
  const { busy, error, run, clear } = request;
  const [menu, setMenu] = useState(false);
  const fairTable = useFairTable(view, match);
  const { fair, trouble, elsewhere, here, moveOut, onMoved, reload } = fairTable;
  const [movingIn, setMovingIn] = useState(false);
  const [waive, setWaive] = useState(false);
  const size = useSizes();
  useDeadline(view, match);
  const yours = actor(match) === you;
  usePageTitle(yours && !playing ? `Your move against ${theirName}` : `Playing ${theirName}`);

  const act = async (action: Action) => {
    // Only these are on the board already. What is played for you is worth watching.
    if (action.type === 'move' || action.type === 'double' || action.type === 'take' || action.type === 'drop') expectOwn();
    try {
      receive(await (fair ? fairDevice.act(view, action) : api.act(view.code, view.version, action)));
      // Giving up doubling is asked for one turn at a time.
      if (action.type === 'move') setWaive(false);
    } catch (e) {
      // Someone was faster, or time ran out: show the match as it is now.
      if (e instanceof ApiError && e.status === 409) {
        await loadMatch(view.code);
        throw new Error('The match had moved on. Here is how it stands.');
      }
      throw e;
    }
  };
  const replay = () => router.navigate(`/replay/${view.code}`);
  const send = (action: Action) => void run(() => act(action), action.type);

  const moving = yours && match.phase === 'move' && !playing;
  const { left, add } = turn;
  const sending = busy !== null;
  const takingOff = !!match.takingOff?.[you];
  /** The turn in which you have touched a checker. */
  const [touched, setTouched] = useState<string | null>(null);
  const turnKey = `${match.game}:${match.log.length}`;
  /** The turn in which you have put off answering their offer of a draw. */
  const [later, setLater] = useState<string | null>(null);
  const play = useMemo(() => (moving && !sending && left.length ? { dice: left, onMove: add, onTouch: () => setTouched(turnKey) } : null), [moving, sending, left, add, turnKey]);
  const dice = useMemo(() => (moving && scene.dice ? { ...scene.dice, used: usedDice(scene.dice.values, left) } : scene.dice), [moving, scene.dice, left]);
  const position = moving ? turn.position : scene.position;
  const latest = useMemo(() => theirTrail(match, names), [match, names]);
  // What they did stays in sight until you touch a checker of your own.
  const deciding = yours && (match.phase === 'roll' || match.phase === 'double' || match.phase === 'move') && !turn.moves.length && touched !== turnKey;
  const trail = playing ? scene.trail : deciding ? latest : undefined;
  // What went wrong belongs to the move that was tried, not to whatever comes after it.
  useEffect(() => { clear(); }, [clear, match, turn.moves.length]);

  const frame = { bottom: size.bottom, compact: size.compact };
  const stopped = !playing && (match.phase === 'ready' || match.phase === 'over');
  const panel = { ...frame, height: size.strip + size.actions };
  const button = { compact: size.compact };

  const continueHere = <RowButton {...button} wide label="Continue here" onPress={() => setMovingIn(true)} />;
  const board = (
    <Board {...size.board} position={position} you={you} dice={dice} cube={scene.cube} note={scene.note} trail={trail}
      play={play} onSkip={playing ? skip : null} />
  );
  const bar = (
    <MatchBar height={size.bar} title={lengthText(match.length)} onBack={goHome} onMenu={() => setMenu(true)}
      onReplay={hasBegun(match) ? replay : undefined}
      detail={match.length === 1 ? null : match.crawford && !stopped ? 'Crawford game, no doubling' : `Game ${match.game}`} />
  );
  const theirs = <PlayerStrip match={match} position={position} of={them} name={theirName} profile={opponent?.id} presence={presence} height={size.strip} compact={size.compact} />;
  // Their offer comes before everything else, also before a warning of this phone's own.
  // In a turn of yours it can wait: the clock runs on, and playing leaves the offer open.
  const offered = !playing && match.phase !== 'over' && match.draw?.[them] === 'offered' && later !== turnKey;
  const canWait = yours && !stopped && !trouble && !elsewhere;
  const below = offered ? (
    <Panel {...panel} title={`${theirName} offers a draw`} detail={trouble ? 'Their phone couldn’t check the dice either.' : `They say their phone couldn’t check the dice.${fair && !elsewhere ? ' Yours found no problem.' : ''}`} error={error}>
      {elsewhere ? continueHere : <RowButton {...button} kind="quiet" label="Decline" busy={busy === 'declineDraw'} onPress={() => send({ type: 'declineDraw' })} />}
      {canWait && <RowButton {...button} kind="quiet" label="Later" onPress={() => setLater(turnKey)} />}
      <RowButton {...button} wide={!canWait} label="Accept" busy={busy === 'acceptDraw'} onPress={() => send({ type: 'acceptDraw' })} />
    </Panel>
  ) : stopped && (!trouble || match.phase === 'over') ? <Stopped view={view} match={match} names={names} panel={panel} send={send} busy={busy} error={error} trouble={trouble ?? null} continueHere={elsewhere ? continueHere : null} /> : (
    <>
      <PlayerStrip match={match} position={position} of={you} yours name={yourName} height={size.strip} compact={size.compact}>
        {canTakeOff(match, you) && !trouble && !elsewhere && (
          <TakingOffSwitch value={takingOff} onChange={(on) => send({ type: 'takeOff', on })} fair={fair} clock={!!match.clock} compact={size.compact}
            busy={sending} laidOut={moving && turn.moves.length > 0} />
        )}
      </PlayerStrip>
      <TurnActions view={view} match={match} names={names} size={size} scene={scene} playing={playing} turn={turn} onUndo={() => { setTouched(null); turn.undo(); }}
        waive={waive} request={request} send={send} fairTable={fairTable} continueHere={continueHere} />
    </>
  );
  return (
    <Frame size={size} bar={bar} theirs={theirs} board={board} below={below}>
      <MatchMenu visible={menu} onClose={() => setMenu(false)} match={match} you={you} them={theirName} opponent={view.gone ? null : opponent} act={act}
        onHistory={() => opponent && router.navigate(`/player/${opponent.id}`)}
        waive={fair && cubeAvailable(match, you) ? { on: waive, set: setWaive } : undefined}
        onMove={here ? moveOut : undefined}
        matchOnly={elsewhere || !!trouble}
        onMoved={onMoved}
        onDice={hasBegun(match) ? () => router.navigate(`/dice/${view.code}`) : undefined} />
      {here && match.phase !== 'over' && <CompareSheet view={view} them={theirName} />}
      <MoveInSheet view={view} visible={movingIn} onClose={() => { setMovingIn(false); reload(); }} />
    </Frame>
  );
}

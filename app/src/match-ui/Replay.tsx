import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Board } from '../board/Board';
import type { MatchView } from '../contract';
import { awaits, scoreAfter, type LogEntry, type Match } from '../match';
import { space } from '../theme';
import { StepSlider, usePageTitle } from '../ui';
import { Frame, useSizes } from './Frame';
import { ChooseGame, useGames } from './games';
import { MatchBar } from './MatchBar';
import { Stepper } from './Panel';
import type { Names } from '../format';
import { gameSteps } from './playback';
import { PlayerStrip } from './PlayerStrip';
import { forward, jump, run, sceneOf, type Reel } from './reel';
import { useReel } from './useReel';
import { endingText, entrySentence, entryText, sidesOf, wonText } from './words';

const NONE: LogEntry[] = [];

/** Any game of a match again, step by step or running; the one being played up to its latest turn. */
export function Replay({ view, match, me }: { view: MatchView; match: Match; me: string }) {
  const { you, them, opponent, yourName, theirName } = sidesOf(view, me);
  const names = useMemo<Names>(() => ({ you, them: theirName }), [you, theirName]);
  const single = match.length === 1;
  const [choosing, setChoosing] = useState(false);
  usePageTitle(`Replay against ${theirName}`);

  const games = useGames(view, match);
  const { latest, logOf } = games;
  const [game, setGame] = useState(latest);
  const log = logOf(game) ?? NONE;
  const dice = game === latest ? match.dice : null;
  const result = match.results[game - 1] ?? null;
  const { length } = match;
  const steps = useMemo(() => gameSteps({ game, length, log, dice }, result, names), [game, length, log, dice, result, names]);

  // A game that is over runs from its start; in one being played, the latest turn is the one people want to see again.
  const [state, setReel] = useState<Reel>(() => (result ? run(steps) : jump(steps.length - 1)));
  const last = steps.length - 1;
  const reel = state.step > last ? jump(last) : state;
  const { step, auto } = reel;
  useReel(steps, reel, setReel);
  const show = (g: number, next: Reel) => { setGame(g); setReel(next); };
  const choose = (g: number, itsLog: LogEntry[]) => {
    const r = match.results[g - 1];
    show(g, r ? run(gameSteps({ game: g, length, log: itsLog, dice: g === latest ? match.dice : null }, r, names)) : jump(itsLog.length));
  };
  const before = logOf(game - 1);
  const after = logOf(game + 1);
  const previous = () => {
    if (step > 0) return setReel(jump(step - 1));
    // How it ended comes after its last entry.
    if (before) show(game - 1, jump(before.length + 1));
  };
  const next = () => {
    if (step < last) setReel(forward(steps, { ...reel, auto: false }));
    else if (after) show(game + 1, jump(0));
  };
  const play = () => setReel(auto ? { ...reel, auto: false } : step === last ? run(steps) : forward(steps, { ...reel, auto: true }));

  const size = useSizes(true);
  const scene = sceneOf(steps, reel);
  const ended = !!result && step === last;
  const played = { ...match, score: scoreAfter(match.results, ended ? game : game - 1) };
  const entry = (i: number): LogEntry | undefined => log[i - 1];
  const ending = result ? endingText(result, match.length, names) : '';
  const short = (i: number) => (i === 0 ? 'Opening roll' : entry(i) ? entryText(entry(i)!, names) : ending);
  const long = (i: number) => (i === 0 ? steps[0][0].note ?? 'Start' : entry(i) ? entrySentence(entry(i)!, names) : `${wonText(result?.winner ?? null, names)}. ${ending}`);
  const yours = awaits(match, you) && match.phase !== 'over';
  const waiting = yours ? 'Your move is waiting' : null;
  const detail = single ? waiting : waiting ? `Game ${game}. ${waiting}` : `Game ${game}`;
  const back = () => router.dismissTo(`/match/${view.code}`);
  const strip = { match: played, position: scene.position, height: size.strip, compact: size.compact };

  return (
    <Frame size={size}
      bar={<MatchBar height={size.bar} title="Replay" detail={detail} onBack={back} onMenu={latest > 1 ? () => setChoosing(true) : undefined} menuLabel="Choose a game" />}
      theirs={<PlayerStrip {...strip} of={them} name={theirName} profile={opponent?.id} />}
      board={<Board {...size.board} position={scene.position} you={you} dice={scene.dice} cube={scene.cube} note={scene.note} trail={scene.trail} />}
      below={(
        <>
          <PlayerStrip {...strip} of={you} yours name={yourName} />
          <View style={{ height: size.actions + size.bottom, paddingBottom: size.bottom, paddingHorizontal: space.gutter, justifyContent: 'center' }}>
            <StepSlider label={step === 0 ? 'Start' : entry(step) ? `Turn ${step} of ${log.length}` : 'Result'} values={steps.map((_, i) => i)} value={step}
              onChange={(i) => setReel(jump(i))} format={short} describe={long} />
            <Stepper compact={size.compact} back={{ label: 'Previous turn', disabled: step === 0 && !before, onPress: previous }}
              main={{ label: auto ? 'Pause' : 'Play', disabled: last === 0, onPress: play }}
              on={{ label: 'Next turn', disabled: step === last && !after, onPress: next }} />
          </View>
        </>
      )}>
      <ChooseGame games={games} match={match} names={names} game={game} visible={choosing} onClose={() => setChoosing(false)} onChoose={choose} none="No replay" />
    </Frame>
  );
}

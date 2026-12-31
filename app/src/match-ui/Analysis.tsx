import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { Decision, Grade } from '../analysis/analyse';
import { useAnalysis } from '../analysis/useAnalysis';
import { Board } from '../board/Board';
import type { MatchView } from '../contract';
import type { LogEntry, Match } from '../match';
import { other, type Color } from '../rules';
import { color, space } from '../theme';
import { Group, Icon, Row, T, usePageTitle } from '../ui';
import { Frame, useSizes } from './Frame';
import { ChooseGame, useGames } from './games';
import { MatchBar } from './MatchBar';
import { Stepper } from './Panel';
import type { Names } from '../format';
import { entryScenes, gameSteps, throwKey, type Scene } from './playback';
import { jump, sceneOf, type Reel } from './reel';
import { useReel } from './useReel';
import { costText, decisionTitle, didText, gameScore, gradeName, ideaText, isRight, shortCost } from './verdict';
import { includes, WhoseChoice, type Whose } from './WhoseChoice';
import { sidesOf } from './words';

const GRADES: Record<Grade, { ink: string; back: string }> = {
  best: { ink: color.greenText, back: color.greenSoft },
  good: { ink: color.greenText, back: color.greenSoft },
  slip: { ink: color.ink, back: color.amber },
  mistake: { ink: color.coral, back: color.coralSoft },
  blunder: { ink: color.card, back: color.coral },
};

function Badge({ of: d }: { of: Decision }) {
  const { ink, back } = GRADES[d.grade];
  return (
    <View style={{ backgroundColor: back, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
      <T v="small" tone={ink}>{gradeName(d)}</T>
    </View>
  );
}

/** Every decision in a finished game, of both players: how good it was, what it was for, what was better, and why. */
export function Analysis({ view, match, me }: { view: MatchView; match: Match; me: string }) {
  const { you, theirName } = sidesOf(view, me);
  const names = useMemo<Names>(() => ({ you, them: theirName }), [you, theirName]);
  usePageTitle(`Analysis of your match against ${theirName}`);
  const games = useGames(view, match);
  const [choosing, setChoosing] = useState(false);
  // The next game may start meanwhile: this one stays.
  const [game, setGame] = useState(() => (match.results[match.game - 1] ? match.game : match.game - 1));
  const log = games.logOf(game);
  const { decisions: all, failed, share } = useAnalysis(view.code, match, game, log, names);
  const [whose, setWhose] = useState<Whose>('both');
  const decisions = useMemo(() => all?.filter((d) => includes(whose, d.by, you)) ?? null, [all, whose, you]);
  /** 0 is the summary. */
  const [at, setAt] = useState(0);
  const decision = decisions?.[at - 1] ?? null;
  const entry = decision && log ? log[decision.entry] : null;

  const { length } = match;
  const result = match.results[game - 1] ?? null;
  const steps = useMemo(() => gameSteps({ game, length, log: log ?? [], dice: null }, result, names), [game, length, log, result, names]);
  /** The board before the decision, then with what was done, or with what was better. */
  const ways = useMemo<Scene[][]>(() => {
    if (!decision || !entry) return [[{ ...steps.at(-1)!.at(-1)!, note: null }]];
    const before = steps[decision.entry].at(-1)!;
    const key = throwKey({ game }, decision.entry);
    const start: Scene = { ...before, dice: null, note: null, trail: undefined, ms: 500 };
    const way = (e: LogEntry | null) => [start, ...(e ? entryScenes(before, e, key, names) : [{ ...start, ms: 0 }])];
    return [way(decision.kind === 'roll' ? null : entry), way(decision.better)];
  }, [decision, entry, steps, game, names]);
  const [state, setReel] = useState<Reel>(jump(0));
  const reel = state.step < ways.length ? state : jump(0);
  useReel(ways, reel, setReel);
  const scene = sceneOf(ways, reel);

  const go = (to: number) => {
    setAt(to);
    setReel(jump(0));
  };
  // What was done happens on the board as soon as you get there.
  const [shown, setShown] = useState<Decision | null>(null);
  if (shown !== decision) {
    setShown(decision);
    if (decision) setReel({ step: 0, queue: ways[0], auto: false });
  }
  const watch = (step: number) => setReel({ step, queue: ways[step], auto: false });

  const size = useSizes(true);
  const height = size.wide ? size.board.height - size.bar : 2 * size.strip + size.actions + size.bottom;
  const last = decisions?.length ?? 0;
  const single = length === 1;

  const summary = () => {
    if (!log) {
      return <T dim style={{ textAlign: 'center' }}>{games.loading ? 'Loading the game' : games.problem?.message ?? 'There is no record of this game.'}</T>;
    }
    if (failed) return <T dim style={{ textAlign: 'center' }}>This game could not be analysed.</T>;
    if (!decisions) {
      return (
        <View style={{ gap: space.md, paddingTop: space.lg }}>
          <T v="strong" style={{ textAlign: 'center' }}>Going through the game</T>
          <View accessibilityRole="progressbar" accessibilityLabel="Going through the game" aria-valuenow={Math.round(share * 100)}
            style={{ height: 6, borderRadius: 3, backgroundColor: color.track, overflow: 'hidden' }}>
            <View style={{ width: `${share * 100}%`, height: 6, backgroundColor: color.ink }} />
          </View>
        </View>
      );
    }
    const wrong = decisions.filter((d) => !isRight(d));
    const score = (by: Color) => {
      const { title, detail } = gameScore(decisions, by, names, whose === 'both');
      return (
        <View key={by} style={{ flex: whose === 'both' ? 1 : undefined }}>
          <T v="strong" accessibilityRole="header">{title}</T>
          {detail && <T v="small" dim>{detail}</T>}
        </View>
      );
    };
    return (
      <View style={{ gap: space.md }}>
        <WhoseChoice label="Whose moves" value={whose} onChange={setWhose} them={theirName} />
        <View style={{ flexDirection: 'row', gap: space.lg }}>
          {[you, other(you)].filter((by) => includes(whose, by, you)).map(score)}
        </View>
        {wrong.length > 0 && (
          <Group title="Most costly first">
            {[...wrong].sort((a, b) => b.lost - a.lost).map((d) => {
              const title = decisionTitle(d, log[d.entry], names);
              const cost = shortCost(d, names);
              return (
                <Row key={decisions.indexOf(d)} title={title}
                  detail={`Turn ${d.entry + 1}. ${cost}`} accessibilityLabel={`${gradeName(d)}, ${title}, turn ${d.entry + 1}, ${cost}`}
                  right={<><Badge of={d} /><Icon name="chevron" size={18} tint={color.dim} /></>} onPress={() => go(decisions.indexOf(d) + 1)} />
              );
            })}
          </Group>
        )}
        <T v="small" dim>Worked out on this device. It is strong, but not perfect: small differences can be wrong.</T>
      </View>
    );
  };

  const verdict = (d: Decision, e: LogEntry) => {
    const { did, better } = didText(d, e, names);
    const cost = costText(d, names, length);
    const idea = ideaText(d);
    return (
      <View style={{ gap: 6 }} accessibilityLiveRegion="polite">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
          <Badge of={d} />
          <T v="small" dim>{e.type === 'turn' && d.kind === 'move' ? `Turn ${d.entry + 1}, ${e.dice[0]} and ${e.dice[1]}` : `Turn ${d.entry + 1}`}</T>
        </View>
        <View>
          <T v="strong">{did}</T>
          {cost && <T v="small">{cost}</T>}
        </View>
        {idea && <T v="small">{idea}</T>}
        {better && <T v="strong">{better}</T>}
        {d.why.map((line) => <T key={line} v="small" dim>{line}</T>)}
        <T v="small" dim>{d.situation}</T>
      </View>
    );
  };

  const showsPlayed = reel.step === 0 && !!decision?.better;
  return (
    <Frame size={size}
      bar={<MatchBar height={size.bar} title="Analysis" detail={[single ? null : `Game ${game}`, decision && `Decision ${at} of ${last}`].filter(Boolean).join('. ') || null}
        onBack={() => router.dismissTo(`/match/${view.code}`)} onMenu={games.latest > 1 && match.results.length > 1 ? () => setChoosing(true) : undefined} menuLabel="Choose a game" />}
      theirs={null}
      board={<Board {...size.board} position={scene.position} you={you} dice={scene.dice} cube={scene.cube} note={scene.note} trail={scene.trail} numbered />}
      below={(
        <View style={{ height, paddingBottom: size.bottom, paddingHorizontal: space.gutter }}>
          <ScrollView key={`${game}:${at}`} style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: size.compact ? space.sm : space.md }}>
            {decision && entry ? verdict(decision, entry) : summary()}
          </ScrollView>
          {last > 0 && (
            <View style={{ paddingVertical: size.compact ? 4 : space.sm }}>
              <Stepper compact={size.compact} back={{ label: at === 1 ? 'Summary' : 'Previous decision', disabled: at === 0, onPress: () => go(at - 1) }}
                main={decision ? { label: showsPlayed ? 'Show better' : decision.better ? 'Show played' : 'Show again', onPress: () => watch(showsPlayed ? 1 : 0) }
                  : { label: 'Step through', onPress: () => go(1) }}
                on={{ label: 'Next decision', disabled: at === last, onPress: () => go(at + 1) }} />
            </View>
          )}
        </View>
      )}>
      <ChooseGame games={games} match={match} names={names} game={game} visible={choosing} onClose={() => setChoosing(false)} none="No record" finished
        onChoose={(g) => { setGame(g); go(0); }} />
    </Frame>
  );
}

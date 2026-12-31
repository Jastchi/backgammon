import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { MatchView } from '../contract';
import { percent, plural } from '../format';
import type { Match } from '../match';
import { useCopy } from '../share';
import { board, color, space } from '../theme';
import { Button, Group, Retry, Row, Screen, T } from '../ui';
import { comparedWith, countDice, faceShare, rollTable, usualDoubles, usualPips, type DiceCount } from './odds';
import { FairCheck } from './FairCheck';
import { WhoseChoice, type Whose } from './WhoseChoice';
import { useGames } from './games';
import { sidesOf } from './words';

const FACES = ['Ones', 'Twos', 'Threes', 'Fours', 'Fives', 'Sixes'];
const FAIR = 1 / 6;
interface Player { name: string; dice: DiceCount; tint: string }

function Totals({ of: { name, dice } }: { of: Player }) {
  const { rolls, doubles, pips } = dice;
  if (!rolls) return <Group title={name}><Row title="No rolls yet" /></Group>;
  const average = pips / rolls;
  return (
    <Group title={`${name}, ${plural(rolls, 'roll')}`}>
      <Row title={plural(doubles, 'double')} detail={comparedWith(doubles, usualDoubles(rolls), String)} />
      <Row title={`${average.toFixed(1)} pips per roll`} detail={comparedWith(average, usualPips(rolls), (n) => n.toFixed(1))} />
    </Group>
  );
}

/** One line for each number, with a bar for each player and a mark at one in six. */
function Faces({ players }: { players: Player[] }) {
  const widest = Math.max(0.25, ...players.flatMap((p) => FACES.map((_, i) => faceShare(p.dice, i))));
  return (
    <Group title="How often each number came up">
      <View style={{ padding: space.lg, gap: space.md }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: space.xs }}>
          {players.map(({ name, tint }) => (
            <View key={tint} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: tint }} />
              <T v="small">{name}</T>
            </View>
          ))}
        </View>
        {FACES.map((face, i) => (
          <View key={face} accessible accessibilityRole="text" style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
            accessibilityLabel={`${face}: ${players.map((p) => `${p.name} ${p.dice.faces[i]}, ${percent(faceShare(p.dice, i))}`).join('; ')}`}>
            <T v="strong" tabular style={{ width: 16 }}>{i + 1}</T>
            <View style={{ flex: 1, gap: 2 }}>
              {players.map((p) => (
                <View key={p.tint} style={{ height: 14, justifyContent: 'center' }}>
                  <View style={{ width: `${(faceShare(p.dice, i) / widest) * 100}%`, height: 10, backgroundColor: p.tint, borderTopRightRadius: 4, borderBottomRightRadius: 4 }} />
                </View>
              ))}
              <View style={{ position: 'absolute', left: `${(FAIR / widest) * 100}%`, top: -2, bottom: -2, width: 2, marginLeft: -1, backgroundColor: color.dim }} />
            </View>
            <View>
              {players.map((p) => <T key={p.tint} v="small" dim tabular style={{ lineHeight: 18, textAlign: 'right', minWidth: 36 }}>{percent(faceShare(p.dice, i))}</T>)}
            </View>
          </View>
        ))}
        <T v="small" dim>The line is at one in six, where fair dice end up in the long run.</T>
      </View>
    </Group>
  );
}

const DICE = [1, 2, 3, 4, 5, 6];

/** Every throw there is, the first die across and the second one up: the darker a square, the more often it came up. */
function Throws({ players: [you, them] }: { players: [Player, Player] }) {
  const [whose, setWhose] = useState<Whose>('both');
  const shown = whose === 'both' ? [you, them] : whose === 'you' ? [you] : [them];
  const times = (first: number, second: number) => shown.reduce((sum, p) => sum + p.dice.pairs[first - 1][second - 1], 0);
  const rolls = shown.reduce((sum, p) => sum + p.dice.rolls, 0);
  // A throw that came up once or twice must not look like a lot.
  const most = Math.max(4, ...DICE.flatMap((a) => DICE.map((b) => times(a, b))));
  const axis = { width: 16, textAlign: 'center' } as const;
  return (
    <Group title="How often each throw came up">
      <View style={{ padding: space.lg, gap: space.md }}>
        <WhoseChoice label="Whose throws" value={whose} onChange={setWhose} them={them.name} />
        <View style={{ width: '100%', maxWidth: 320, alignSelf: 'center', gap: 2 }}>
          {DICE.toReversed().map((second) => {
            const came = DICE.filter((first) => times(first, second)).map((first) => `${first} and ${second}, ${times(first, second)}`);
            return (
              <View key={second} accessible accessibilityRole="text" style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
                accessibilityLabel={`Second die ${second}: ${came.join('; ') || 'none'}`}>
                <T v="small" dim tabular style={axis}>{second}</T>
                {DICE.map((first) => {
                  const n = times(first, second);
                  const depth = n / most;
                  return (
                    <View key={first} style={{ flex: 1, aspectRatio: 1, borderRadius: 4, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: color.paper }}>
                      <View style={{ position: 'absolute', inset: 0, backgroundColor: color.ink, opacity: depth }} />
                      {n > 0 && <T v="small" tabular tone={depth > 0.55 ? '#fff' : color.ink}>{n}</T>}
                    </View>
                  );
                })}
              </View>
            );
          })}
          <View aria-hidden style={{ flexDirection: 'row', gap: 2 }}>
            <View style={{ width: axis.width }} />
            {DICE.map((first) => <T key={first} v="small" dim tabular style={{ flex: 1, textAlign: 'center' }}>{first}</T>)}
          </View>
        </View>
        <T v="small" dim>First die across, second die up. Doubles run from the bottom left to the top right.</T>
        <T v="small" dim>{`Every square is equally likely. ${plural(rolls, 'roll')} ${rolls === 1 ? 'makes' : 'make'} about ${(rolls / 36).toFixed(1)} for each, so empty and dark squares are normal.`}</T>
      </View>
    </Group>
  );
}

/** How the dice fell in all games of a match so far, next to what fair dice usually do. */
export function DiceStats({ view, match, me }: { view: MatchView; match: Match; me: string }) {
  const { you, them, yourName, theirName } = sidesOf(view, me);
  const { copy, label } = useCopy('Copy rolls');
  const { latest, logOf, loading, problem, load } = useGames(view, match);
  const games = Array.from({ length: latest }, (_, i) => i + 1);
  const logs = games.map(logOf);
  const missing = games.filter((_, i) => !logs[i]);
  const count = countDice(logs.filter((log) => log !== null));
  const players: [Player, Player] = [
    { name: 'You', dice: count[you], tint: board.pointDark },
    { name: theirName, dice: count[them], tint: board.them.bottom },
  ];
  const body = () => {
    if (loading) return <T dim>Loading the games</T>;
    if (problem) return <Retry problem={problem.message} onRetry={load} />;
    return (
      <>
        {view.settings.fair && view.fair?.joiner && <FairCheck view={view} />}
        {players.map((p) => <Totals key={p.tint} of={p} />)}
        {players.some((p) => p.dice.rolls > 0) && (
          <>
            <Faces players={players} />
            <Throws players={players} />
          </>
        )}
        <View style={{ gap: space.sm }}>
          <T v="small" dim>“Usual” is where fair dice land about 19 times out of 20. Now and then they land outside it by chance alone.</T>
          <T v="small" dim>Doubles count four times. The opening roll of each game is left out, because it can never be a double.</T>
          {missing.length > 0 && <T v="small" dim>{`Not counted, because there is no record: ${missing.map((g) => `game ${g}`).join(', ')}.`}</T>}
        </View>
        {logs.some((log) => log?.length) && (
          <View style={{ gap: space.sm }}>
            <Button kind="quiet" label={label} onPress={() => void copy(rollTable(logs, you === 'w' ? { w: yourName, b: theirName } : { w: theirName, b: yourName }))} />
            <T v="small" dim>Copies every roll as a table, to count them yourself in a spreadsheet. Opening rolls are in it and marked.</T>
          </View>
        )}
      </>
    );
  };
  return (
    <Screen title="Dice" pageTitle={`Dice of your match against ${theirName}`} onBack={() => router.dismissTo(`/match/${view.code}`)}>
      <View style={{ gap: space.xl, paddingTop: space.sm }}>{body()}</View>
    </Screen>
  );
}

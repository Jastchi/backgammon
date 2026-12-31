// Rows for matches and people that several screens show.
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { BoardThumb } from './board/BoardThumb';
import type { MatchSummary, Person } from './contract';
import { ago, clockText, lengthText, resultText, scoreText, standingText } from './format';
import { PresencePill } from './PresencePill';
import { refreshHome, serverNow, useStore } from './store';
import { color, radius, space } from './theme';
import { Avatar, Button, Group, Retry, Row, T, Who } from './ui';
import type { useAction } from './useAction';

const open = (m: MatchSummary) => router.navigate(`/match/${m.code}`);
const against = (m: MatchSummary) => m.opponent?.name ?? 'Someone';
/** Untimed is the quiet default; only a clock is worth a line of its own. */
const details = (m: MatchSummary, between = '\n') => [standingText(m), m.settings.clock && clockText(m.settings.clock)].filter(Boolean).join(between);

/** The match that waits for you, with its board at full width. */
export function BoardCard({ match, width, height }: { match: MatchSummary; width: number; height: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Your move against ${against(match)}, ${details(match, ', ')}`} onPress={() => open(match)}
      style={({ pressed }) => ({ backgroundColor: pressed ? color.press : color.card, borderRadius: radius.card, overflow: 'hidden' })}>
      {match.position && <BoardThumb position={match.position} you={match.you} width={width} height={height} radius={0} />}
      <View style={{ paddingHorizontal: space.lg, paddingVertical: space.md }}>
        <Who name={against(match)} detail={details(match)} lines={2}>{match.opponent?.online && <PresencePill online />}</Who>
      </View>
    </Pressable>
  );
}

/** A match being played, with its board small. */
export function MatchRow({ match, title = against(match) }: { match: MatchSummary; title?: string }) {
  return (
    <Row title={title} detail={details(match)} note={<PresencePill {...match.opponent} />} onPress={() => open(match)}
      accessibilityLabel={`${match.yourMove ? 'Your move' : 'Their move'} against ${against(match)}, ${details(match, ', ')}`}
      left={match.position ? <BoardThumb position={match.position} you={match.you} width={76} radius={6} /> : <Avatar name={against(match)} />} />
  );
}

/** Finished matches: who, how it went, when. No score where someone resigned or lost on time: 0–0 would look like a mistake. */
export function Results({ title, matches, showName = true }: { title: string; matches: MatchSummary[]; showName?: boolean }) {
  if (!matches.length) return null;
  return (
    <Group title={title}>
      {matches.map((m) => (
        <Row key={m.code} onPress={() => open(m)}
          title={showName ? `${resultText(m)} against ${against(m)}` : resultText(m)}
          detail={`${m.won === null ? 'Dice could not be checked' : lengthText(m.settings.length)}, ${ago(m.updatedAt, serverNow())}`}
          right={Math.max(m.score.you, m.score.them) >= m.settings.length && m.settings.length > 1 && <T v="strong" tabular tone={m.won ? color.ink : color.dim}>{scoreText(m.score)}</T>} />
      ))}
    </Group>
  );
}

/** Why there is nothing to show yet, on every screen that shows home data; nothing while it loads or once it is there. */
export function HomeProblem() {
  const problem = useStore((s) => (s.home ? null : s.homeError));
  return <Retry problem={problem} onRetry={() => void refreshHome()} />;
}

/** Which answer to `id` is on its way, for a list of questions that share one request at a time. */
export const answerTo = (id: string, { busy }: Pick<ReturnType<typeof useAction>, 'busy'>) => (['yes', 'no'] as const).find((a) => busy === `${a} ${id}`) ?? null;

/** Somebody asks something of you: who, what, and two answers. */
export function Question({ person, detail, yes, no, onYes, onNo, busy }: {
  person: Person; detail: ReactNode; yes: string; no: string; onYes: () => void; onNo: () => void; busy?: 'yes' | 'no' | null;
}) {
  return (
    <View style={{ padding: space.lg, gap: space.md }}>
      <Who name={person.name} detail={detail} />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button small kind="quiet" label={no} accessibilityLabel={`${no} ${person.name}`} onPress={onNo} busy={busy === 'no'} disabled={busy === 'yes'} style={{ flex: 1 }} />
        <Button small label={yes} accessibilityLabel={`${yes} ${person.name}`} onPress={onYes} busy={busy === 'yes'} disabled={busy === 'no'} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

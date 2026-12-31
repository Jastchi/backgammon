import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { api } from '../../api';
import { recordText } from '../../format';
import { HomeProblem, MatchRow, Results } from '../../lists';
import { between } from '../../matches';
import { goBack } from '../../nav';
import { PresencePill } from '../../PresencePill';
import { refreshHome, useStore } from '../../store';
import { color, space } from '../../theme';
import { Avatar, Button, Confirm, Group, Problem, Retry, Row, Screen, T, TextButton } from '../../ui';
import { useAction, useLoad } from '../../useAction';
import { useBefriend } from '../../useBefriend';

/** You and one other player, friend or not: every match between you. */
export default function PlayerPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const home = useStore((s) => s.home);
  const { data: history, problem, load } = useLoad(useCallback(() => api.history(id), [id]));
  const [removing, setRemoving] = useState(false);
  const { busy, error, run } = useAction();

  const friend = home?.friends.find((f) => f.id === id);
  const { active, finished, record: counted, opponent } = between(id, home?.matches ?? [], history?.matches ?? []);
  const record = friend?.record ?? (history && counted);
  const them = friend ?? history?.person ?? opponent;
  const befriend = useBefriend(history && !history.gone ? history.person : null);

  const refresh = async () => { load(); await refreshHome(); };
  const failed = <Retry problem={problem?.message} onRetry={load} />;
  if (!home || !them) return <Screen title="Player" onBack={goBack}>{home ? failed : <HomeProblem />}</Screen>;

  const remove = async () => {
    if (await run(async () => { await api.removeFriend(id); await refreshHome(); })) setRemoving(false);
  };
  return (
    <Screen pageTitle={them.name} onBack={goBack} onRefresh={refresh}
      footer={friend && <Button label="Play" onPress={() => router.navigate({ pathname: '/new', params: { friend: id } })} />}>
      <View style={{ gap: space.xl }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
          <Avatar name={them.name} size={64} online={friend?.online} />
          <View style={{ flex: 1 }}>
            <T v="title" accessibilityRole="header" numberOfLines={1}>{them.name}</T>
            <PresencePill {...(friend ?? active[0]?.opponent)} />
          </View>
        </View>
        {record && <T v={record.won + record.lost ? 'display' : 'body'} dim={!(record.won + record.lost)} tabular>{recordText(record, them.name)}</T>}
        {befriend.row && (
          <View accessibilityLiveRegion="polite" style={{ gap: space.sm }}>
            <Problem>{befriend.error}</Problem>
            <Group><Row {...befriend.row} /></Group>
          </View>
        )}
        {active.length > 0 && <Group title="Being played">{active.map((m) => <MatchRow key={m.code} match={m} title={m.yourMove ? 'Your move' : `Waiting for ${them.name}`} />)}</Group>}
        <Results title="Finished" matches={finished} showName={false} />
        {failed}
        {friend && <TextButton label="Remove friend" tone={color.coral} onPress={() => setRemoving(true)} style={{ alignSelf: 'flex-start' }} />}
      </View>
      <Confirm visible={removing} onClose={() => setRemoving(false)} title={`Remove ${them.name}?`}
        body="You can no longer challenge each other directly. Matches you are playing go on. You also get a new friend link, and the old one stops working for everyone."
        action="Remove friend" onConfirm={() => void remove()} busy={!!busy} error={error} />
    </Screen>
  );
}

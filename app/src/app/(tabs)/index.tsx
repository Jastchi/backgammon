import { router } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { api } from '../../api';
import { BoardThumb } from '../../board/BoardThumb';
import type { MatchSummary } from '../../contract';
import { NotificationsOffer } from '../../NotificationSettings';
import { SecureGroup } from '../../account/PasskeySheet';
import * as fairDevice from '../../fair-dice';
import { invitePath, settingsText } from '../../format';
import { InstallGroup } from '../../InstallGroup';
import { answerTo, BoardCard, HomeProblem, MatchRow, Question, Results } from '../../lists';
import { latestFirst } from '../../matches';
import { startPosition } from '../../rules';
import { receive, refreshHome, useStore } from '../../store';
import { maxColumn, radius, space } from '../../theme';
import { Avatar, Button, Field, Group, Icon, Problem, Row, Screen, Sheet, T, TextButton } from '../../ui';
import { useAction, useIfHere } from '../../useAction';

const opening = startPosition();

export default function Play() {
  const home = useStore((s) => s.home);
  const [asking, setAsking] = useState(false);
  const request = useAction();
  const { error, run } = request;
  const ifHere = useIfHere();
  const window = useWindowDimensions();
  const width = Math.min(window.width, maxColumn) - 2 * space.gutter;
  // Flatter where the window is low, as on a phone turned sideways, so that more than the board is in sight.
  const height = Math.min(width * 0.94, Math.max(180, window.height * 0.5));

  const matches = home?.matches ?? [];
  const pick = (f: (m: MatchSummary) => boolean) => latestFirst(matches.filter(f));
  const active = (m: MatchSummary) => m.status === 'active';
  // Whoever has waited longest comes first.
  const yours = pick((m) => active(m) && m.yourMove).reverse();
  const theirs = pick((m) => active(m) && !m.yourMove);
  const incoming = pick((m) => m.status === 'open' && m.incoming);
  const invites = pick((m) => m.status === 'open' && !m.incoming);
  const finished = pick((m) => m.status === 'finished');
  const [first, ...rest] = yours;

  const accept = (code: string) => run(async () => {
    receive(await fairDevice.join(code, undefined, null));
    ifHere(() => router.navigate(`/match/${code}`));
  }, `yes ${code}`);
  const decline = (code: string) => run(async () => { await api.decline(code); await refreshHome(); }, `no ${code}`);

  return (
    <Screen large title={yours.length ? 'Your move' : 'Backgammon'} pageTitle={yours.length ? 'Your move' : 'Play'} onRefresh={refreshHome}
      right={<TextButton label="Enter code" onPress={() => setAsking(true)} />}
      footer={<Button label="Play" onPress={() => router.navigate('/new')} />}>
      <HomeProblem />
      {home && (
        <View style={{ gap: space.xl }}>
          <Problem>{error}</Problem>
          {first && (
            <View style={{ gap: space.md }}>
              <BoardCard match={first} width={width} height={height} />
              {rest.length > 0 && <Group>{rest.map((m) => <MatchRow key={m.code} match={m} />)}</Group>}
            </View>
          )}
          {incoming.length > 0 && (
            <Group title={incoming.length === 1 ? 'Challenge' : 'Challenges'}>
              {incoming.map((m) => (
                <Question key={m.code} person={m.opponent ?? { id: '', name: 'Someone' }} detail={settingsText(m.settings)} busy={answerTo(m.code, request)}
                  yes={m.settings.fair ? 'Open' : 'Accept'} onYes={() => (m.settings.fair ? router.navigate(`/j/${m.code}`) : void accept(m.code))} no="Decline" onNo={() => void decline(m.code)} />
              ))}
            </Group>
          )}
          {incoming.filter((m) => !m.settings.fair).map((m) => (
            <TextButton key={m.code} label={m.opponent ? `Add fair dice to ${m.opponent.name}’s challenge` : 'Add fair dice to this challenge'}
              onPress={() => router.navigate(`/j/${m.code}`)} />
          ))}
          {!matches.length && (
            <View style={{ gap: space.lg }}>
              <BoardThumb position={opening} you="w" width={width} height={height} radius={radius.card} />
              <T dim>Press Play to set up a match, then send the link to a friend.</T>
            </View>
          )}
          {theirs.length > 0 && <Group title="Waiting for them">{theirs.map((m) => <MatchRow key={m.code} match={m} />)}</Group>}
          {invites.length > 0 && (
            <Group title="Not joined yet">
              {invites.map((m) => (
                <Row key={m.code} title={m.opponent?.name ?? 'Invite link'} detail={settingsText(m.settings)} onPress={() => router.navigate(`/match/${m.code}`)}
                  left={m.opponent ? <Avatar name={m.opponent.name} /> : <View style={{ width: 44, alignItems: 'center' }}><Icon name="link" /></View>} />
              ))}
            </Group>
          )}
          <NotificationsOffer />
          <SecureGroup />
          <InstallGroup />
          <Results title="Recent" matches={finished.slice(0, 5)} />
        </View>
      )}
      <EnterCode visible={asking} onClose={() => setAsking(false)} />
    </Screen>
  );
}

function EnterCode({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const close = () => { setText(''); setError(null); onClose(); };
  const go = () => {
    const path = invitePath(text.trim());
    if (!path) return setError('A match code has 6 characters. You can also paste the whole link.');
    close();
    router.navigate(path);
  };
  return (
    <Sheet visible={visible} onClose={close} title="Enter code">
      <T dim>Ask your friend for the code of their invite.</T>
      <Field label="Match code or link" placeholder="K7M2PQ" value={text} onChangeText={(v) => { setText(v); setError(null); }} error={error}
        autoCapitalize="characters" autoComplete="off" autoFocus returnKeyType="go" onSubmitEditing={go} />
      <Button label="Continue" onPress={go} />
    </Sheet>
  );
}

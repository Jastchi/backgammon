import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../../api';
import { byPresence, isName, NAME_RULE, presenceText, recordText } from '../../format';
import { answerTo, HomeProblem, Question } from '../../lists';
import { PresencePill } from '../../PresencePill';
import { friendLink, useShareLink } from '../../share';
import { refreshHome, serverNow, useStore } from '../../store';
import { color, space } from '../../theme';
import { Avatar, Button, Field, Group, Problem, Row, Screen, Sheet, T, TextButton } from '../../ui';
import { useAction } from '../../useAction';

export default function Friends() {
  const home = useStore((s) => s.home);
  const [adding, setAdding] = useState(false);
  const request = useAction();
  const { busy, error, run } = request;
  const answer = (id: string, yes: boolean) => run(async () => {
    await (yes ? api.acceptFriend(id) : api.removeFriend(id));
    await refreshHome();
  }, `${yes ? 'yes' : 'no'} ${id}`);
  const nobody = home && !home.friends.length && !home.requests.length && !home.requested.length;

  return (
    <Screen large title="Friends" onRefresh={refreshHome} footer={<Button label="Add friend" onPress={() => setAdding(true)} />}>
      <HomeProblem />
      {home && (
        <View style={{ gap: space.xl }}>
          <Problem>{error}</Problem>
          {nobody && <T dim>Add a friend to challenge them without sending a link each time, and to keep a record between you.</T>}
          {home.requests.length > 0 && (
            <Group title={home.requests.length === 1 ? 'Friend request' : 'Friend requests'}>
              {home.requests.map((p) => (
                <Question key={p.id} person={p} detail="Wants to be your friend" busy={answerTo(p.id, request)}
                  yes="Accept" onYes={() => void answer(p.id, true)} no="Ignore" onNo={() => void answer(p.id, false)} />
              ))}
            </Group>
          )}
          {home.friends.length > 0 && (
            <Group>
              {[...home.friends].sort(byPresence).map((f) => (
                <Row key={f.id} title={f.name} detail={recordText(f.record, f.name)} note={<PresencePill {...f} />} onPress={() => router.navigate(`/player/${f.id}`)}
                  accessibilityLabel={[f.name, presenceText(f, serverNow()), recordText(f.record, f.name)].filter(Boolean).join(', ')}
                  left={<Avatar name={f.name} online={f.online} />} />
              ))}
            </Group>
          )}
          {home.requested.length > 0 && (
            <Group title="Waiting for an answer">
              {home.requested.map((p) => (
                <Row key={p.id} title={p.name} left={<Avatar name={p.name} />}
                  right={<TextButton label="Withdraw" accessibilityLabel={`Withdraw the request to ${p.name}`} tone={color.dim} disabled={!!busy} onPress={() => void answer(p.id, false)} />} />
              ))}
            </Group>
          )}
        </View>
      )}
      {home && <AddFriend visible={adding} onClose={() => setAdding(false)} friendCode={home.me.friendCode} />}
    </Screen>
  );
}

function AddFriend({ visible, onClose, friendCode }: { visible: boolean; onClose: () => void; friendCode: string }) {
  const [name, setName] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const { busy, error, run, clear } = useAction();
  const link = useShareLink('Add me on Backgammon:', friendLink(friendCode));
  const close = () => { setName(''); setHint(null); clear(); onClose(); };
  const send = async () => {
    if (!isName(name.trim())) return setHint(NAME_RULE);
    if (await run(async () => { await api.addFriend(name.trim()); await refreshHome(); })) close();
  };
  return (
    <Sheet visible={visible} onClose={close} title="Add friend">
      <Field label="Friend’s name" placeholder="Their name in the app" value={name} onChangeText={(v) => { setName(v); setHint(null); clear(); }} error={hint ?? error}
        maxLength={16} autoComplete="off" returnKeyType="send" onSubmitEditing={() => void send()} />
      <Button label="Send request" onPress={() => void send()} busy={!!busy} />
      <T dim style={{ marginTop: space.md }}>Not here yet? Send your personal link. Whoever opens it becomes your friend.</T>
      <Button kind="quiet" label={link.label} onPress={() => void link.share()} />
    </Sheet>
  );
}

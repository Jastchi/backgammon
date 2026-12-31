import { useState } from 'react';
import { View } from 'react-native';
import { DeleteSheet } from '../../account/DeleteSheet';
import { api } from '../../api';
import { InstallGroup } from '../../InstallGroup';
import { NotificationSettings } from '../../NotificationSettings';
import { canUsePasskeys } from '../../account/passkey';
import { PasskeySheet } from '../../account/PasskeySheet';
import { HomeProblem, Results } from '../../lists';
import { latestFirst } from '../../matches';
import { SignInCodeSheet } from '../../account/SignInCodeSheet';
import { SignOutSheet } from '../../account/SignOutSheet';
import { refreshHome, useStore } from '../../store';
import { color, space } from '../../theme';
import { Avatar, Confirm, Group, Row, Screen, T } from '../../ui';
import { useAction } from '../../useAction';

type Open = 'passkey' | 'code' | 'link' | 'others' | 'out' | 'delete' | null;

export default function Profile() {
  const home = useStore((s) => s.home);
  const [open, setOpen] = useState<Open>(null);
  const { busy, error, run, clear } = useAction();
  const show = (next: Open) => { clear(); setOpen(next); };
  if (!home) {
    return (
      <Screen large title="Profile"><HomeProblem /></Screen>
    );
  }
  const { me } = home;
  const { played, won, gammons } = me.stats;
  const renewLink = async () => { if (await run(async () => { await api.newFriendCode(); await refreshHome(); })) show(null); };
  const signOutOthers = async () => { if (await run(() => api.signOutOthers())) show(null); };

  return (
    <Screen large title={me.name} pageTitle="Profile" onRefresh={refreshHome} right={<Avatar name={me.name} size={56} you />}>
      <View style={{ gap: space.xl }}>
        {played ? (
          <View style={{ gap: space.xs }}>
            <T v="title" tabular>{won} won, {played - won} lost</T>
            {gammons > 0 && <T dim>{gammons === 1 ? 'One game won as a gammon' : `${gammons} games won as a gammon`}</T>}
          </View>
        ) : <T dim>Your results show up here after your first match.</T>}
        <Results title="Recent matches" matches={latestFirst(home.matches.filter((m) => m.status === 'finished')).slice(0, 5)} />
        <NotificationSettings />
        <InstallGroup />
        <Group title="Account">
          {canUsePasskeys && <Row title="Passkey" detail={me.hasPasskey ? 'Signs you in on your other devices' : 'Not set up yet'} onPress={() => show('passkey')} />}
          <Row title="Sign-in code" onPress={() => show('code')} />
          <Row title="New friend link" onPress={() => show('link')} />
          <Row title="Sign out other devices" onPress={() => show('others')} />
          <Row title="Sign out" onPress={() => show('out')} />
          <Row title="Delete account" tone={color.coral} onPress={() => show('delete')} />
        </Group>
      </View>

      <SignInCodeSheet visible={open === 'code'} onClose={() => show(null)} />
      <PasskeySheet visible={open === 'passkey'} onClose={() => show(null)} />
      <Confirm visible={open === 'link'} onClose={() => show(null)} title="Make a new friend link?"
        body="The link you have sent so far stops working. Your friends stay your friends."
        action="Make new link" onConfirm={() => void renewLink()} busy={!!busy} error={error} />
      <Confirm visible={open === 'others'} onClose={() => show(null)} title="Sign out your other devices?"
        body={`Only this device stays signed in.${me.hasSignInCode ? ' If somebody else may know your sign-in code, create a new one too.' : ''}${me.hasPasskey ? ' Passkeys keep working. Look under Passkey for any that you did not add.' : ''}`}
        action="Sign out other devices" onConfirm={() => void signOutOthers()} busy={!!busy} error={error} />
      <SignOutSheet visible={open === 'out'} onClose={() => show(null)} me={me} secure={show} />
      <DeleteSheet visible={open === 'delete'} onClose={() => show(null)} />
    </Screen>
  );
}

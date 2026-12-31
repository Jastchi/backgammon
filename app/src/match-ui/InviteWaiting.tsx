import { View } from 'react-native';
import { api } from '../api';
import type { MatchView } from '../contract';
import { goHome } from '../nav';
import { receive } from '../store';
import { matchLink, useShareLink } from '../share';
import { color, font, space } from '../theme';
import { Avatar, Button, Problem, Screen, T, TextButton } from '../ui';
import { useAction, useIfHere } from '../useAction';
import { MatchTerms } from './MatchTerms';

/** Your own match that nobody has joined yet. */
export function InviteWaiting({ view }: { view: MatchView }) {
  const { busy, error, run } = useAction();
  const ifHere = useIfHere();
  const { share, label } = useShareLink('Play backgammon with me.', matchLink(view.code));
  const friend = view.invited;
  const cancel = () => void run(async () => { receive(await api.cancel(view.code)); ifHere(goHome); });
  const settings = <MatchTerms settings={view.settings} />;
  const withdraw = <TextButton label={friend ? 'Cancel challenge' : 'Cancel invite'} tone={color.coral} disabled={!!busy} onPress={cancel} />;
  if (friend) {
    return (
      <Screen pageTitle={`Waiting for ${friend.name}`} onBack={goHome} footer={<><Problem>{error}</Problem>{withdraw}</>}>
        <View style={{ flex: 1, justifyContent: 'center', gap: space.xl }}>
          <Avatar name={friend.name} size={72} />
          <View style={{ gap: space.sm }}>
            <T v="display" accessibilityRole="header">Waiting for {friend.name} to accept</T>
            <T dim>You can leave this screen. The match shows up under Play as soon as it starts.</T>
          </View>
          {settings}
        </View>
      </Screen>
    );
  }
  return (
    <Screen pageTitle="Invite a friend" onBack={goHome} footer={<><Problem>{error}</Problem><Button label={label} onPress={() => void share()} />{withdraw}</>}>
      <View style={{ flex: 1, justifyContent: 'center', gap: space.xl }}>
        <View style={{ gap: space.sm }}>
          <T v="display" accessibilityRole="header">Invite a friend</T>
          <T dim>Send them the link, or tell them this code. The match starts when they join.</T>
        </View>
        <T selectable accessibilityLabel={`Code ${[...view.code].join(' ')}`} maxFontSizeMultiplier={1.1} numberOfLines={1} adjustsFontSizeToFit
          style={{ fontFamily: font.bold, fontSize: 52, lineHeight: 60, letterSpacing: 6 }}>{view.code}</T>
        {settings}
      </View>
    </Screen>
  );
}

import { View } from 'react-native';
import { turnOff, turnOn, useNotifications } from './notifications';
import { space } from './theme';
import { Group, Problem, Row, Toggle } from './ui';
import { useAction } from './useAction';

const WHAT = 'When it’s your turn, or a friend wants something from you';

/** For the first screen: only for people who have never been asked. */
export function NotificationsOffer() {
  const state = useNotifications();
  const { error, run } = useAction();
  if (state !== 'new') return null;
  return (
    <View style={{ gap: space.sm }}>
      <Group><Row title="Turn on notifications" detail={WHAT} onPress={() => void run(turnOn)} /></Group>
      <Problem>{error}</Problem>
    </View>
  );
}

export function NotificationSettings() {
  const state = useNotifications();
  const { busy, error, run } = useAction();
  if (!state) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Group title="Notifications">
        {state === 'blocked' ? <Row title="Notifications are blocked" detail="Allow them for Backgammon in the settings of your phone or browser" /> : (
          <View style={{ paddingHorizontal: space.lg, paddingVertical: space.md }}>
            <Toggle label="Notify me" detail={busy === 'on' ? 'Turning on. This can take a moment.' : WHAT} value={state === 'on'} onChange={(v) => void run(v ? turnOn : turnOff, v ? 'on' : 'off')} />
          </View>
        )}
      </Group>
      <Problem>{error}</Problem>
    </View>
  );
}

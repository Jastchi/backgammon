import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { takingOffText } from '../format';
import { useNotifications } from '../notifications';
import { space } from '../theme';
import { Button, Sheet, T, Toggle } from '../ui';
import { Help } from './Help';

const KEY = 'backgammon.takeoff.explained';
/** Whether the explanation was open on this device before. */
let explained = false;

/**
 * Stands beside your name. The explanation opens from the "?", and by itself before it is switched on for the first
 * time, because that can play a roll at once. Beside a `clock` there is no room for the "?".
 */
export function TakingOffSwitch({ value, onChange, fair, clock, compact, busy, laidOut }: {
  value: boolean; onChange: (on: boolean) => void; fair: boolean; clock: boolean; compact: boolean; busy: boolean;
  /** You have begun to play the roll by hand. Switching on now would throw that away. */
  laidOut: boolean;
}) {
  const [sheet, setSheet] = useState<'help' | 'ask' | null>(null);
  const notified = useNotifications() === 'on';
  const blocked = laidOut && !value;
  const short = clock || compact;
  useEffect(() => { AsyncStorage.getItem(KEY).then((seen) => { if (seen) explained = true; }, () => {}); }, []);
  const open = (why: 'help' | 'ask') => {
    explained = true;
    void AsyncStorage.setItem(KEY, '1').catch(() => {});
    setSheet(why);
  };
  const close = () => setSheet(null);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
      {!clock && <Help faint label="What “Keep taking off” does" open={sheet !== null} onPress={() => open('help')} />}
      <View style={{ opacity: blocked ? 0.35 : 1 }}>
        <Toggle small stacked={clock} disabled={busy || blocked} label={short ? 'Take off' : 'Keep taking off'} accessibilityLabel={short ? 'Take off whenever every die can' : undefined}
          value={value} onChange={(on) => (on && !explained ? open('ask') : onChange(on))} />
      </View>
      <Sheet visible={sheet !== null} onClose={close} title="Keep taking off">
        {takingOffText(fair, notified).map((line) => <T key={line} dim>{line}</T>)}
        {sheet === 'ask' ? (
          <>
            <Button label="Switch on" disabled={busy || blocked} onPress={() => { close(); onChange(true); }} style={{ marginTop: space.sm }} />
            <Button kind="quiet" label="Not now" onPress={close} />
          </>
        ) : <Button label="Got it" onPress={close} style={{ marginTop: space.sm }} />}
      </Sheet>
    </View>
  );
}

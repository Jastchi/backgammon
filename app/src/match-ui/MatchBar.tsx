import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useStore } from '../store';
import { space } from '../theme';
import { IconButton, T } from '../ui';

/** Only after a moment: the first connection and brief drops are nobody's concern. */
function useOffline() {
  const connected = useStore((s) => s.connected);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setOffline(!connected), connected ? 0 : 2500);
    return () => clearTimeout(t);
  }, [connected]);
  return offline;
}

export function MatchBar({ title, detail, onBack, onMenu, menuLabel = 'Match options', onReplay, height }: {
  title: string; detail?: string | null; onBack: () => void; onMenu?: () => void; menuLabel?: string; onReplay?: () => void; height: number;
}) {
  const offline = useOffline();
  const line = offline ? 'Reconnecting' : detail;
  return (
    <View style={{ height, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm }}>
      <IconButton name="back" label="Back" onPress={onBack} />
      <View style={{ flex: 1, alignItems: 'center' }}>
        <T v="strong" accessibilityRole="header" numberOfLines={1}>{title}</T>
        {!!line && <T v="small" dim numberOfLines={1} accessibilityLiveRegion="polite" style={{ lineHeight: 17 }}>{line}</T>}
      </View>
      {onReplay && <IconButton name="replay" label="Replay" onPress={onReplay} />}
      {onMenu ? <IconButton name="more" label={menuLabel} onPress={onMenu} /> : <View style={{ width: 44 }} />}
    </View>
  );
}

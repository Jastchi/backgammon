import { View } from 'react-native';
import type { Presence } from './contract';
import { presenceText } from './format';
import { color } from './theme';
import { T } from './ui';
import { useServerNow } from './useServerNow';

/** "Online" or "Last online 5 min ago"; nothing for someone who was never here. `short` where there is little room, `bare` (a dot, only when online) where there is none. */
export function PresencePill({ online, lastSeen, short, bare }: Partial<Presence> & { short?: boolean; bare?: boolean }) {
  const now = useServerNow(!online, 30_000);
  const text = presenceText({ online: !!online, lastSeen: lastSeen ?? null }, now, short);
  if (!text) return null;
  const dot = <View accessible={bare} accessibilityLabel={bare ? 'Online' : undefined} style={{ width: 7, height: 7, borderRadius: 4, alignSelf: 'center', backgroundColor: color.green }} />;
  if (bare) return online ? dot : null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', flexShrink: 1, gap: 5, paddingHorizontal: 8, borderRadius: 10, backgroundColor: online ? color.greenSoft : color.press }}>
      {online && dot}
      <T v="small" numberOfLines={1} maxFontSizeMultiplier={1.4} tone={online ? color.greenText : color.dimText} style={{ flexShrink: 1 }}>{text}</T>
    </View>
  );
}

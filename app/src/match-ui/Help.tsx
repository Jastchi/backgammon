import { Pressable, useWindowDimensions, View } from 'react-native';
import { color } from '../theme';
import { T } from '../ui';

/** A small round "?" that opens and closes an explanation; the caller shows the text where there is room. `faint`: smaller and paler, where it must not compete. */
export function Help({ label, open, onPress, faint }: { label: string; open: boolean; onPress: () => void; faint?: boolean }) {
  const { fontScale } = useWindowDimensions();
  const size = faint ? 18 * Math.min(1.3, Math.max(1, fontScale)) : 28;
  return (
    // The faint one keeps a larger area to tap than it shows, but not towards what stands to its right.
    <Pressable accessibilityRole="button" accessibilityLabel={label} aria-expanded={open} onPress={onPress} hitSlop={faint ? { left: 10, top: 10, bottom: 10 } : 10} style={faint && { padding: 8 }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: faint ? 1 : 1.5, borderColor: open ? color.ink : faint ? color.dim : color.line, alignItems: 'center', justifyContent: 'center' }}>
        <T v="small" tone={faint ? color.dim : undefined} maxFontSizeMultiplier={1.3} style={faint && { fontSize: 11, lineHeight: 14 }}>?</T>
      </View>
    </Pressable>
  );
}

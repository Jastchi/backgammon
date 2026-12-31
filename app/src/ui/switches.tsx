import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { haptic } from '../haptics';
import { color, radius, space } from '../theme';
import { ease } from './motion';
import { T } from './text';

/** A setting that is on or off; the whole line can be tapped. `small`: only as wide as it needs to be, to stand beside something else; `stacked`: with the label under it. */
export function Toggle({ label, detail, value, onChange, small, stacked, disabled, accessibilityLabel = label }: {
  label: string; detail?: string; value: boolean; onChange: (v: boolean) => void; small?: boolean; stacked?: boolean; disabled?: boolean; accessibilityLabel?: string;
}) {
  const [width, height, knob, pad] = small ? [36, 22, 18, 2] : [52, 32, 26, 3];
  const at = useAnimatedStyle(() => ({ transform: [{ translateX: withTiming(value ? width - knob - 2 * pad : 0, { duration: 160, easing: ease }) }] }), [value, width, knob, pad]);
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={accessibilityLabel} aria-checked={value} disabled={disabled} onPress={() => { haptic('tick'); onChange(!value); }}
      style={{ minHeight: 44, flexDirection: stacked ? 'column-reverse' : 'row', alignItems: 'center', justifyContent: stacked ? 'center' : undefined, gap: stacked ? 2 : small ? space.sm : space.md }}>
      <View style={!small && { flex: 1 }}>
        <T v={small ? 'small' : undefined} numberOfLines={small ? 1 : undefined} maxFontSizeMultiplier={stacked ? 1.2 : 1.4} style={stacked && { fontSize: 11, lineHeight: 14 }}>{label}</T>
        {detail && <T v="small" dim>{detail}</T>}
      </View>
      {/* The small one stands on paper, where the empty track alone would hardly be seen. */}
      <View style={{ width, height, borderRadius: height / 2, padding: small ? pad - 1 : pad, borderWidth: small ? 1 : 0, borderColor: value ? color.ink : color.dim, backgroundColor: value ? color.ink : color.track }}>
        <Animated.View style={[{ width: knob, height: knob, borderRadius: knob / 2, backgroundColor: color.card }, at]} />
      </View>
    </Pressable>
  );
}

/** One of a few, all of them in sight. */
export function Choice<V extends string>({ label, options, value, onChange }: { label: string; options: [value: V, name: string][]; value: V; onChange: (v: V) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', backgroundColor: color.track, borderRadius: radius.control, padding: 3 }}>
      {options.map(([v, name]) => (
        <Pressable key={v} accessibilityRole="radio" accessibilityLabel={name} aria-checked={v === value} onPress={() => onChange(v)}
          style={{ flex: 1, minHeight: 40, paddingHorizontal: space.sm, justifyContent: 'center', borderRadius: radius.control - 3, backgroundColor: v === value ? color.card : 'transparent' }}>
          <T v="small" numberOfLines={1} tone={v === value ? color.ink : color.dim} style={{ textAlign: 'center' }}>{name}</T>
        </Pressable>
      ))}
    </View>
  );
}

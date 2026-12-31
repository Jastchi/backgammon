import type { ReactNode } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import { color, radius, space } from '../theme';
import { T } from './text';

/** White card holding rows separated by hairlines. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const rows = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean);
  return (
    <View style={{ gap: space.sm }}>
      {title && <T v="small" dim accessibilityRole="header">{title}</T>}
      <View style={{ backgroundColor: color.card, borderRadius: radius.card, overflow: 'hidden' }}>
        {rows.map((row, i) => (
          <View key={i} style={i > 0 && { borderTopWidth: 1, borderTopColor: color.line }}>{row}</View>
        ))}
      </View>
    </View>
  );
}
export function Row({ left, title, detail, note, right, onPress, tone, accessibilityLabel }: {
  left?: ReactNode; title: string; detail?: string; note?: ReactNode; right?: ReactNode; onPress?: () => void; tone?: string; accessibilityLabel?: string;
}) {
  const body = (
    <>
      {left}
      <View style={{ flex: 1 }}>
        {/* One line, unless the title breaks its own, like a check code. */}
        <T v="strong" tone={tone} numberOfLines={title.split('\n').length}>{title}</T>
        {detail && <T v="small" dim numberOfLines={2}>{detail}</T>}
        {note && <View style={{ paddingTop: space.xs }}>{note}</View>}
      </View>
      {right}
    </>
  );
  const box: ViewStyle = { minHeight: 60, paddingVertical: space.md, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md };
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? (detail ? `${title}, ${detail}` : title)} onPress={onPress}
      style={({ pressed }) => [box, pressed && { backgroundColor: color.press }]}>{body}</Pressable>
  ) : <View style={box}>{body}</View>;
}

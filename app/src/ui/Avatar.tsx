import { Text, View } from 'react-native';
import { board, color, font } from '../theme';

const ivory = [board.you.bottom, color.ink];
const discs = [[board.pointDark, '#fff'], [board.them.bottom, '#fff'], [board.pointLight, '#fff'], ['#B4C2CD', color.ink]];
/** A person, drawn as a checker with their initial. You are ivory, as on the board. */
export function Avatar({ name, size = 44, online, you }: { name: string; size?: number; online?: boolean; you?: boolean }) {
  const hash = [...name].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);
  const [bg, fg] = you ? ivory : discs[(hash >>> 8) % discs.length];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', inset: size * 0.1, borderRadius: size, borderWidth: 1, borderColor: fg, opacity: 0.28 }} />
      <Text allowFontScaling={false} aria-hidden style={{ fontFamily: font.semibold, fontSize: size * 0.4, color: fg }}>{name[0]?.toUpperCase()}</Text>
      {online && <View accessibilityLabel="Online" style={{ position: 'absolute', right: -1, bottom: -1, width: size * 0.3, height: size * 0.3, borderRadius: size, backgroundColor: color.green, borderWidth: 2, borderColor: color.card }} />}
    </View>
  );
}

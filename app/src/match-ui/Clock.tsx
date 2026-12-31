import { View } from 'react-native';
import { actor, timeLeft, type Match } from '../match';
import type { Color } from '../rules';
import { color } from '../theme';
import { T } from '../ui';
import { useServerNow } from '../useServerNow';
import { clockFace } from './words';

/** The number that is running, large; what comes after it, small. */
export function Clock({ match, of, name, compact }: { match: Match; of: Color; name: string; compact?: boolean }) {
  const running = actor(match) === of;
  const now = useServerNow(running);
  const left = timeLeft(match, of, now);
  if (!left || !match.clock) return null;
  const { perMove, bank } = left;
  const onMove = perMove > 0;
  const main = clockFace(onMove ? perMove : bank);
  const reserve = match.clock.perMove && match.clock.bank && onMove ? `+${clockFace(bank)}` : null;
  // The last ten seconds, or the last third where the whole limit is that short.
  const low = running && perMove + bank < Math.min(10_000, (match.clock.perMove + match.clock.bank) * 1000 / 3);
  const both = !!match.clock.perMove && !!match.clock.bank;
  return (
    <View accessible accessibilityLabel={`${name}: ${main} left${reserve ? `, then ${clockFace(bank)}` : ''}`} accessibilityRole="timer"
      style={{
        flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 5, minWidth: both ? 104 : 72, height: compact ? 34 : 40, paddingHorizontal: 10,
        borderRadius: 10, borderWidth: 1, borderColor: low ? color.coral : running ? color.ink : color.line, backgroundColor: low ? color.coral : running ? color.ink : 'transparent',
      }}>
      <T tabular v="strong" maxFontSizeMultiplier={1.2} tone={running ? '#fff' : color.dim} style={{ fontSize: 20, lineHeight: compact ? 32 : 38 }}>{main}</T>
      {reserve && <T tabular v="small" maxFontSizeMultiplier={1.2} tone={running ? '#C9D2D9' : color.dim}>{reserve}</T>}
    </View>
  );
}

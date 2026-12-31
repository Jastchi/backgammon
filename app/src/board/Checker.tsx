import { memo } from 'react';
import { Text, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { board, font } from '../theme';

/** Where a checker is right now. The board owns these, so that a finger can take over from an animation. */
export interface Motion { x: SharedValue<number>; y: SharedValue<number>; scale: SharedValue<number>; opacity: SharedValue<number> }

export const Checker = memo(function Checker({ motion, r, yours, z, count, movable, selected }: {
  motion: Motion; r: number; yours: boolean; z: number;
  /** Shown when the stack is too tall to count. */
  count?: number;
  movable?: boolean; selected?: boolean;
}) {
  const moving = useAnimatedStyle(() => ({
    opacity: motion.opacity.value,
    transform: [{ translateX: motion.x.value }, { translateY: motion.y.value }, { scale: motion.scale.value }],
  }));
  return (
    <Animated.View style={[{ position: 'absolute', left: -r, top: -r, width: 2 * r, height: 2 * r, zIndex: z }, moving]}>
      <CheckerFace r={r} yours={yours} count={count} movable={movable} />
      {selected && <View style={{ position: 'absolute', inset: -r * 0.12, borderRadius: 2 * r, borderWidth: r * 0.19, borderColor: board.hint }} />}
    </Animated.View>
  );
});

/** The disc itself: flat, a fine edge and one engraved ring. */
export function CheckerFace({ r, yours, count, movable, flat }: { r: number; yours: boolean; count?: number; movable?: boolean; flat?: boolean }) {
  const tone = yours ? board.you : board.them;
  return (
    <View style={{
      width: 2 * r, height: 2 * r, borderRadius: r, backgroundColor: tone.top, borderWidth: Math.max(0.75, r * 0.07), borderColor: tone.edge,
      alignItems: 'center', justifyContent: 'center', boxShadow: flat ? undefined : `0 ${r * 0.11}px ${r * 0.14}px rgba(8,14,20,0.36)`,
    }}>
      <View style={{
        position: 'absolute', width: r * 1.26, height: r * 1.26, borderRadius: r, borderColor: movable ? board.hint : tone.edge,
        borderWidth: movable ? r * 0.2 : Math.max(0.75, r * 0.07), opacity: movable ? 1 : 0.7,
      }} />
      {count !== undefined && (
        <Text allowFontScaling={false} style={{ fontFamily: font.bold, fontSize: r * 0.86, lineHeight: r * 1.1, color: yours ? board.pip : '#fff', fontVariant: ['tabular-nums'] }}>{count}</Text>
      )}
    </View>
  );
}

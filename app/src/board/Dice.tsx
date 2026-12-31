import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { board } from '../theme';
import { haptic } from '../haptics';
import { halfCentre, type Geometry } from './geometry';

const PIPS: Record<number, number[]> = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const ease = Easing.out(Easing.cubic);

function Pips({ value, side, size }: { value: number; side: Side; size: number }) {
  const pip = size * 0.19;
  return PIPS[value].map((i) => (
    <View key={i} style={{
      position: 'absolute', width: pip, height: pip, borderRadius: pip, backgroundColor: side === 'you' ? board.pip : '#fff',
      left: size * (0.5 + ((i % 3) - 1) * 0.27) - pip / 2, top: size * (0.5 + (Math.floor(i / 3) - 1) * 0.27) - pip / 2,
    }} />
  ));
}

/** A die that lies still, outside the board. */
export function DieFace({ value, size = 44 }: { value: number; size?: number }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`${value}`}
      style={{ width: size, height: size, borderRadius: size * 0.21, backgroundColor: board.you.top, borderWidth: 1, borderColor: board.you.edge }}>
      <Pips value={value} side="you" size={size} />
    </View>
  );
}

function Die({ value, used, side, size, x, y, order }: { value: number; used: boolean; side: Side; size: number; x: number; y: number; order: number }) {
  const landed = useSharedValue(0);
  const left = useSharedValue(x);
  const shown = useSharedValue(used ? 0.3 : 1);
  useEffect(() => { landed.value = withDelay(order * 50, withTiming(1, { duration: 300, easing: ease })); }, [landed, order]);
  useEffect(() => { left.value = withTiming(x, { duration: 260, easing: ease }); }, [left, x]);
  useEffect(() => { shown.value = withTiming(used ? 0.3 : 1, { duration: 200 }); }, [shown, used]);
  const style = useAnimatedStyle(() => {
    const away = 1 - landed.value;
    return {
      opacity: Math.min(1, landed.value * 2) * shown.value,
      transform: [
        { translateX: left.value }, { translateY: y - away * size * 0.7 },
        { rotate: `${away * (order % 2 ? 50 : -60)}deg` }, { scale: 1 + away * 0.25 },
      ],
    };
  });
  return (
    <Animated.View style={[{
      position: 'absolute', left: -size / 2, top: -size / 2, width: size, height: size, borderRadius: size * 0.21, backgroundColor: board[side].top,
      boxShadow: `0 ${size * 0.04}px ${size * 0.06}px rgba(8,14,20,0.35)`,
    }, style]}>
      <Pips value={value} side={side} size={size} />
    </Animated.View>
  );
}

export type Side = 'you' | 'them';
/** One throw, each die in the colour of its player's checkers. Mount it with the throw as key: it lands when mounted, and slides when a die changes sides. */
export function Dice({ g, dice }: { g: Geometry; dice: { value: number; used: boolean; side: Side }[] }) {
  useEffect(() => haptic('dice'), []);
  const size = dice.length > 2 ? g.die * 0.86 : g.die;
  const gap = size * 0.22;
  return (
    <>
      {dice.map((d, i) => {
        const together = dice.filter((o) => o.side === d.side);
        const x = halfCentre(g, d.side) + (together.indexOf(d) - (together.length - 1) / 2) * (size + gap);
        return <Die key={i} order={i} value={d.value} used={d.used} side={d.side} size={size} x={x} y={g.height / 2} />;
      })}
    </>
  );
}

import { memo, useEffect } from 'react';
import { Text } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { board, font } from '../theme';
import { halfCentre, type Geometry } from './geometry';

/** The doubling cube: in the middle of the bar until someone owns it, large in your half while it is on offer. */
export const Cube = memo(function Cube({ g, value, at }: { g: Geometry; value: number; at: 'middle' | 'you' | 'them' | 'offered-you' | 'offered-them' }) {
  const offered = at === 'offered-you' || at === 'offered-them';
  const edge = g.rail + g.cube * 0.5 + g.column * 0.12;
  const x = at === 'offered-you' ? halfCentre(g, 'you') : at === 'offered-them' ? halfCentre(g, 'them') : g.width / 2;
  const y = at === 'you' ? g.height - edge : at === 'them' ? edge : g.height / 2;
  const size = g.die;
  const scale = offered ? 1.05 : g.cube / size;
  const left = useSharedValue(x);
  const top = useSharedValue(y);
  const zoom = useSharedValue(scale);
  useEffect(() => {
    const to = { duration: 300, easing: Easing.out(Easing.cubic) };
    left.value = withTiming(x, to);
    top.value = withTiming(y, to);
    zoom.value = withTiming(scale, to);
  }, [left, top, zoom, x, y, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: left.value }, { translateY: top.value }, { scale: zoom.value }] }));
  // Nobody has doubled yet: a real cube then rests on its 64.
  const face = value === 1 ? 64 : value;
  return (
    <Animated.View style={[{
      position: 'absolute', left: -size / 2, top: -size / 2, width: size, height: size, borderRadius: size * 0.21, backgroundColor: board.die,
      alignItems: 'center', justifyContent: 'center', zIndex: 40, boxShadow: `0 ${size * 0.04}px ${size * 0.06}px rgba(8,14,20,0.35)`,
    }, style]}>
      <Text allowFontScaling={false} style={{ fontFamily: font.bold, fontSize: size * (face > 99 ? 0.36 : 0.5), lineHeight: size * 0.62, color: board.pip }}>{face}</Text>
    </Animated.View>
  );
});

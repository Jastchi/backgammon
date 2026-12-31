import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Path } from 'react-native-svg';
import type { Color, Position } from '../rules';
import { board } from '../theme';
import type { Geometry } from './geometry';
import { arrows, type Arrow, type Trail } from './trail';
import { travel, TRAVEL_MS } from './travel';

const AnimatedG = Animated.createAnimatedComponent(G);
const Line = Animated.createAnimatedComponent(Path);

/** Each arrow is drawn while its checker travels. */
export function Trails({ g, position, you, trail }: { g: Geometry; position: Position; you: Color; trail: Trail }) {
  const all = arrows(g, position, you, trail);
  return (
    <View style={{ position: 'absolute', inset: 0, zIndex: 92 }}>
      <Svg width={g.width} height={g.height}>
        {/* The hit ones come last, on top. An arrow that changes its ends is drawn anew. */}
        {all.map((a) => <Way key={`${a.hit} ${a.line}`} g={g} arrow={a} />)}
      </Svg>
    </View>
  );
}

function Way({ g, arrow: { from, to, off, hit, empty, line, head, length } }: { g: Geometry; arrow: Arrow }) {
  const drawn = useSharedValue(0);
  // A checker that was hit leaves when the one that hits it arrives.
  useEffect(() => { drawn.value = withDelay(hit ? TRAVEL_MS * 0.65 : 0, withTiming(1, travel)); }, [drawn, hit]);
  const growing = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - drawn.value), opacity: drawn.value > 0 ? 1 : 0 }));
  // The point of the arrow and the ring around the checker wait until the line gets there.
  const arrived = useAnimatedProps(() => ({ opacity: drawn.value > 0.9 ? 1 : 0 }));
  const tone = hit ? board.hit : board.hint;
  const width = g.r * 0.14;
  const join = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const dashed = [g.r * 0.3, g.r * 0.25];
  return (
    <G>
      {(!hit || empty) && <Circle cx={from.x} cy={from.y} r={g.r * 0.88} fill="none" stroke={tone} strokeWidth={g.r * 0.12} strokeDasharray={dashed} />}
      {/* A dark edge, so that it shows on ivory checkers too. */}
      <Line d={line} fill="none" stroke={board.frame} strokeWidth={width * 2} strokeDasharray={[length, length]} animatedProps={growing} {...join} />
      <Line d={line} fill="none" stroke={tone} strokeWidth={width} strokeDasharray={[length, length]} animatedProps={growing} {...join} />
      <AnimatedG animatedProps={arrived}>
        {!off && <Circle cx={to.x} cy={to.y} r={g.r} fill="none" stroke={tone} strokeWidth={g.r * 0.19} />}
        <Path d={head} fill="none" stroke={board.frame} strokeWidth={width * 2} {...join} />
        <Path d={head} fill={tone} />
      </AnimatedG>
    </G>
  );
}

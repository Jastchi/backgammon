// What lies on the board besides checkers, dice and the cube: where a move can go, what is borne off, a few words.
import { memo } from 'react';
import { View, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { board } from '../theme';
import { T } from '../ui';
import { stackSpot, tray, traySpot, type Geometry } from './geometry';
import { TRAVEL_MS } from './travel';

/** Where the checker that was picked up can go. */
export function TargetMark({ g, to, standing }: { g: Geometry; to: number | 'off'; standing: number }) {
  if (to === 'off') {
    const t = tray(g, true);
    return <View style={{ position: 'absolute', left: t.x - 1, top: t.y - 1, width: t.width + 2, height: t.height + 2, borderRadius: t.height * 0.25, borderWidth: 2, borderColor: board.hint, zIndex: 95 }} />;
  }
  if (standing < 0) {
    const { x, y } = stackSpot(g, to, 0, 1);
    const R = g.r * 1.1;
    return <View style={{ position: 'absolute', left: x - R, top: y - R, width: 2 * R, height: 2 * R, borderRadius: R, borderWidth: g.r * 0.2, borderColor: board.hint, zIndex: 95 }} />;
  }
  const { x, y } = stackSpot(g, to, Math.min(standing, 5), 5);
  const R = g.r * 0.42;
  return <View style={{ position: 'absolute', left: x - R, top: y - R, width: 2 * R, height: 2 * R, borderRadius: R, backgroundColor: board.hint, zIndex: 95 }} />;
}

/** Borne-off checkers seen from the side. */
export const TrayCheckers = memo(function TrayCheckers({ g, count, yours = false }: { g: Geometry; count: number; yours?: boolean }) {
  const t = tray(g, yours);
  const tone = yours ? board.you : board.them;
  const width = t.slot * 0.84;
  const height = t.height * 0.94;
  return Array.from({ length: count }, (_, i) => {
    const { x, y } = traySpot(g, yours, i);
    return (
      <Animated.View key={i} entering={FadeIn.delay(TRAVEL_MS * 0.8).duration(80).reduceMotion(ReduceMotion.System)}
        style={{ position: 'absolute', left: x - width / 2, top: y - height / 2, width, height, borderRadius: width * 0.24, backgroundColor: tone.top, borderWidth: 0.75, borderColor: tone.edge }} />
    );
  });
});

export function Note({ g, text, right, full }: { g: Geometry; text: string; right: boolean; full: boolean }) {
  const half = 6 * g.column;
  const box: ViewStyle = full
    // Between the opening dice: the bar is part of the space.
    ? { left: g.side + 3 * g.column + g.die * 0.6, right: g.side + 3 * g.column + g.die * 0.6 }
    : right ? { right: g.side, width: half } : { left: g.side, width: half };
  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)}
      style={[{ position: 'absolute', top: g.height / 2 - 30, height: 60, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4, zIndex: 96 }, box]}>
      <View style={{ backgroundColor: board.frame, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 }}>
        <T v="strong" tone={board.die} numberOfLines={2} style={{ textAlign: 'center' }}>{text}</T>
      </View>
    </Animated.View>
  );
}

import { memo, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import type { Color, Position } from '../rules';
import { board } from '../theme';
import { boardGeometry, resting } from './geometry';
import { Surface } from './Surface';

/** A still picture of a position, seen from your side. Decorative: describe the match in text beside it. */
export const BoardThumb = memo(function BoardThumb({ position, you, width, height = width * 1.05, radius = width * 0.06 }: {
  position: Position; you: Color | null; width: number; height?: number; radius?: number;
}) {
  const g = useMemo(() => boardGeometry(width, height, true), [width, height]);
  const checkers = useMemo(() => resting(g, position, you ?? 'w'), [g, position, you]);
  const edge = Math.max(0.4, g.r * 0.09);
  return (
    <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" style={{ width, height, borderRadius: radius, overflow: 'hidden' }}>
      <Svg width={width} height={height}>
        <Surface g={g} thumb />
        {checkers.map(({ yours, spot }, i) => {
          const tone = yours ? board.you : board.them;
          return (
            <G key={i}>
              <Circle cx={spot.x} cy={spot.y} r={g.r - edge / 2} fill={tone.top} stroke={tone.edge} strokeWidth={edge} />
              {/* The engraved ring only reads on checkers of some size. */}
              {g.r > 10 && <Circle cx={spot.x} cy={spot.y} r={g.r * 0.62} fill="none" stroke={tone.edge} strokeWidth={1} opacity={0.7} />}
            </G>
          );
        })}
      </Svg>
    </View>
  );
});

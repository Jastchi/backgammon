import { memo } from 'react';
import { Path, Rect, Text } from 'react-native-svg';
import { board, font } from '../theme';
import { columnX, isBottom, pointPath, tray, type Geometry } from './geometry';

const numbers = Array.from({ length: 24 }, (_, i) => i + 1);

/** Everything that never moves: frame, halves, points and trays. Goes inside an <Svg>. */
export const Surface = memo(function Surface({ g, thumb, numbered }: { g: Geometry; thumb?: boolean; numbered?: boolean }) {
  const half = 6 * g.column;
  const field = { y: g.rail, width: half, height: g.height - 2 * g.rail, fill: board.field };
  return (
    <>
      <Rect width={g.width} height={g.height} fill={board.frame} />
      <Rect x={g.side} {...field} />
      <Rect x={g.side + half + g.bar} {...field} />
      <Path d={numbers.filter((n) => n % 2 === 1).map((n) => pointPath(g, n)).join('')} fill={board.pointDark} />
      <Path d={numbers.filter((n) => n % 2 === 0).map((n) => pointPath(g, n)).join('')} fill={board.pointLight} />
      {!thumb && [true, false].map((yours) => {
        const t = tray(g, yours);
        return <Rect key={`${yours}`} x={t.x} y={t.y} width={t.width} height={t.height} rx={t.height * 0.2} fill={board.field} opacity={0.65} />;
      })}
      {numbered && numbers.map((n) => (
        <Text key={n} x={columnX(g, n)} y={(isBottom(n) ? g.height - g.rail / 2 : g.rail / 2) + g.rail * 0.19} textAnchor="middle" fill={board.label} fontFamily={font.semibold} fontSize={g.rail * 0.54}>{n}</Text>
      ))}
    </>
  );
});

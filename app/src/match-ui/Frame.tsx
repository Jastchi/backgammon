// The layout shared by playing and watching: a bar, the opponent, the board, and what is below it.
import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_RATIO, MIN_RATIO } from '../board/geometry';
import { color, space } from '../theme';

/** Sizes for this window: the board takes what the rest leaves, within its proportions. `slider`: there is one among the actions. */
export function useSizes(slider = false) {
  const window = useWindowDimensions();
  const inset = useSafeAreaInsets();
  // Side by side: large windows, and phones turned sideways, where the stacked parts leave the board no height.
  const wide = window.width >= 900 || (window.width >= 560 && window.width > window.height);
  const short = window.height - inset.top - inset.bottom < 640;
  // Only the stacked parts have to shrink on a short screen: beside the board there is height to spare.
  const compact = short && !wide;
  const text = Math.min(1.4, Math.max(1, window.fontScale));
  const bar = Math.round((compact ? 44 : 52) * Math.min(text, compact ? 1.25 : 1.2));
  const strip = Math.round((compact ? 42 : 60) * text);
  const actions = Math.round((compact ? 46 + 24 * text + 12 : 54 + 24 * text + 26) + (slider ? 48 : 0));
  const bottom = Math.max(inset.bottom, compact ? 0 : space.sm);
  const side = Math.min(360, Math.max(300, Math.round(window.width * 0.4)));
  const margin = short ? space.sm : space.xl;
  const room = window.height - inset.top - (wide ? 2 * margin + inset.bottom : bar + 2 * strip + actions + bottom);
  const across = wide ? window.width - inset.left - inset.right - side - 3 * space.xl : window.width;
  const width = Math.floor(Math.min(across, room / MIN_RATIO));
  // Side by side the board may fill the height, but a squarer one looks better on a wide screen.
  const height = Math.floor(Math.min(room, width * (wide ? 1.12 : MAX_RATIO)));
  // Android windows are seldom a whole number wide.
  const full = width >= Math.floor(window.width);
  return { compact, bar, strip, actions, bottom, wide, side, top: inset.top, left: inset.left, right: inset.right, board: { width: full ? window.width : width, height, radius: full ? 0 : 14 }, full, roomy: (wide ? side : window.width) >= 360 && text <= 1.15 };
}

export function Frame({ size, bar, theirs, board, below, children }: {
  size: ReturnType<typeof useSizes>; bar: ReactNode; theirs: ReactNode; board: ReactNode; below: ReactNode; children?: ReactNode;
}) {
  const table = <View style={{ width: size.board.width, height: size.board.height, alignSelf: 'center', zIndex: 1 }}>{board}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: color.paper, paddingTop: size.top, paddingLeft: size.left, paddingRight: size.right }}>
      {size.wide ? (
        <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.xl }}>
          {table}
          <View style={{ width: size.side, height: size.board.height, justifyContent: 'space-between' }}>
            <View>{bar}{theirs}</View>
            <View>{below}</View>
          </View>
        </View>
      ) : (
        <>
          {bar}
          {/* Whatever the board cannot use is shared out above and below it. Names line up with the edges of a board that floats. */}
          <View style={{ flex: 1, justifyContent: 'center', alignSelf: 'center', width: size.full ? '100%' : size.board.width + 2 * space.gutter, maxWidth: '100%' }}>{theirs}{table}{below}</View>
        </>
      )}
      {children}
    </View>
  );
}

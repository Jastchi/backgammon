import { Pressable, type ViewStyle } from 'react-native';
import { checkers, other, type Color, type Position } from '../rules';
import { board } from '../theme';
import { columnX, exits, fromYourSide, isBottom, type Geometry } from './geometry';
import type { Target } from './moves';

const plural = (n: number, whose: string) => `${n} of ${whose} checkers`;

/** Every place on the board is a button, half the board high; that is also how a screen reader plays. */
export function Touches({ g, position, you, options, targets, from, active, onPress }: {
  g: Geometry; position: Position; you: Color; options: Map<number, Target[]>; targets: Target[]; from: number | null; active: boolean; onPress: (point: number) => void;
}) {
  const { barAt, offAt } = exits(you);
  const them = other(you);
  const zone = (point: number, name: string, content: string, box: ViewStyle) => {
    const isTarget = targets.some((t) => t.to === point);
    const can = isTarget ? ', move here' : point === from ? ', selected' : options.has(point) ? ', can move' : '';
    return (
      <Pressable key={point} accessibilityRole="button" accessibilityLabel={`${name}, ${content}${can}`}
        accessibilityState={{ selected: point === from, disabled: !can }} focusable={!!can} disabled={!active} onPress={() => onPress(point)}
        style={[{ position: 'absolute', outlineColor: board.hint, outlineOffset: -2, cursor: can ? 'pointer' : 'auto' } as ViewStyle, box]} />
    );
  };
  const half = g.height / 2;
  return (
    <>
      {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => {
        const p = fromYourSide(n, you);
        const count = checkers(position, you, p);
        return zone(p, `Point ${n}`, count > 0 ? plural(count, 'your') : count < 0 ? plural(-count, 'their') : 'empty', {
          left: columnX(g, n) - g.column / 2, width: g.column, top: isBottom(n) ? half : 0, height: isBottom(n) ? half - g.rail : half,
        });
      })}
      {zone(barAt, 'Bar', `${plural(position.bar[you], 'your')}${position.bar[them] ? ` and ${plural(position.bar[them], 'their')}` : ''}${options.has(barAt) ? ', must enter first' : ''}`, {
        left: g.width / 2 - g.bar / 2, width: g.bar, top: 0, height: g.height - g.rail,
      })}
      {zone(offAt, 'Bear off', `${plural(position.off[you], 'your')} off`, {
        left: g.width / 2, right: 0, top: g.height - g.rail, bottom: 0,
      })}
    </>
  );
}

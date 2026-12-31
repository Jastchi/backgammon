import { memo, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View, type ViewStyle } from 'react-native';
import { GestureDetector, PointerType, usePanGesture } from 'react-native-gesture-handler';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import Svg from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { haptic } from '../haptics';
import { checkers, other, type Color, type Move, type Position } from '../rules';
import { Checker } from './Checker';
import { Cube } from './Cube';
import { Dice } from './Dice';
import { boardGeometry, exits, fromYourSide, placeAt, pointOf } from './geometry';
import { Note, TargetMark, TrayCheckers } from './marks';
import { dropTarget, obvious, reachable, type Target } from './moves';
import { arrange, type Piece } from './pieces';
import { Surface } from './Surface';
import { Touches } from './Touches';
import type { Trail } from './trail';
import { Trails } from './Trails';
import { travel } from './travel';
import { restingSpot, useMotions } from './useMotions';
import type { CubeView, DiceView } from './views';

const MOUSE: number = PointerType.MOUSE;
/** How far below the board a touch still counts as the tray, which alone would be too small to hit. */
const TRAY_SLACK = 20;

interface BoardProps {
  width: number;
  height: number;
  position: Position;
  /** Rounded corners, where the board does not touch the edges of the screen. */
  radius?: number;
  you: Color;
  dice: DiceView | null;
  cube: CubeView | null;
  /** A few words in the middle of the board, opposite the dice. */
  note?: string | null;
  /** Shows where the checkers of this turn came from. */
  trail?: Trail;
  /** Point numbers in the frame, where a text talks about points. */
  numbered?: boolean;
  /** Present when it is your move: the dice still to play. */
  play?: { dice: number[]; onMove: (path: Move[]) => void; onTouch?: () => void } | null;
  /** Present while something is being replayed: a tap anywhere cuts it short. */
  onSkip?: (() => void) | null;
}

export const Board = memo(function Board({ width, height, radius = 0, position, you, dice, cube, note, trail, numbered, play, onSkip }: BoardProps) {
  const g = useMemo(() => boardGeometry(width, height), [width, height]);
  const [arrangement, setArrangement] = useState(() => arrange(null, position));
  if (arrangement.position !== position) setArrangement(arrange(arrangement, position));
  const motions = useMotions(arrangement, g, you);

  const options = useMemo(() => (play ? reachable(position, you, play.dice) : new Map<number, Target[]>()), [position, you, play]);
  const [picked, setPicked] = useState<{ from: number; position: Position } | null>(null);
  const from = picked && picked.position === position && options.has(picked.from) ? picked.from : null;
  const targets = from === null ? [] : options.get(from)!;

  const { barAt, offAt } = exits(you);

  const pick = (point: number | null) => {
    if (point !== null) haptic('lift');
    setPicked(point === null ? null : { from: point, position });
  };
  const go = (target: Target) => { setPicked(null); play?.onMove(target.path); };
  const press = (point: number) => {
    if (Date.now() - droppedAt.current < 80) return; // the click a browser adds after a drag
    if (point === barAt ? position.bar[you] > 0 : point !== offAt && checkers(position, you, point) > 0) play?.onTouch?.();
    const target = targets.find((t) => t.to === point);
    if (target) return go(target);
    if (point === from) {
      const only = obvious(targets, you);
      return only ? go(only) : pick(null);
    }
    pick(options.has(point) ? point : null);
  };

  // Dragging: the finger moves the checker on the UI thread; picking up and dropping are decided here.
  const held = useSharedValue(-1);
  const grip = useSharedValue(0);
  const down = useSharedValue({ x: 0, y: 0 });
  const droppedAt = useRef(0);
  const lifted = useRef<{ id: number; from: number } | null>(null);
  const lift = (x: number, y: number, mouse: boolean) => {
    const point = pointOf(placeAt(g, x, y), you);
    if (!options.has(point)) return;
    play?.onTouch?.();
    const at = point === barAt ? 'bar' : point;
    const piece = arrangement.pieces.find((p) => p.color === you && p.at === at && p.index === p.count - 1)!;
    lifted.current = { id: piece.id, from: point };
    grip.value = mouse ? 0 : -g.r * 1.5;
    motions[piece.id].scale.value = withTiming(1.14, { duration: 120 });
    held.value = piece.id;
    pick(point);
  };
  const drop = (x: number, y: number, canceled: boolean) => {
    const held_ = lifted.current;
    lifted.current = null;
    held.value = -1;
    if (!held_) return;
    droppedAt.current = Date.now();
    const target = canceled || !play ? null : dropTarget(g, x, y, options.get(held_.from) ?? [], you);
    if (target) return go(target);
    // Where it belongs now: an undo or the end of the game may have come while it was in the air.
    const piece = arrangement.pieces[held_.id];
    const home = restingSpot(g, piece, you);
    const m = motions[piece.id];
    m.x.value = withTiming(home.x, travel);
    m.y.value = withTiming(home.y, travel);
    m.scale.value = withTiming(piece.at === 'off' ? 0.5 : 1, travel);
  };
  const pan = usePanGesture({
    enabled: !!play,
    minDistance: 6,
    maxPointers: 1,
    // By the time a quick drag is recognised the finger may be over the next point already.
    onBegin: (e) => { 'worklet'; down.value = { x: e.x, y: e.y }; },
    onActivate: (e) => { 'worklet'; scheduleOnRN(lift, down.value.x, down.value.y, e.pointerType === MOUSE); },
    onUpdate: (e) => {
      'worklet';
      if (held.value < 0) return;
      motions[held.value].x.value = e.x;
      motions[held.value].y.value = e.y + grip.value;
    },
    onFinalize: (e) => { 'worklet'; scheduleOnRN(drop, e.x, e.y, e.canceled); },
  });

  const top = (place: number | 'bar') => (p: Piece) => p.at === place && p.index === p.count - 1 && p.color === you;
  const isPicked = from === null ? null : top(from === barAt ? 'bar' : from);

  return (
    <View style={{ width, height }}>
      <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', inset: 0 }}>
        <View style={{ position: 'absolute', borderRadius: radius, overflow: 'hidden' }}><Svg width={width} height={height}><Surface g={g} numbered={numbered} /></Svg></View>
        <TrayCheckers g={g} count={position.off[you]} yours />
        <TrayCheckers g={g} count={position.off[other(you)]} />
        {dice && (
          <Dice key={dice.key} g={g} dice={dice.values.map((value, i) => ({
            value, used: dice.used[i], side: (dice.by === 'each' ? (i === 0 ? 'w' : 'b') : dice.by) === you ? 'you' : 'them',
          }))} />
        )}
        {cube && (
          <Cube g={g} value={cube.value}
            at={cube.offeredTo ? (cube.offeredTo === you ? 'offered-you' : 'offered-them') : cube.owner ? (cube.owner === you ? 'you' : 'them') : 'middle'} />
        )}
        {arrangement.pieces.map((p) => {
          const isTop = p.index === p.count - 1;
          const selected = !!isPicked?.(p);
          return (
            <Checker key={p.id} motion={motions[p.id]} r={g.r} yours={p.color === you}
              z={selected ? 90 : p.moved === arrangement.turn ? 80 : 1 + p.index}
              count={isTop && p.count > 6 && p.at !== 'off' ? p.count : undefined}
              selected={selected}
              movable={isTop && !selected && from === null && p.color === you && p.at !== 'off' && options.has(p.at === 'bar' ? barAt : p.at)} />
          );
        })}
        {targets.map((t) => <TargetMark key={t.to} g={g} to={t.to === offAt ? 'off' : fromYourSide(t.to, you)} standing={t.to === offAt ? 0 : checkers(position, you, t.to)} />)}
        {trail && <Trails g={g} position={position} you={you} trail={trail} />}
        {!!note && <Note key={note} g={g} text={note} right={!!dice && dice.by !== you} full={dice?.by === 'each' || (!dice && !cube?.offeredTo)} />}
      </View>
      <GestureDetector gesture={pan}>
        <View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: -TRAY_SLACK }, still]}>
          {onSkip ? <Pressable accessibilityRole="button" accessibilityLabel="Skip to the current position" onPress={onSkip} style={{ flex: 1 }} /> : (
            <Touches g={g} position={position} you={you} options={options} targets={targets} from={from} active={!!play} onPress={press} />
          )}
        </View>
      </GestureDetector>
    </View>
  );
});

// A finger on the board plays; it must not scroll the page or select text.
const still = (Platform.OS === 'web' ? { touchAction: 'none', userSelect: 'none' } : null) as ViewStyle | null;

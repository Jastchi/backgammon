import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { haptic } from '../haptics';
import { color, space } from '../theme';
import { ease } from './motion';
import { T } from './text';

const web = Platform.OS === 'web';
const KNOB = 30;
/** Where the knob stands at step `i` of `last`. */
const placeOf = (i: number, last: number, travel: number) => {
  'worklet';
  return last ? (i / last) * travel : 0;
};
const settle = (x: number) => {
  'worklet';
  return withTiming(x, { duration: 160, easing: ease });
};

/** Slider over a list of values. The knob follows the finger, the value goes step by step, and letting go settles on the step. */
/** `describe`: what a screen reader says for a value, where `format` is too short. */
export function StepSlider<V>({ label, values, value, onChange, format, describe = format }: {
  label: string; values: readonly V[]; value: V; onChange: (v: V) => void; format: (v: V) => string; describe?: (v: V) => string;
}) {
  const index = Math.max(0, values.indexOf(value));
  const last = values.length - 1;
  const [width, setWidth] = useState(0);
  const [keyFocus, setKeyFocus] = useState(false);
  const travel = Math.max(0, width - KNOB);
  const knob = useSharedValue(0);
  const held = useSharedValue(false);
  const step = useSharedValue(index);
  const grab = useSharedValue(0);
  const placed = useRef(false);

  // A quick finger passes several steps between two renders, so `index` may be behind what was picked last.
  const picked = useRef(index);
  useEffect(() => { picked.current = index; }, [index]);

  const pick = (i: number) => {
    const next = Math.max(0, Math.min(last, i));
    if (next === picked.current) return;
    picked.current = next;
    haptic('tick');
    onChange(values[next]);
  };
  const place = (i: number) => {
    'worklet';
    return placeOf(i, last, travel);
  };
  useEffect(() => {
    if (!travel || held.value) return;
    step.value = index;
    const x = placeOf(index, last, travel);
    knob.value = placed.current ? settle(x) : x;
    placed.current = true;
  }, [index, travel, last, knob, held, step]);

  const moveTo = (x: number) => {
    'worklet';
    knob.value = Math.max(0, Math.min(travel, x));
    const next = travel ? Math.round((knob.value / travel) * last) : 0;
    if (next === step.value) return;
    step.value = next;
    scheduleOnRN(pick, next);
  };
  const pan = usePanGesture({
    // Sideways is ours, up and down still scrolls the page.
    activeOffsetX: [-3, 3],
    failOffsetY: [-12, 12],
    shouldCancelWhenOutside: false,
    onActivate: (e) => {
      'worklet';
      held.value = true;
      const off = e.x - KNOB / 2 - knob.value;
      grab.value = Math.abs(off) <= KNOB ? off : 0; // grabbed by its edge, the knob must not jump
      moveTo(e.x - KNOB / 2 - grab.value);
    },
    onUpdate: (e) => {
      'worklet';
      moveTo(e.x - KNOB / 2 - grab.value);
    },
    onFinalize: () => {
      'worklet';
      if (!held.value) return;
      held.value = false;
      knob.value = settle(place(step.value));
    },
  });
  const tap = useTapGesture({
    maxDistance: 12,
    onActivate: (e) => {
      'worklet';
      if (travel) scheduleOnRN(pick, Math.round(((e.x - KNOB / 2) / travel) * last));
    },
  });
  const gesture = useExclusiveGestures(pan, tap);
  const knobStyle = useAnimatedStyle(() => ({ transform: [{ translateX: knob.value }, { scale: withTiming(held.value ? 1.12 : 1, { duration: 120 }) }] }));
  const fillStyle = useAnimatedStyle(() => ({ width: knob.value + KNOB / 2 }));

  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.md }}>
        <T>{label}</T>
        <T v="strong" tabular numberOfLines={1} style={{ flexShrink: 1 }}>{format(value)}</T>
      </View>
      <GestureDetector gesture={gesture} touchAction="pan-y" userSelect="none">
        <View accessible accessibilityRole="adjustable" accessibilityLabel={label} aria-valuemin={0} aria-valuemax={last} aria-valuenow={index} aria-valuetext={describe(value)}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => pick(index + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
          {...(web ? {
            tabIndex: 0,
            onKeyDown: (e: { key: string; preventDefault: () => void }) => {
              const to = { ArrowRight: index + 1, ArrowUp: index + 1, ArrowLeft: index - 1, ArrowDown: index - 1, Home: 0, End: last }[e.key];
              if (to === undefined) return;
              e.preventDefault();
              pick(to);
            },
            onFocus: (e: { target: unknown }) => setKeyFocus((e.target as Element).matches(':focus-visible')),
            onBlur: () => setKeyFocus(false),
          } as object : null)}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={[{ height: 48, justifyContent: 'center' }, web && ({ cursor: 'pointer', outlineStyle: 'none' } as object)]}>
          <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: color.track, overflow: 'hidden' }}>
            <Animated.View style={[{ height: 6, backgroundColor: color.ink }, fillStyle]} />
          </View>
          {/* Closer together they would only blur the line. */}
          {travel >= last * 8 && values.map((_, i) => (
            <View key={i} pointerEvents="none" style={{ position: 'absolute', left: KNOB / 2 - 1 + place(i), width: 2, height: 2, borderRadius: 1,
              backgroundColor: i <= index ? 'rgba(255,255,255,0.5)' : color.dim }} />
          ))}
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: color.card,
            borderWidth: keyFocus ? 2.5 : 1, borderColor: keyFocus ? color.ink : color.line, boxShadow: '0 2px 5px rgba(23,33,43,0.18)' }, knobStyle]} />
        </View>
      </GestureDetector>
    </View>
  );
}

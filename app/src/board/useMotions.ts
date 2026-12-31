import { useEffect, useRef, useState } from 'react';
import { makeMutable, withDelay, withTiming } from 'react-native-reanimated';
import { haptic } from '../haptics';
import type { Color } from '../rules';
import type { Motion } from './Checker';
import { barSpot, fromYourSide, stackSpot, traySpot, type Geometry, type Spot } from './geometry';
import type { Arrangement, Piece } from './pieces';
import { travel, TRAVEL_MS } from './travel';

/** Where a checker lies when nothing moves it. */
export function restingSpot(g: Geometry, p: Piece, you: Color): Spot {
  const yours = p.color === you;
  if (p.at === 'bar') return barSpot(g, yours, p.index, p.count);
  if (p.at === 'off') return traySpot(g, yours, p.index);
  return stackSpot(g, fromYourSide(p.at, you), p.index, p.count);
}

/** One set of moving values per checker, kept for the life of the board. */
export function useMotions(arrangement: Arrangement, g: Geometry, you: Color): Motion[] {
  const [motions] = useState(() => arrangement.pieces.map((p): Motion => {
    const { x, y } = restingSpot(g, p, you);
    const off = p.at === 'off';
    return { x: makeMutable(x), y: makeMutable(y), scale: makeMutable(off ? 0.5 : 1), opacity: makeMutable(off ? 0 : 1) };
  }));
  const last = useRef({ g, arrangement });
  useEffect(() => {
    const was = last.current;
    last.current = { g, arrangement };
    const resized = was.g !== g;
    if (!resized && was.arrangement === arrangement) return;
    let hit = false;
    let moved = false;
    arrangement.pieces.forEach((p) => {
      const m = motions[p.id];
      const { x, y } = restingSpot(g, p, you);
      const off = p.at === 'off';
      if (resized) {
        m.x.value = x; m.y.value = y; m.scale.value = off ? 0.5 : 1; m.opacity.value = off ? 0 : 1;
        return;
      }
      // A hit checker leaves when the one that hits it arrives.
      const wait = p.moved === arrangement.turn && p.at === 'bar' ? TRAVEL_MS * 0.65 : 0;
      if (p.moved === arrangement.turn) { moved = true; hit ||= wait > 0; }
      m.x.value = withDelay(wait, withTiming(x, travel));
      m.y.value = withDelay(wait, withTiming(y, travel));
      m.scale.value = withTiming(off ? 0.5 : 1, travel);
      // Once in the tray the slot takes over from the disc.
      m.opacity.value = off ? withDelay(TRAVEL_MS * 0.8, withTiming(0, { duration: 60 })) : withTiming(1, { duration: 60 });
    });
    if (!moved) return;
    const landing = setTimeout(() => haptic(hit ? 'hit' : 'land'), TRAVEL_MS * 0.8);
    return () => clearTimeout(landing);
  }, [arrangement, g, you, motions]);
  return motions;
}

// Fair dice: how two shown numbers make a roll. Changing anything here breaks the check of old matches; see METHOD in fair.ts.
import type { Color, Rng } from './rules';
import { sha256Hex } from './sha256';

/** What is hashed for one die: both seals, the roll's index, the die's label and both shown numbers. */
export const dieText = (anchors: Record<Color, string>, index: number, label: string, links: Record<Color, string>) =>
  `${anchors.w}:${anchors.b}:${index}:${label}:${links.w}:${links.b}`;

/** The first byte below 252, so that all six faces are equally likely. */
export function usableByte(hash: string): number {
  for (let i = 0; i < hash.length; i += 2) {
    const byte = parseInt(hash.slice(i, i + 2), 16);
    if (byte < 252) return byte;
  }
  throw new Error('No usable byte'); // all 32 at 252 or more: about 1 in 10^57
}

/** The dice that two shown numbers make. */
export const fairRng = (anchors: Record<Color, string>, index: number, links: Record<Color, string>): Rng => (label) =>
  ((usableByte(sha256Hex(dieText(anchors, index, label, links))) % 6) + 0.5) / 6;

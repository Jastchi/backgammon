import { useCallback, useMemo, useState } from 'react';
import type { Match } from '../match';
import { applyMove, expandDice, isTurnComplete, without, type Color, type Move } from '../rules';

/** The same for as long as the same roll waits to be played, whatever else the players change meanwhile. */
const rollOf = (m: Match) => `${m.game}.${m.log.length}.${m.phase}.${m.turn}.${m.dice}`;

/** Your turn as far as you have laid it out; nobody else sees it until it is sent. It is cleared once the match has moved on. */
export function useTurn(match: Match, you: Color) {
  const roll = rollOf(match);
  const [local, setLocal] = useState<{ roll: string; steps: Move[][] }>({ roll, steps: [] });
  const steps = local.roll === roll ? local.steps : none;
  const state = useMemo(() => {
    let { position } = match;
    let left = match.dice ? expandDice(match.dice) : [];
    const moves = steps.flat();
    for (const m of moves) {
      position = applyMove(position, you, m);
      left = without(left, m.die);
    }
    return { position, left, moves, complete: isTurnComplete(position, you, left) };
  }, [match, you, steps]);
  return {
    ...state,
    add: useCallback((path: Move[]) => setLocal((l) => ({ roll, steps: [...(l.roll === roll ? l.steps : []), path] })), [roll]),
    undo: useCallback(() => setLocal((l) => ({ ...l, steps: l.steps.slice(0, -1) })), []),
  };
}
const none: Move[][] = [];

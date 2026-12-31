import { router } from 'expo-router';
import type { MatchView } from '../contract';
import * as fairDevice from '../fair-dice';
import { receive, useStore } from '../store';
import { useAction, useIfHere } from '../useAction';

/** Where the rematch of a finished match stands, as one button with a line about it; null when there is nobody left to ask. */
export function useRematch(view: MatchView, them: string) {
  const { busy, error, run } = useAction();
  const ifHere = useIfHere();
  const next = useStore((s) => s.home?.matches.find((m) => m.code === view.rematch));
  const open = (code: string) => router.replace(`/match/${code}`);
  const play = () => void run(async () => {
    // A fair rematch is accepted on its invite page, which keeps the other seal before this phone sends its own.
    if (next?.incoming && next.status === 'open' && next.settings.fair) return open(next.code);
    const m = await fairDevice.rematch(view);
    receive(m);
    ifHere(() => open(m.code));
  });
  if (view.gone) return null;
  // Until the home data tells who asked, claim nothing; pressing the button is right either way.
  if (!view.rematch || !next) return { label: 'Rematch', line: null, onPress: play, busy: !!busy, error };
  // Already agreed on, or asked for by you: just go there. Otherwise this answers their question.
  const mine = next.status !== 'open' || !next.incoming;
  const line = !mine ? `${them} wants a rematch` : next.status === 'open' ? `Waiting for ${them} to accept the rematch` : 'The rematch is on';
  return { label: mine ? 'Open rematch' : 'Play', line, onPress: mine ? () => open(view.rematch!) : play, busy: !!busy, error };
}

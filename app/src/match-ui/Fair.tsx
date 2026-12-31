// What a fair match adds to the table: comparing the check code once, and moving the secret list to another device.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import type { MatchView } from '../contract';
import * as fairDevice from '../fair-dice';
import type { Match } from '../match';
import { useStore } from '../store';
import { Button, Field, Problem, Sheet, T, TextButton } from '../ui';
import { useAction, useLoad } from '../useAction';
import { CheckCode } from './CheckCode';

/** Where this phone stands in a fair match: it needs its secret list, and stops if what the server says does not add up. */
export function useFairTable(view: MatchView, match: Match) {
  const fair = fairDevice.isFairMatch(view);
  const trouble = useStore((s) => s.trouble[view.code]);
  const seal = fairDevice.sealOf(view);
  const { data: list, load: reload } = useLoad(useCallback(async () => ({ seed: await fairDevice.seedOf(seal) }), [seal]));
  const moveOut = useCallback(() => fairDevice.moveOut(view), [view]);
  return {
    fair, trouble, reload, moveOut,
    onMoved: async (copied: string) => { await fairDevice.forget(view, copied); reload(); },
    /** The list is on this phone. */
    here: fair && !!list?.seed,
    /** It is not, so the match is played on another one. */
    elsewhere: fair && match.phase !== 'over' && !!list && !list.seed,
  };
}

/** Shown the first time a fair match is on this screen. */
export function CompareSheet({ view, them }: { view: MatchView; them: string }) {
  const [open, setOpen] = useState(false);
  const key = `backgammon.compared.${view.code}`;
  useEffect(() => { AsyncStorage.getItem(key).then((seen) => setOpen(!seen)).catch(() => {}); }, [key]);
  const done = () => { setOpen(false); void AsyncStorage.setItem(key, '1'); };
  return (
    <Sheet visible={open} onClose={done} title="Compare the check code">
      <T dim>{`Ask ${them} whether their phone shows the same code. If not, don’t play on.`}</T>
      <CheckCode code={view.code} creator={view.fair!.creator} joiner={view.fair!.joiner!} />
      <TextButton label="How the dice work" onPress={() => { done(); router.navigate('/how-dice-work'); }} />
      <Button label="Done" onPress={done} />
    </Sheet>
  );
}

/** For a device that has the account but not the secret list of this match. */
export function MoveInSheet({ view, visible, onClose }: { view: MatchView; visible: boolean; onClose: () => void }) {
  const [text, setText] = useState('');
  const { busy, error, run } = useAction();
  return (
    <Sheet visible={visible} onClose={onClose} title="Continue on this device">
      <T dim>On the device you played on, open the match menu and choose “Continue on another device”. Then paste the text here.</T>
      <Field label="Text from your other device" placeholder="Paste your secret list here" value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} />
      <Problem>{error}</Problem>
      <Button label="Continue" busy={!!busy} disabled={!text.trim()} onPress={() => void run(() => fairDevice.moveIn(view, text.trim())).then((ok) => { if (ok) onClose(); })} />
      <Button kind="quiet" label="Close" onPress={onClose} />
    </Sheet>
  );
}

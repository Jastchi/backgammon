// What a visitor sees first: the welcome screen and invite links share this frame and this form.
import { router, Stack } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from './api';
import { BoardThumb } from './board/BoardThumb';
import type { Person, Session } from './contract';
import { isName, NAME_RULE } from './format';
import { canUsePasskeys, signInWithPasskey } from './account/passkey';
import { CodeField } from './account/CodeField';
import { startPosition } from './rules';
import { begin, useStore } from './store';
import { board, color, maxColumn, radius, space } from './theme';
import { Avatar, Button, Field, IconButton, Problem, Screen, T, TextButton } from './ui';
import { useAction } from './useAction';

const opening = startPosition();

/** Your side of a board set up to play, larger than the screen and cropped by it. */
function BoardHero() {
  const { width, height } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const wide = width > maxColumn;
  const frame = wide ? maxColumn : width;
  // On short phones the form comes first.
  const tall = Math.round(Math.max(140, Math.min(height * 0.42, frame * 0.86, height - 440)));
  const size = frame * 1.42;
  return (
    <View style={{ width: frame, height: tall, alignSelf: 'center', marginTop: wide ? space.xxl : 0, borderRadius: wide ? radius.card : 0, overflow: 'hidden', backgroundColor: board.frame }}>
      <View style={{ position: 'absolute', bottom: 0, right: 0 }}>
        <BoardThumb position={opening} you="w" width={size} radius={0} />
      </View>
      {/* The clock and signal stay readable over the checkers. */}
      {inset.top > 0 && <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: inset.top, backgroundColor: board.frame }} />}
    </View>
  );
}

export function Front({ pageTitle, onClose, children }: { pageTitle: string; onClose?: () => void; children: ReactNode }) {
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  return (
    <>
      {/* The board reaches behind the status bar on phones. */}
      <Stack.Screen options={{ statusBarStyle: width > maxColumn ? 'dark' : 'light' }} />
      <Screen pageTitle={pageTitle} hero={<BoardHero />}>
        <View style={{ flexGrow: 1, paddingTop: space.xl, paddingBottom: inset.bottom, gap: space.xl }}>{children}</View>
      </Screen>
      {onClose && (
        <View style={{ position: 'absolute', top: inset.top + space.sm, left: space.md, backgroundColor: color.paper, borderRadius: 22 }}>
          <IconButton name="close" label="Close" onPress={onClose} />
        </View>
      )}
    </>
  );
}

/** Makes an account from a name, or signs in with a passkey or a code from another device, then carries on with `onDone`. */
export function EnterForm({ action, onDone }: { action: string; onDone?: () => Promise<unknown> | void }) {
  const [byCode, setByCode] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const { busy, error, run, clear } = useAction();
  const enter = (session: () => Promise<Session>, key?: string) => run(async () => { await begin(await session()); await onDone?.(); }, key);
  const submit = () => {
    if (byCode && !code.trim()) return setHint('Enter the code from your other device.');
    if (byCode) return void enter(() => api.signIn(code.trim()));
    if (!isName(name.trim())) return setHint(NAME_RULE);
    void enter(() => api.signUp(name.trim()));
  };
  const swap = () => { setByCode(!byCode); setHint(null); clear(); };
  return (
    <View style={{ gap: space.md }}>
      {byCode ? (
        <CodeField key="code" label="Sign-in code" value={code} onChangeText={(v) => { setCode(v); setHint(null); clear(); }} error={hint ?? error}
          autoFocus returnKeyType="go" onSubmitEditing={submit} />
      ) : (
        <Field key="name" title label="Pick a name" placeholder="What your friends call you" value={name} onChangeText={(v) => { setName(v); setHint(null); clear(); }} error={hint ?? error}
          maxLength={16} autoComplete="off" returnKeyType="go" onSubmitEditing={submit} />
      )}
      <Button label={byCode ? 'Sign in' : action} onPress={submit} busy={busy === 'main'} disabled={busy === 'passkey'} />
      {canUsePasskeys && !byCode && (
        <Button kind="quiet" label="Sign in with a passkey" onPress={() => { setHint(null); void enter(signInWithPasskey, 'passkey'); }} busy={busy === 'passkey'} disabled={busy === 'main'} />
      )}
      <TextButton label={byCode ? 'I’m new here' : 'I have a sign-in code'} onPress={swap} tone={color.dim} />
    </View>
  );
}

/** The top of an invite: who it is from. */
export const Inviter = ({ person, title }: { person: Person; title: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
    <Avatar name={person.name} size={56} />
    <T v="title" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
  </View>
);

/** The bottom of an invite: one button for people we know, the name form for everybody else. */
export function Accept({ action, work }: { action: string; work: () => Promise<unknown> }) {
  const signedIn = useStore((s) => !!s.token);
  const own = useAction();
  // Run from here in both cases: once somebody has signed up the form is gone, and what went wrong afterwards still has to show.
  const accept = async () => { await own.run(work); };
  if (!signedIn) return <EnterForm action={action} onDone={accept} />;
  return (
    <View style={{ gap: space.md }}>
      <Problem>{own.error}</Problem>
      <Button label={action} onPress={() => void accept()} busy={!!own.busy} />
    </View>
  );
}

/** An invite that leads nowhere any more. */
export function DeadEnd({ title, body }: { title: string; body: string }) {
  const signedIn = useStore((s) => !!s.token);
  return (
    <>
      <View style={{ gap: space.sm }}>
        <T v="title" accessibilityRole="header">{title}</T>
        <T dim>{body}</T>
      </View>
      <Button label={signedIn ? 'Go to your matches' : 'Start playing'} onPress={() => router.replace(signedIn ? '/' : '/welcome')} />
    </>
  );
}

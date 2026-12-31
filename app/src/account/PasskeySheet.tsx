import { useState } from 'react';
import { api } from '../api';
import { ago } from '../format';
import { canUsePasskeys, createPasskey } from './passkey';
import { useProof } from './proof';
import { refreshHome, serverNow, useStore } from '../store';
import { color, space } from '../theme';
import { Button, Group, Intro, Problem, Row, Sheet, T, TextButton } from '../ui';
import { useAction, useLoad } from '../useAction';

/** Creates a passkey; `done` once that worked, until `reset`. */
export function useNewPasskey() {
  const [done, setDone] = useState(false);
  const { busy, error, run, clear } = useAction();
  const { prove, field, reset } = useProof();
  const create = () => void run(async () => { await prove(createPasskey); setDone(true); void refreshHome(); });
  return { done, create, busy: !!busy, error, prove, proof: field, reset: () => { setDone(false); clear(); reset(); } };
}

/** Every passkey of the account, so that one a stranger has added can be seen and removed. */
function PasskeyList({ prove }: Pick<ReturnType<typeof useProof>, 'prove'>) {
  const { data, problem, load } = useLoad(api.passkeys);
  const { busy, error, run } = useAction();
  const hasCode = useStore((s) => !!s.home?.me.hasSignInCode);
  const remove = (id: string) => void run(async () => { await prove((proof) => api.removePasskey(id, proof), id); load(); void refreshHome(); }, id);
  const onlyWay = data?.length === 1 && !hasCode;
  return (
    <>
      <Problem>{error ?? problem?.message}</Problem>
      {data && data.length > 0 && (
        <Group title={data.length === 1 ? 'Your passkey' : 'Your passkeys'}>
          {/* Numbered in the order they were added: two from the same day must not look alike, or the wrong one goes. */}
          {data.map(({ id, createdAt }, i) => {
            const name = `Passkey ${i + 1}`;
            const made = `Added ${ago(createdAt, serverNow())}`;
            return (
              <Row key={id} title={name} detail={made} right={(
                <TextButton label={busy === id ? 'Removing' : 'Remove'} accessibilityLabel={`Remove ${name}, ${made}`} tone={color.coral} disabled={!!busy || onlyWay} onPress={() => remove(id)} />
              )} />
            );
          })}
        </Group>
      )}
      {data && data.length > 0 && (
        <T v="small" dim style={{ marginBottom: space.sm }}>
          {onlyWay ? 'This is your only way back into your account. Before you remove it, add another passkey or create a sign-in code.'
            : `To remove a passkey, confirm with it${hasCode ? ', with one above it or with your sign-in code' : ' or with one above it'}. This also signs out your other devices.`}
        </T>
      )}
    </>
  );
}

export function PasskeySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const has = useStore((s) => !!s.home?.me.hasPasskey);
  const { done, create, busy, error, prove, proof, reset } = useNewPasskey();
  const close = () => { reset(); onClose(); };
  return (
    <Sheet visible={visible} onClose={close} title={done ? 'Your account is safe' : 'Sign in with a passkey'} label="Passkey">
      {done ? (
        <>
          <Intro>To sign in on another device, choose “Sign in with a passkey” there. It works wherever your passkeys are synced.</Intro>
          <Button label="Done" onPress={close} />
        </>
      ) : (
        <>
          <Intro>
            {has ? 'Your account has a passkey. Add another one if you also use devices it does not reach, such as an iPhone and an Android phone.'
              : 'Your face, fingerprint or screen lock opens this account, also on a new phone. There is no password to remember.'}
          </Intro>
          {visible && has && <PasskeyList prove={prove} />}
          {proof}
          <Problem>{error}</Problem>
          <Button label={has ? 'Add another passkey' : 'Create passkey'} onPress={create} busy={busy} />
          <Button kind="quiet" label="Cancel" onPress={close} />
        </>
      )}
    </Sheet>
  );
}

/** Reminds people whose account would be gone with this device; only once there is something to lose. */
export function SecureGroup() {
  const unsafe = useStore((s) => !!s.home?.matches.length && !s.home.me.hasPasskey && !s.home.me.hasSignInCode);
  const [open, setOpen] = useState(false);
  if (!canUsePasskeys) return null;
  return (
    <>
      {unsafe && (
        <Group>
          <Row title="Secure your account" detail="If you lose this device now, your matches are gone" onPress={() => setOpen(true)} />
        </Group>
      )}
      <PasskeySheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

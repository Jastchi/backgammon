import { useState } from 'react';
import type { Me } from '../contract';
import { signOut } from '../notifications';
import { Button, Confirm, Intro, Problem, Sheet, Toggle } from '../ui';
import { useAction } from '../useAction';
import { canUsePasskeys } from './passkey';
import { useSecrets } from './useSecrets';

/** Asks before signing out, and warns those who could not come back. `secure`: opens what makes a passkey or a code instead. */
export function SignOutSheet({ visible, onClose, me, secure }: { visible: boolean; onClose: () => void; me: Me; secure: (how: 'passkey' | 'code') => void }) {
  const { busy, error, run, clear } = useAction();
  const [remove, setRemove] = useState(false);
  const close = () => { clear(); setRemove(false); onClose(); };
  const instead = (how: 'passkey' | 'code') => { clear(); secure(how); };
  const secrets = useSecrets(visible);
  const leave = () => void run(async () => {
    await signOut();
    if (remove) await secrets.drop();
  });
  const matches = secrets.count === 1 ? 'the match' : `the ${secrets.count} matches`;
  const shared = secrets.count > 0 && (
    <Toggle label="Also remove my dice secrets" value={remove} onChange={setRemove}
      detail={`For a device others use. You can’t play on in ${matches} with fair dice after that, not even on another device.`} />
  );
  const ways = [me.hasPasskey && 'passkey', me.hasSignInCode && 'sign-in code'].filter(Boolean);
  if (ways.length) {
    return (
      <Confirm visible={visible} onClose={close} title="Sign out?" body={`To come back you need your ${ways.join(' or your ')}.`}
        action="Sign out" onConfirm={leave} busy={!!busy} error={error}>{shared}</Confirm>
    );
  }
  return (
    <Sheet visible={visible} onClose={close} title="You would lose this account" label="Sign out">
      <Intro>You have no passkey and no sign-in code yet. Without one there is no way back to {me.name}, your friends and your matches.</Intro>
      {shared}
      <Problem>{error}</Problem>
      {canUsePasskeys && <Button label="Create passkey" onPress={() => instead('passkey')} />}
      <Button kind={canUsePasskeys ? 'quiet' : 'primary'} label="Create sign-in code" onPress={() => instead('code')} />
      <Button kind="danger" label="Sign out anyway" onPress={leave} busy={!!busy} />
    </Sheet>
  );
}

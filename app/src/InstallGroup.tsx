import { useState } from 'react';
import { promptInstall, useInstall } from './install';
import { canUsePasskeys } from './account/passkey';
import { useNewPasskey } from './account/PasskeySheet';
import { CodeText, useSignInCode } from './account/signInCode';
import { useStore } from './store';
import { Button, Group, Intro, Problem, Row, Sheet, T } from './ui';

/** Offers to put the app on the home screen; nothing where that is done already or not possible. */
export function InstallGroup() {
  const install = useInstall();
  const [open, setOpen] = useState(false);
  if (!install) return null;
  const close = () => setOpen(false);
  return (
    <>
      <Group>
        <Row title="Add to Home Screen" detail="Opens like any other app, and can tell you when it’s your turn" onPress={() => (install === 'prompt' ? void promptInstall() : setOpen(true))} />
      </Group>
      {install === 'ios' ? <IPhoneSheet visible={open} onClose={close} /> : (
        <Sheet visible={open} onClose={close} title="Add to Home Screen">
          <Intro>Open the menu of your browser and choose “Add to Home screen” or “Install app”.</Intro>
          <Button kind="quiet" label="Done" onPress={close} />
        </Sheet>
      )}
    </>
  );
}

/** The home-screen app on an iPhone starts signed out, so there has to be a way in first. */
function IPhoneSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const hasPasskey = useStore((s) => !!s.home?.me.hasPasskey);
  const hasCode = useStore((s) => !!s.home?.me.hasSignInCode);
  const passkey = useNewPasskey();
  const signIn = useSignInCode();
  const close = () => { passkey.reset(); signIn.reset(); onClose(); };
  const byKey = canUsePasskeys;
  const ready = byKey && (hasPasskey || passkey.done);
  return (
    <Sheet visible={visible} onClose={close} title="Add to Home Screen">
      {ready ? <T dim>1. You have a passkey. You will need it, because the app on your Home Screen starts signed out.</T>
        : byKey ? <T dim>1. Create a passkey, because the app on your Home Screen starts signed out.</T>
        : <T dim>1. The app on your Home Screen starts signed out, so take a sign-in code with you.{signIn.code ? ' Keep it: it is shown only now.' : hasCode ? ' If you still have yours, use that. A new one replaces it.' : ''}</T>}
      {!ready && !signIn.code && (byKey ? passkey.proof : signIn.proof)}
      <Problem>{passkey.error ?? signIn.error}</Problem>
      {ready ? null : byKey ? <Button label="Create passkey" onPress={passkey.create} busy={passkey.busy} />
        : signIn.code ? <CodeText code={signIn.code} />
        : <Button label={hasCode ? 'Create new code' : 'Create sign-in code'} onPress={signIn.create} busy={signIn.busy} />}
      <T dim>2. Tap Share in your browser and choose “Add to Home Screen”. In Safari, Share may be behind the ••• button.</T>
      <Intro>3. Open Backgammon from your Home Screen and choose “{byKey ? 'Sign in with a passkey' : 'I have a sign-in code'}”.</Intro>
      <Button kind="quiet" label="Done" onPress={close} />
    </Sheet>
  );
}

import { useStore } from '../store';
import { Button, Intro, Problem, Sheet, T } from '../ui';
import { CodeText, useSignInCode } from './signInCode';

export function SignInCodeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const hasCode = useStore((s) => !!s.home?.me.hasSignInCode);
  const { code, create, busy, error, proof, reset } = useSignInCode();
  const close = () => { reset(); onClose(); };
  return (
    <Sheet visible={visible} onClose={close} title="Sign-in code">
      {code ? (
        <>
          <T dim>On the other device choose “I have a sign-in code” and enter this. Keep it: it is shown only now, and it also brings you back if you lose this device.</T>
          <CodeText code={code} />
          <Button kind="quiet" label="Done" onPress={close} />
        </>
      ) : (
        <>
          <Intro>
            A sign-in code opens this account anywhere, so share it with nobody.{hasCode ? ' You already have one. A new code replaces it, and the old one stops working. This also signs out your other devices.' : ''}
          </Intro>
          {proof}
          <Problem>{error}</Problem>
          <Button label={hasCode ? 'Create new code' : 'Create sign-in code'} onPress={create} busy={busy} />
          <Button kind="quiet" label="Cancel" onPress={close} />
        </>
      )}
    </Sheet>
  );
}

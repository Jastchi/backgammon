// Before what decides who has the account changes, the server wants to see a passkey or the current sign-in code: a
// device that is signed in may be in the wrong hands. The other side is worker/proof.ts.
import { useState } from 'react';
import { View } from 'react-native';
import { api, ApiError } from '../api';
import type { Proof } from '../contract';
import { answerPasskey, canUsePasskeys } from './passkey';
import { refreshHome, useStore } from '../store';
import { space } from '../theme';
import { T, TextButton } from '../ui';
import { CodeField } from './CodeField';

/** `prove` runs a request with the proof it needs. Show `field` above the button that starts it: null while nothing has to be typed. */
export function useProof() {
  const needed = useStore((s) => !!s.home?.me.needsProof);
  const hasCode = useStore((s) => !!s.home?.me.hasSignInCode);
  const hasKey = useStore((s) => !!s.home?.me.hasPasskey) && canUsePasskeys;
  const [byCode, setByCode] = useState(false);
  const [code, setCode] = useState('');
  const byKey = hasKey && !(byCode && hasCode);

  /** `removing`: the passkey to remove, which not every passkey may do. */
  const prove = async <V,>(work: (proof?: Proof) => Promise<V>, removing?: string): Promise<V> => {
    let proof: Proof | undefined;
    if (needed && byKey) proof = { passkey: await answerPasskey(removing ? api.passkeyRemoval(removing) : api.proofOptions()) };
    else if (needed && !hasCode) throw new Error('Do this in the browser where your passkey works.');
    else if (needed && !code.trim()) throw new Error('Enter your current sign-in code first.');
    else if (needed) proof = { code };
    try {
      return await work(proof);
    } catch (e) {
      // Another device may have added a passkey or a code since, and then this one has to ask for it.
      if (e instanceof ApiError && e.status === 403) void refreshHome();
      throw e;
    }
  };
  const field = !needed || (!hasKey && !hasCode) ? null : (
    <View style={{ gap: space.sm }}>
      {byKey ? <T v="small" dim>Your device will ask for your passkey, to make sure that it’s you.</T>
        : <CodeField label="Your current sign-in code" value={code} onChangeText={setCode} />}
      {hasKey && hasCode && <TextButton label={byKey ? 'Use my sign-in code instead' : 'Use my passkey instead'} onPress={() => setByCode(byKey)} />}
    </View>
  );
  return { prove, field, reset: () => { setByCode(false); setCode(''); } };
}

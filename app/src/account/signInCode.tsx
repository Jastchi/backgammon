import { useState } from 'react';
import { api } from '../api';
import { useProof } from './proof';
import { useCopy } from '../share';
import { refreshHome } from '../store';
import { space } from '../theme';
import { Button, T } from '../ui';
import { useAction } from '../useAction';

/** Creates a sign-in code and keeps it until `reset`; the server never shows it again. */
export function useSignInCode() {
  const [code, setCode] = useState<string | null>(null);
  const { busy, error, run, clear } = useAction();
  const { prove, field, reset } = useProof();
  const create = () => void run(async () => { setCode((await prove(api.createSignInCode)).code); void refreshHome(); });
  return { code, create, busy: !!busy, error, proof: field, reset: () => { setCode(null); clear(); reset(); } };
}

export function CodeText({ code }: { code: string }) {
  const { copy, label } = useCopy('Copy code');
  return (
    <>
      <T v="title" tabular selectable numberOfLines={1} adjustsFontSizeToFit style={{ paddingVertical: space.lg, textAlign: 'center' }}>{code}</T>
      <Button label={label} onPress={() => void copy(code)} />
    </>
  );
}

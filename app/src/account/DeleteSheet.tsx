import { api } from '../api';
import { end } from '../store';
import { Confirm } from '../ui';
import { useAction } from '../useAction';
import { useProof } from './proof';
import { useSecrets } from './useSecrets';

export function DeleteSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { busy, error, run, clear } = useAction();
  const secrets = useSecrets(visible); // the matches they are for end with the account
  const { prove, field, reset } = useProof();
  return (
    <Confirm visible={visible} onClose={() => { clear(); reset(); onClose(); }} title="Delete your account?"
      body="You resign the matches you are playing, and your name, friends and record are gone for good."
      action="Delete account" onConfirm={() => void run(async () => { await prove(api.deleteAccount); await end(); await secrets.drop(); })} busy={!!busy} error={error}>{field}</Confirm>
  );
}

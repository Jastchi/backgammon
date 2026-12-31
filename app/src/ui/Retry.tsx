import { View } from 'react-native';
import { space } from '../theme';
import { Button } from './buttons';
import { Problem } from './text';

/** Something that did not load, and a way to ask for it again; nothing while there is no problem. */
export function Retry({ problem, onRetry }: { problem?: string | null; onRetry: () => void }) {
  if (!problem) return null;
  return (
    <View style={{ gap: space.md }}>
      <Problem>{problem}</Problem>
      <Button kind="quiet" label="Try again" onPress={onRetry} />
    </View>
  );
}

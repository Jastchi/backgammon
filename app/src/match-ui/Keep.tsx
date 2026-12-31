import { Platform, View } from 'react-native';
import { saveText, useCopy } from '../share';
import { space } from '../theme';
import { Button } from '../ui';

/** One thing to keep, two ways: copied, or as a file. `file` without the ending. */
export function Keep({ label = 'Copy', file, text }: { label?: string; file: string; text: () => string }) {
  const copy = useCopy(label);
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      <View style={{ flex: 1 }}><Button kind="quiet" label={copy.label} onPress={() => void copy.copy(text())} /></View>
      {/* The phone app has no downloads; it opens the share sheet. */}
      <View style={{ flex: 1 }}><Button kind="quiet" label={Platform.OS === 'web' ? 'Download' : 'Save or send'} onPress={() => saveText(`${file}.txt`, text())} /></View>
    </View>
  );
}

import { View } from 'react-native';
import type { MatchSettings } from '../contract';
import { clockSentence, settingsText } from '../format';
import { space } from '../theme';
import { T } from '../ui';

/** What a match is played for, and how much time there is. */
export const MatchTerms = ({ settings }: { settings: MatchSettings }) => (
  <View style={{ gap: space.xs }}>
    <T v="strong">{settingsText(settings)}</T>
    <T dim>{clockSentence(settings.clock)}</T>
  </View>
);

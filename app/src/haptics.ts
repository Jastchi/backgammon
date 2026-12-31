import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const kinds = {
  lift: () => Haptics.selectionAsync(),
  land: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  hit: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  /** One step of a slider, or a switch. */
  tick: () => (Platform.OS === 'android' ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Tick) : Haptics.selectionAsync()),
  dice: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft),
};
export function haptic(kind: keyof typeof kinds) {
  if (Platform.OS !== 'web') kinds[kind]().catch(() => {}); // not every device can
}

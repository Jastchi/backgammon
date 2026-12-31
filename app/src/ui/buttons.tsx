import { ActivityIndicator, Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { color, radius, space } from '../theme';
import { Icon, type IconName } from './icons';
import { T } from './text';

type ButtonKind = 'primary' | 'quiet' | 'danger';
export function Button({ label, icon, onPress, kind = 'primary', small, disabled, busy, accessibilityLabel = label, style }: {
  label: string;
  /** Shown instead of the label, which then only names the button. */
  icon?: IconName; onPress: () => void; kind?: ButtonKind; small?: boolean; disabled?: boolean; busy?: boolean;
  /** When `label` alone does not say what it acts on, as in a list. */
  accessibilityLabel?: string; style?: StyleProp<ViewStyle>;
}) {
  const fg = kind === 'primary' ? '#fff' : kind === 'danger' ? color.coral : color.ink;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} aria-busy={!!busy}
      disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [{
        minHeight: small ? 44 : 54, borderRadius: small ? 12 : radius.control, paddingHorizontal: small ? space.md : space.lg, alignItems: 'center', justifyContent: 'center',
        backgroundColor: kind === 'primary' ? color.ink : pressed ? color.press : color.card,
        borderWidth: kind === 'primary' ? 0 : 1, borderColor: color.line,
        opacity: disabled ? 0.35 : pressed && kind === 'primary' ? 0.85 : 1,
      }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} tint={fg} /> : <T v="strong" tone={fg} numberOfLines={1}>{label}</T>}
    </Pressable>
  );
}

/** An action in words where a button would be too loud. */
export const TextButton = ({ label, onPress, tone, disabled, accessibilityLabel = label, style }: {
  label: string; onPress: () => void; tone?: string; disabled?: boolean; accessibilityLabel?: string; style?: StyleProp<ViewStyle>;
}) => (
  <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} disabled={disabled} onPress={onPress} hitSlop={{ left: 8, right: 8 }}
    style={({ pressed }) => [{ minHeight: 44, justifyContent: 'center', alignItems: 'center', opacity: disabled ? 0.35 : pressed ? 0.5 : 1 }, style]}>
    <T v="strong" tone={tone}>{label}</T>
  </Pressable>
);

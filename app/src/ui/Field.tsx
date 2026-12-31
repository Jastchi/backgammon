import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { color, font, radius, space } from '../theme';
import { Problem, T } from './text';

/** `title` shows the label above the field; without it only screen readers get it. */
/** `count` stands faintly in the field itself, behind what is typed; say the same in words nearby, because screen readers skip it. */
/** `value` is only where the text starts. Passing later ones on, even as defaultValue, makes iOS drop letters typed quickly. */
export function Field({ label, title, count, error, style, value, ...rest }: TextInputProps & { label: string; title?: boolean; count?: string | null; error?: string | null }) {
  const [initial] = useState(value);
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      {title && <T v="strong">{label}</T>}
      <View>
      <TextInput defaultValue={initial} accessibilityLabel={label} placeholderTextColor={color.dim} autoCapitalize="none" autoCorrect={false} maxFontSizeMultiplier={1.4}
        onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} {...rest}
        style={[{ height: 56, borderRadius: radius.control, borderWidth: 1.5, borderColor: error ? color.coral : focus ? color.ink : color.line, backgroundColor: color.card,
          paddingHorizontal: space.lg, fontFamily: font.medium, fontSize: 18, color: color.ink, outlineWidth: 0 }, !!count && { paddingRight: 88 }, style]} />
      {!!count && (
        <View aria-hidden pointerEvents="none" style={{ position: 'absolute', right: space.lg, top: 0, bottom: 0, justifyContent: 'center' }}>
          <T dim maxFontSizeMultiplier={1.4}>{count}</T>
        </View>
      )}
      </View>
      <Problem>{error}</Problem>
    </View>
  );
}

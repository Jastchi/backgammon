import { Text, type TextProps, type TextStyle } from 'react-native';
import { color, font } from '../theme';

const type = {
  display: { fontFamily: font.bold, fontSize: 34, lineHeight: 38, letterSpacing: -0.8 },
  title: { fontFamily: font.bold, fontSize: 24, lineHeight: 29, letterSpacing: -0.4 },
  strong: { fontFamily: font.semibold, fontSize: 17, lineHeight: 22, letterSpacing: -0.1 },
  body: { fontFamily: font.regular, fontSize: 17, lineHeight: 24 },
  small: { fontFamily: font.medium, fontSize: 14, lineHeight: 19 },
} satisfies Record<string, TextStyle>;

export function T({ v = 'body', dim, tone, tabular, style, ...rest }: TextProps & {
  v?: keyof typeof type; dim?: boolean; tone?: string; tabular?: boolean;
}) {
  return (
    <Text maxFontSizeMultiplier={1.4} {...rest}
      style={[type[v], { color: tone ?? (dim ? color.dim : color.ink) }, tabular && { fontVariant: ['tabular-nums'] }, style]} />
  );
}

/** What went wrong and what to do about it. */
export const Problem = ({ children }: { children?: string | null }) => (
  children ? <T v="small" tone={color.coral} accessibilityLiveRegion="polite" accessibilityRole="alert">{children}</T> : null
);

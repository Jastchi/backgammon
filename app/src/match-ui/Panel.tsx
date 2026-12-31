import type { ReactNode } from 'react';
import { View } from 'react-native';
import { color, space } from '../theme';
import { Button, T } from '../ui';

/** Everything below the board has a fixed height, so that the board never moves. `bottom` is the safe area. */
interface Frame { height: number; bottom: number; compact?: boolean }

/** One line saying what is going on, and up to two buttons under it. Without buttons the line stands alone in the middle. */
export function Actions({ height, bottom, compact, status, describe, error, children }: Frame & {
  status: string; describe?: string; error?: string | null; children?: ReactNode;
}) {
  return (
    <View style={{ height: height + bottom, paddingBottom: bottom, paddingHorizontal: space.gutter, justifyContent: 'center', gap: compact ? 6 : space.sm }}>
      <T v={children ? 'small' : 'body'} tone={error ? color.coral : children ? color.ink : color.dim} numberOfLines={children && !error ? 1 : 2}
        accessibilityLiveRegion="polite" accessibilityLabel={error ?? describe ?? status} style={{ textAlign: 'center' }}>
        {error ?? status}
      </T>
      {!!children && <View style={{ flexDirection: 'row', gap: space.sm }}>{children}</View>}
    </View>
  );
}

/** Takes the place of your strip and the actions when a game is not running. */
export function Panel({ height, bottom, compact, title, detail, note, error, children }: Frame & {
  title: string; detail: string;
  /** A line of its own that is never cut off, whatever the detail needs. */
  note?: string | null; error?: string | null; children?: ReactNode;
}) {
  return (
    <View style={{ height: height + bottom, paddingBottom: bottom, paddingHorizontal: space.gutter, justifyContent: 'center', gap: compact ? space.sm : space.md }}>
      <View>
        <View accessibilityLiveRegion="polite">
          {/* A long name would push the news itself out of the line. */}
          <T v={compact || title.length > 24 ? 'strong' : 'title'} numberOfLines={1} accessibilityRole="header" style={{ textAlign: 'center' }}>{title}</T>
          <T v="small" dim={!error} tone={error ? color.coral : undefined} tabular numberOfLines={!children ? 3 : note && compact ? 1 : 2} style={{ textAlign: 'center' }}>{error ?? detail}</T>
        </View>
        {/* It counts down, so it must not be read out at every change. */}
        {!!note && <T v="small" dim tabular numberOfLines={1} style={{ textAlign: 'center' }}>{note}</T>}
      </View>
      {!!children && <View style={{ flexDirection: 'row', gap: space.sm }}>{children}</View>}
    </View>
  );
}

/** A button in a row under the board; `wide` gives the main one more room. */
export function RowButton({ wide, compact, style, ...rest }: Parameters<typeof Button>[0] & { wide?: boolean; compact?: boolean }) {
  return <Button {...rest} style={[{ flex: wide ? 2 : 1, paddingHorizontal: space.sm }, compact && { minHeight: 46 }, style]} />;
}

type Step = Pick<Parameters<typeof Button>[0], 'label' | 'onPress' | 'disabled'>;
/** Back, something in the middle, and on. */
export function Stepper({ compact, back, main, on }: { compact: boolean; back: Step; main: Step; on: Step }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      <RowButton compact={compact} kind="quiet" icon="back" {...back} />
      <RowButton compact={compact} wide {...main} />
      <RowButton compact={compact} kind="quiet" icon="chevron" {...on} />
    </View>
  );
}

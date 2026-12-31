import { useRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView } from 'react-native';
import Animated, { ReduceMotion, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, maxColumn, radius, space } from '../theme';
import { useHold } from '../update';
import { Button } from './buttons';
import { ease } from './motion';
import { Problem, T } from './text';

const web = Platform.OS === 'web';

/** Bottom sheet for short decisions inside a screen. */
export function Sheet({ visible, onClose, title, label = title, children }: {
  visible: boolean; onClose: () => void; title: string;
  /** What a screen reader calls the sheet, if its title changes or is a question. */
  label?: string; children: ReactNode;
}) {
  const inset = useSafeAreaInsets();
  // While it fades out it keeps saying what it said, though closing has already reset what is behind it.
  const content = <><T v="title" accessibilityRole="header">{title}</T>{children}</>;
  const shown = useRef(content);
  useHold(visible);
  if (visible) shown.current = content;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={web ? undefined : 'padding'} style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ position: 'absolute', inset: 0, backgroundColor: color.scrim }} />
        <Animated.View entering={SlideInDown.duration(280).easing(ease).reduceMotion(ReduceMotion.System)} accessibilityViewIsModal aria-label={label} pointerEvents={visible ? 'auto' : 'none'}
          style={{ width: '100%', maxWidth: maxColumn, flexShrink: 1, marginTop: inset.top + space.lg, backgroundColor: color.paper, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: 'hidden' }}>
          {/* Scrolls only where it does not fit: short phones, large text. */}
          <ScrollView alwaysBounceVertical={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}
            contentContainerStyle={{ paddingHorizontal: space.gutter, paddingTop: space.xl, paddingBottom: Math.max(inset.bottom, space.lg) + space.sm, gap: space.md }}>
            {shown.current}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** What a sheet is about, above its buttons. */
export const Intro = ({ children }: { children: ReactNode }) => <T dim style={{ marginBottom: space.sm }}>{children}</T>;

/** A sheet that asks before something that cannot be taken back. */
export function Confirm({ visible, onClose, title, body, action, onConfirm, busy, error, children }: {
  visible: boolean; onClose: () => void; title: string; body: string; action: string; onConfirm: () => void; busy?: boolean; error?: string | null; children?: ReactNode;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <Intro>{body}</Intro>
      {children}
      <Problem>{error}</Problem>
      <Button kind="danger" label={action} onPress={onConfirm} busy={busy} />
      <Button kind="quiet" label="Cancel" onPress={onClose} />
    </Sheet>
  );
}

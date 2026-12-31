import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, maxColumn, space } from '../theme';
import { IconButton } from './icons';
import { T } from './text';

const web = Platform.OS === 'web';

/** Names the browser tab while the screen is in front. */
export function usePageTitle(title?: string) {
  useFocusEffect(useCallback(() => {
    if (web) document.title = title && title !== 'Backgammon' ? `${title} · Backgammon` : 'Backgammon';
  }, [title]));
}
function useEscape(onEscape?: () => void) {
  useFocusEffect(useCallback(() => {
    if (!web || !onEscape) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) onEscape(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onEscape]));
}

/**
 * Page frame: safe areas, a phone-width column, a pinned footer, and one of three tops:
 * a bar (`title`, `onBack`, `right`), a `large` title for tabs, or a full-bleed `hero`.
 */
export function Screen({ title, pageTitle = title, large, onBack, backIcon = 'back', right, hero, footer, onRefresh, children }: {
  title?: string; pageTitle?: string; large?: boolean; onBack?: () => void; backIcon?: 'back' | 'close'; right?: ReactNode; hero?: ReactNode;
  footer?: ReactNode; onRefresh?: () => Promise<unknown>; children: ReactNode;
}) {
  const inset = useSafeAreaInsets();
  const [pulling, setPulling] = useState(false);
  // The footer only needs a line above it while something can be hidden underneath.
  const [size, setSize] = useState({ view: 0, content: 0 });
  const overflows = size.content > size.view + 1;
  // Under a hero sits a short form: while typing, its button and its error stay in sight too, not only the field.
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const isForm = !!hero;
  const showForm = useCallback(() => { if (isForm && Keyboard.isVisible()) scroller.current?.scrollToEnd(); }, [isForm]);
  useEffect(() => {
    if (web) return;
    const shown = Keyboard.addListener('keyboardDidShow', showForm);
    return () => shown.remove();
  }, [showForm]);
  usePageTitle(pageTitle);
  useEscape(backIcon === 'close' ? onBack : undefined);
  const column = { width: '100%', maxWidth: maxColumn, alignSelf: 'center' } as const;
  const refresh = onRefresh && !web ? (
    <RefreshControl refreshing={pulling} tintColor={color.dim} colors={[color.ink]}
      onRefresh={() => { setPulling(true); void onRefresh().finally(() => setPulling(false)); }} />
  ) : undefined;
  return (
    <KeyboardAvoidingView behavior={web ? undefined : 'padding'} style={{ flex: 1, backgroundColor: color.paper, paddingTop: hero ? 0 : inset.top }}>
      {!large && !hero && (onBack || right || title) && (
        <View style={[column, { height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm }]}>
          <View style={{ width: 44 }}>{onBack && <IconButton name={backIcon} label={backIcon === 'back' ? 'Back' : 'Close'} onPress={onBack} />}</View>
          <T v="strong" accessibilityRole="header" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{title}</T>
          <View style={{ width: 44 }}>{right}</View>
        </View>
      )}
      <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" refreshControl={refresh} style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}
        onLayout={(e) => { const view = e.nativeEvent.layout.height; setSize((s) => ({ ...s, view })); }}
        onContentSizeChange={(_, content) => { setSize((s) => ({ ...s, content })); if (!web) showForm(); }}>
        {hero}
        <View style={[column, { flexGrow: 1, paddingHorizontal: space.gutter, paddingBottom: space.xl }]}>
          {large && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.lg }}>
              <T v="display" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>{title}</T>
              {right}
            </View>
          )}
          {children}
        </View>
      </ScrollView>
      {footer && (
        <View style={{ borderTopWidth: 1, borderTopColor: overflows ? color.line : 'transparent' }}>
          {/* On a tab the bar below already keeps clear of the home indicator. */}
          <View style={[column, { paddingHorizontal: space.gutter, paddingTop: space.md, paddingBottom: large ? space.md : Math.max(inset.bottom, space.lg), gap: space.sm }]}>{footer}</View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

/** A screen that has only something to say, and what to do about it. */
export function MessageScreen({ title, body, onBack, footer }: { title: string; body: string; onBack?: () => void; footer: ReactNode }) {
  return (
    <Screen pageTitle={title} onBack={onBack} footer={footer}>
      <View style={{ flex: 1, justifyContent: 'center', gap: space.sm }}>
        <T v="title" accessibilityRole="header">{title}</T>
        <T dim>{body}</T>
      </View>
    </Screen>
  );
}

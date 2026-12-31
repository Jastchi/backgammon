import { HankenGrotesk_400Regular } from '@expo-google-fonts/hanken-grotesk/400Regular';
import { HankenGrotesk_500Medium } from '@expo-google-fonts/hanken-grotesk/500Medium';
import { HankenGrotesk_600SemiBold } from '@expo-google-fonts/hanken-grotesk/600SemiBold';
import { HankenGrotesk_700Bold } from '@expo-google-fonts/hanken-grotesk/700Bold';
import { useFonts } from 'expo-font';
import { router, Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Banner } from '../Banner';
import { watchDice } from '../fair-dice';
import { checkNotifications } from '../notifications';
import { restore, useStore } from '../store';
import { color } from '../theme';
import { Button, MessageScreen } from '../ui';
import { keepUpToDate } from '../update';
import '../install';

SplashScreen.preventAutoHideAsync();

/** Without this, an error while drawing a screen closes the whole app on phones. */
function ScreenErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <MessageScreen title="This screen could not be shown" body="Your matches are safe. Try again, or go back to them." footer={(
      <>
        <Button label="Try again" onPress={() => void retry()} />
        <Button kind="quiet" label="Go to your matches" onPress={() => router.replace('/')} />
      </>
    )} />
  );
}
export const unstable_settings = { screenErrorBoundary: ScreenErrorBoundary };

export default function Root() {
  const [fonts, fontError] = useFonts({ HankenGrotesk_400Regular, HankenGrotesk_500Medium, HankenGrotesk_600SemiBold, HankenGrotesk_700Bold });
  const token = useStore((s) => s.token);
  useEffect(() => { void restore(); keepUpToDate(); }, []);
  useEffect(() => watchDice(), []);
  // Undefined until something is known; what was kept from the last time can hold an older key than the server has now.
  const pushKey = useStore((s) => s.home?.pushKey);
  useEffect(() => { if (token && pushKey !== undefined) checkNotifications().catch(() => {}); }, [token, pushKey]);
  const ready = (fonts || !!fontError) && token !== undefined;
  useEffect(() => { if (ready) SplashScreen.hide(); }, [ready]);
  if (!ready) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: color.paper }}>
      <Stack screenOptions={{ headerShown: false, statusBarStyle: 'dark', contentStyle: { backgroundColor: color.paper } }}>
        <Stack.Protected guard={!!token}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="new" options={{ presentation: 'modal' }} />
          <Stack.Screen name="player/[id]" />
          {/* Its slider is dragged sideways too. */}
          <Stack.Screen name="replay/[code]" options={{ gestureEnabled: false, animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={!token}>
          <Stack.Screen name="welcome" />
        </Stack.Protected>
        {/* Invite links work before there is an account, also when someone copied the address of the match itself. */}
        <Stack.Screen name="match/[code]" options={{ gestureEnabled: false }} />
        <Stack.Screen name="j/[code]" />
        <Stack.Screen name="add/[code]" />
      </Stack>
      <Banner />
    </GestureHandlerRootView>
  );
}

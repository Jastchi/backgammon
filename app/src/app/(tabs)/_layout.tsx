import { Tabs } from 'expo-router';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../../store';
import { color, font, maxColumn } from '../../theme';
import { Icon, type IconName } from '../../ui';

// Amber is kept for "your move".
const badge = { backgroundColor: color.amber, color: color.ink, fontFamily: font.bold, fontSize: 12 };

export default function TabsLayout() {
  const waiting = useStore((s) => s.home?.matches.filter((m) => m.yourMove || m.incoming).length ?? 0);
  const requests = useStore((s) => s.home?.requests.length ?? 0);
  const inset = useSafeAreaInsets();
  const window = useWindowDimensions();
  // Same column as the page above it.
  const aside = Math.max(0, (window.width - maxColumn) / 2);
  // A low window, as on a phone turned sideways, has no height to give away.
  const low = window.height < 500;
  const tab = (title: string, icon: IconName, badge = 0) => ({
    title,
    tabBarIcon: ({ color: tint }: { color: unknown }) => <Icon name={icon} tint={tint as string} size={26} />,
    tabBarBadge: badge || undefined,
  });
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: color.ink,
      tabBarInactiveTintColor: color.dim,
      tabBarLabelPosition: low ? 'beside-icon' : 'below-icon',
      tabBarLabelStyle: { fontFamily: font.semibold, fontSize: 12 },
      // Like a system tab bar: its labels keep their size.
      tabBarAllowFontScaling: false,
      tabBarStyle: { height: (low ? 46 : 62) + inset.bottom, paddingTop: low ? 0 : 6, paddingHorizontal: aside, backgroundColor: color.card, borderTopColor: color.line },
      tabBarBadgeStyle: badge,
      sceneStyle: { backgroundColor: color.paper },
    }}>
      <Tabs.Screen name="index" options={tab('Play', 'play', waiting)} />
      <Tabs.Screen name="friends" options={{ ...tab('Friends', 'friends', requests), tabBarBadgeStyle: { ...badge, backgroundColor: color.ink, color: '#fff' } }} />
      <Tabs.Screen name="profile" options={tab('Profile', 'profile')} />
    </Tabs>
  );
}

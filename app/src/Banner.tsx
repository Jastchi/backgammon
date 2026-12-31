import { router, usePathname, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeOutUp, ReduceMotion, SlideInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dismissNews, useStore } from './store';
import { color, maxColumn, radius, space } from './theme';
import { IconButton, Who } from './ui';

const SHOWN_MS = 7000;

/** News from elsewhere while the app is open, over whatever is on the screen. */
export function Banner() {
  const news = useStore((s) => s.news);
  const here = usePathname();
  const inset = useSafeAreaInsets();
  // The first tab lists all of it, and a match, its replay, its analysis and its dice show what happens in it.
  const known = !!news && (here === '/' || here.replace(/^\/(replay|analysis|dice)\//, '/match/') === news.path);
  useEffect(() => {
    if (!news) return;
    if (known) return dismissNews();
    const t = setTimeout(dismissNews, SHOWN_MS);
    return () => clearTimeout(t);
  }, [news, known]);
  if (!news || known) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: inset.top + space.sm, left: space.md, right: space.md, alignItems: 'center' }}>
      <Animated.View key={news.path + news.body} entering={SlideInUp.duration(260).reduceMotion(ReduceMotion.System)} exiting={FadeOutUp.duration(160).reduceMotion(ReduceMotion.System)}
        style={{ width: '100%', maxWidth: maxColumn - 2 * space.md, flexDirection: 'row', alignItems: 'center', backgroundColor: color.card, borderRadius: radius.card, boxShadow: '0 6px 24px rgba(16,24,32,0.28)', paddingRight: space.xs }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${news.title}: ${news.body} Open`} accessibilityLiveRegion="polite"
          onPress={() => { dismissNews(); router.navigate(news.path as Href); }} style={{ flex: 1, padding: space.md }}>
          <Who name={news.title} detail={news.body} lines={2} size={40} />
        </Pressable>
        <IconButton name="close" label="Dismiss" onPress={dismissNews} />
      </Animated.View>
    </View>
  );
}

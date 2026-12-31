import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { CheckerFace } from '../board/Checker';
import { actor, type Match } from '../match';
import { pipCount, type Color, type Position } from '../rules';
import type { Presence } from '../contract';
import { plural } from '../format';
import { PresencePill } from '../PresencePill';
import { color, space } from '../theme';
import { Icon, T } from '../ui';
import { Clock } from './Clock';

/** One player beside the board. With `profile`, their id, the name opens the page about you and them. `children` go to the right of the name. */
export function PlayerStrip({ match, position, of, yours, name, profile, presence, height, compact, children }: {
  match: Match; position: Position; of: Color; yours?: boolean; name: string; profile?: string; presence?: Partial<Presence> | null; height: number; compact?: boolean; children?: ReactNode;
}) {
  const pips = pipCount(position, of);
  const who = (
    <View style={{ flex: profile ? undefined : 1, flexDirection: compact ? 'row' : 'column', alignItems: compact ? 'baseline' : undefined, columnGap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}>
        <T v="strong" numberOfLines={1} style={{ flexShrink: 1 }}>{name}</T>
        {profile && <Icon name="chevron" size={16} tint={color.dim} />}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <T v="small" dim tabular numberOfLines={1} style={{ flexShrink: 0 }}>{plural(pips, 'pip')}</T>
        {presence && <PresencePill {...presence} short={compact || !!match.clock} bare={compact && !!match.clock} />}
      </View>
    </View>
  );
  return (
    <View style={{ height, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.gutter }}>
      <CheckerFace r={11} yours={!!yours} flat />
      {profile ? (
        // No label of its own: screen readers read the name, pips and presence inside it.
        <Pressable accessibilityRole="button" accessibilityHint="Opens every match between you" onPress={() => router.navigate(`/player/${profile}`)}
          style={({ pressed }) => ({ flex: 1, alignSelf: 'stretch', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>{who}</Pressable>
      ) : who}
      {children}
      {match.length > 1 && (
        <T v="strong" tabular accessibilityLabel={`Score ${match.score[of]}`} maxFontSizeMultiplier={1.2} style={{ fontSize: 22, lineHeight: 28 }}>{match.score[of]}</T>
      )}
      {actor(match) !== null && <Clock match={match} of={of} name={name} compact={compact} />}
    </View>
  );
}

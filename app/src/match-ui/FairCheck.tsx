import { router } from 'expo-router';
import { Linking, View } from 'react-native';
import { ORIGIN } from '../api';
import type { MatchView } from '../contract';
import { checkCode, checkPrompt } from '../fair';
import { space } from '../theme';
import { Group, Row, T } from '../ui';
import { Keep } from './Keep';
import { madeSentence, useMade } from './OwnSecret';

/**
 * For a match with fair dice. Each phone checks every number as it arrives; the copied text lets someone check the whole
 * match without the app.
 */
export function FairCheck({ view }: { view: MatchView }) {
  const { creator, joiner, events } = view.fair!;
  const anchors = { w: creator, b: joiner! };
  const own = useMade(creator, joiner!);
  return (
    <View style={{ gap: space.sm }}>
      <Group title="Provably fair dice">
        <Row title={checkCode(creator, joiner!)} detail="Check code" />
        <Row title="How the dice work" detail="Step by step" onPress={() => router.navigate('/how-dice-work')} />
        <Row title="Technical details" detail="The published method, for experts" onPress={() => void Linking.openURL(`${ORIGIN}/fair-dice.txt`)} />
      </Group>
      {own && <T v="small" dim selectable>{madeSentence(own.made)}</T>}
      <T v="small" dim>Your phone checks every roll. For a second opinion, copy the match data into an AI assistant you trust.</T>
      <Keep label="Copy for AI" file={`backgammon-${view.code}-check`} text={() => checkPrompt(view.code, { settings: view.settings, anchors, events })} />
      <T v="small" dim>This only works if you both use the official app.</T>
    </View>
  );
}

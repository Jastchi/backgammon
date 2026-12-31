import { useState } from 'react';
import { View } from 'react-native';
import { checkCode } from '../fair';
import { space } from '../theme';
import { T } from '../ui';
import { Help } from './Help';
import { Keep } from './Keep';
import { madeSentence, useMade } from './OwnSecret';

/** The check code of a fair match, for both players to compare once. */
export function CheckCode({ code, creator, joiner }: { code: string; creator: string; joiner: string }) {
  const check = checkCode(creator, joiner);
  const [help, setHelp] = useState(false);
  const own = useMade(creator, joiner);
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flexShrink: 1 }}>
          <T v="small" dim>Check code</T>
          <T v="title" selectable>{check}</T>
        </View>
        <Help label="What the check code means" open={help} onPress={() => setHelp(!help)} />
      </View>
      {help && (
        <View accessibilityLiveRegion="polite" style={{ gap: space.xs }}>
          <T v="small" dim>Each phone’s secret list is half of every roll. One half alone says nothing.</T>
          <T v="small" dim>The code is made from both lists. Same code on both phones means nobody swapped one.</T>
        </View>
      )}
      {own && <T v="small" dim selectable>{madeSentence(own.made)}</T>}
      <Keep file={`backgammon-${code}-code`} text={() => `Backgammon match ${code}\nCheck code: ${check}\n${own ? `Your seal: ${own.seal}\n${madeSentence(own.made)}\n` : ''}`} />
    </View>
  );
}

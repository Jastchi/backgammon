import { useState } from 'react';
import { View } from 'react-native';
import { fairSentence } from '../format';
import { space } from '../theme';
import { T, TextButton, Toggle } from '../ui';
import { Help } from './Help';
import { OwnSecret } from './OwnSecret';
import { router } from 'expo-router';

/** Fair dice with a "?" that explains them. Without `onChange` they are already on and only named. */
export function FairSwitch({ value = true, onChange }: { value?: boolean; onChange?: (v: boolean) => void }) {
  const [help, setHelp] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Help label="How provably fair dice work" open={help} onPress={() => setHelp(!help)} />
        <View style={{ flex: 1 }}>
          {onChange ? <Toggle label="Provably fair dice" value={value} onChange={onChange} /> : <T>Provably fair dice</T>}
        </View>
      </View>
      {value && <OwnSecret />}
      {help && (
        <>
          <T v="small" dim>{fairSentence}</T>
          <TextButton label="How the dice work" onPress={() => router.navigate('/how-dice-work')} />
        </>
      )}
    </View>
  );
}

import { View } from 'react-native';
import { EnterForm, Front } from '../front';
import { startsSignedOut } from '../install';
import { space } from '../theme';
import { T } from '../ui';

export default function Welcome() {
  return (
    <Front pageTitle="Backgammon">
      <View style={{ gap: space.sm }}>
        <T v="display" accessibilityRole="header">Backgammon</T>
        <T dim>Play your friends, one move at a time or against the clock.</T>
        {startsSignedOut() && <T dim>Already playing in your browser? Sign in with your passkey or a sign-in code. You can create both there, under Profile.</T>}
      </View>
      <EnterForm action="Start playing" />
    </Front>
  );
}

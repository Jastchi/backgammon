import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { OWN_MIN, ownLength, ownProblem } from '../fair';
import { madeFor, ownText } from '../fair-dice';
import { space } from '../theme';
import { Field, T, TextButton } from '../ui';

/** Lets a player choose their own secret for fair dice, for those who would rather not have the phone choose it. */
export function OwnSecret() {
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    void ownText.read().then((t) => { setText(t); if (t) setOpen(true); });
  }, []);
  if (text === null) return null;
  if (!open) return <TextButton label="Type my own secret" onPress={() => setOpen(true)} />;
  const problem = text.trim() ? ownProblem(text) : null;
  const length = ownLength(text);
  return (
    <View style={{ gap: space.sm }}>
      <Field title label="My own secret" value={text} placeholder={`At least ${OWN_MIN} characters`} count={length > 0 && length < OWN_MIN ? `${length} of ${OWN_MIN}` : null} autoComplete="off" onChangeText={(t) => { setText(t); void ownText.write(t); }} />
      <T v="small" dim accessibilityLiveRegion="polite">
        {problem ?? 'Type something random, not a sentence or a date. Your fair matches use it, with the date and time added. Empty: the phone chooses.'}
      </T>
    </View>
  );
}

/** The time added to a typed secret, for the list behind one of these seals; null if this phone chose the secret. */
export function useMade(creator: string, joiner: string) {
  const [own, setOwn] = useState<Awaited<ReturnType<typeof madeFor>>>(null);
  useEffect(() => { void madeFor([creator, joiner]).then(setOwn); }, [creator, joiner]);
  return own;
}
export const madeSentence = (made: string) => `Your own secret: your text, a space, and ${made}`;

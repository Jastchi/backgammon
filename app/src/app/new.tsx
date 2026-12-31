import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { MatchSettings } from '../contract';
import * as fairDevice from '../fair-dice';
import { byPresence, clockSentence, duration, lengthText } from '../format';
import { goBack } from '../nav';
import { FairSwitch } from '../match-ui/FairSwitch';
import { DEFAULT_CLOCK, lastSettings, rememberSettings } from '../settings';
import { receive, useStore } from '../store';
import { color, space } from '../theme';
import { Avatar, Button, Icon, Problem, Screen, StepSlider, T, Toggle } from '../ui';
import { useHold } from '../update';
import { useAction, useIfHere } from '../useAction';

const LENGTHS = [1, 3, 5, 7, 9, 11] as const;
const PER_MOVE = [0, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300];
const BANK = [0, 1, 2, 3, 5, 7, 10, 15, 20, 30].map((min) => min * 60);
const orOff = (seconds: number) => (seconds ? duration(seconds) : 'Off');

/** On iOS this is a card below the status bar, so its safe area is measured from the card and not from the screen. */
export default function NewMatchCard() {
  return <SafeAreaProvider><NewMatch /></SafeAreaProvider>;
}

function NewMatch() {
  useHold(true);
  const params = useLocalSearchParams<{ friend?: string }>();
  const friends = useStore((s) => s.home?.friends);
  const [friendId, setFriendId] = useState<string | null>(params.friend ?? null);
  const [length, setLength] = useState<MatchSettings['length']>(lastSettings().length);
  const [timed, setTimed] = useState(!!lastSettings().clock);
  const [time, setTime] = useState(lastSettings().lastClock);
  const [fair, setFair] = useState(!!lastSettings().fair);
  const { busy, error, run } = useAction();
  const ifHere = useIfHere();

  const friend = friends?.find((f) => f.id === friendId);
  const clock = timed ? time : null;
  // A time limit with nothing in it is no limit: turning one part off brings the other one back.
  const setPerMove = (perMove: number) => setTime((t) => ({ perMove, bank: perMove || t.bank ? t.bank : DEFAULT_CLOCK.bank }));
  const setBank = (bank: number) => setTime((t) => ({ bank, perMove: bank || t.perMove ? t.perMove : DEFAULT_CLOCK.perMove }));

  const create = () => run(async () => {
    const match = await fairDevice.create({ length, clock, fair }, friend?.id);
    rememberSettings({ length, clock, fair, lastClock: time });
    receive(match);
    ifHere(() => router.replace(`/match/${match.code}`));
  });

  return (
    <Screen title="New match" onBack={goBack} backIcon="close"
      footer={<><Problem>{error}</Problem><Button label={friend ? `Challenge ${friend.name}` : 'Create invite link'} onPress={() => void create()} busy={!!busy} /></>}>
      <View style={{ gap: space.xl, paddingTop: space.sm }}>
        {!!friends?.length && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel="Opponent"
            style={{ marginHorizontal: -space.gutter, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: space.gutter - space.sm }}>
            <Opponent label="By link" selected={!friend} onPress={() => setFriendId(null)}>
              <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: color.card, alignItems: 'center', justifyContent: 'center' }}><Icon name="link" /></View>
            </Opponent>
            {[...friends].sort(byPresence).map((f) => (
              <Opponent key={f.id} label={f.name} selected={f.id === friendId} onPress={() => setFriendId(f.id)}>
                <Avatar name={f.name} size={56} online={f.online} />
              </Opponent>
            ))}
          </ScrollView>
        )}
        <View>
          <StepSlider label="Length" values={LENGTHS} value={length} onChange={setLength} format={lengthText} />
          <T v="small" dim>{length === 1 ? 'One game, without the doubling cube.' : `First to ${length} points. Gammons and the cube count.`}</T>
        </View>
        <View style={{ height: 1, backgroundColor: color.line }} />
        <Animated.View layout={LinearTransition.duration(200)} style={{ gap: space.lg }}>
          <Toggle label="Time limit" value={timed} onChange={setTimed} />
          {timed && (
            <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(120)} style={{ gap: space.md }}>
              <StepSlider label="Per move" values={PER_MOVE} value={time.perMove} onChange={setPerMove} format={orOff} />
              <StepSlider label="Bank per game" values={BANK} value={time.bank} onChange={setBank} format={orOff} />
            </Animated.View>
          )}
          {/* Two lines are always reserved, so nothing moves while a slider does. */}
          <T dim accessibilityLiveRegion="polite" style={{ minHeight: 48 }}>{clockSentence(clock)}</T>
        </Animated.View>
        <Animated.View layout={LinearTransition.duration(200)} style={{ gap: space.xl }}>
          <View style={{ height: 1, backgroundColor: color.line }} />
          <FairSwitch value={fair} onChange={setFair} />
        </Animated.View>
      </View>
    </Screen>
  );
}

function Opponent({ label, selected, onPress, children }: { label: string; selected: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={label} aria-checked={selected} onPress={onPress}
      style={{ width: 84, alignItems: 'center', gap: space.sm, paddingVertical: space.xs }}>
      <View style={{ padding: 3, borderRadius: 40, borderWidth: 2.5, borderColor: selected ? color.ink : 'transparent' }}>{children}</View>
      <T v="small" tone={selected ? color.ink : color.dim} numberOfLines={1} style={{ maxWidth: 80 }}>{label}</T>
    </Pressable>
  );
}

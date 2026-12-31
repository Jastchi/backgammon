// The fair dice, one step at a time, worked out by the same functions a real match uses.
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { DieFace } from '../board/Dice';
import { checkCode, linkAt } from '../fair';
import { newSecret } from '../fair-dice';
import { goBack } from '../nav';
import { dieText, usableByte } from '../fair-roll';
import { sha256Hex } from '../sha256';
import { color, space } from '../theme';
import { Button, Group, Row, Screen, T, TextButton } from '../ui';

// Enough to recognise a value from one screen to the next.
const short = (hex: string) => `${hex.slice(0, 4)}…`;

function makeExample() {
  const [mine, hers] = [newSecret(), newSecret()];
  // Number 1 is worked out once; scrambled, it gives number 0, and that gives the seal.
  const next = { w: linkAt(mine, 1), b: linkAt(hers, 1) };
  const links = { w: sha256Hex(next.w), b: sha256Hex(next.b) };
  const anchors = { w: sha256Hex(links.w), b: sha256Hex(links.b) };
  // Game 1, its first roll; the two dice differ only in the last digit of the label.
  const dice = [0, 1].map((die) => {
    const text = dieText(anchors, 0, `1.0.0.${die}`, links);
    const hash = sha256Hex(text);
    const byte = usableByte(hash);
    return { text, hash, byte, value: (byte % 6) + 1 };
  });
  return { secret: mine, anchors, links, next, dice };
}

type Example = ReturnType<typeof makeExample>;
/** One box of a picture: what it is, its value, and whether it fits. */
function Box({ name, value }: { name: string; value: string }) {
  return <Group><Row title={value} detail={name} /></Group>;
}
const Arrow = ({ label }: { label: string }) => <T v="small" dim style={{ textAlign: 'center' }}>{`↓  ${label}`}</T>;

/** The line a die comes from, for whoever wants to scramble it with a tool of their own. */
function ByHand({ die }: { die: Example['dice'][number] }) {
  const [open, setOpen] = useState(false);
  if (!open) return <TextButton label="Check die 1 yourself" onPress={() => setOpen(true)} />;
  return (
    <View style={{ gap: space.xs }}>
      <T v="small" dim>{`Put this line into any SHA-256 tool. The result starts ${die.hash.slice(0, 4)}.`}</T>
      <T v="small" selectable>{die.text}</T>
    </View>
  );
}

/** The five steps, which the screens after the first one show one by one. */
const MAP = [
  ['Your list', 'One secret number makes all the others'],
  ['Seals', 'Both lists are fixed before the first roll'],
  ['A roll', 'Each phone shows one number'],
  ['The dice', 'Both numbers make the dice'],
  ['The check', 'Each number must fit the one before'],
];

const STEPS: { title: string; text: string; body: (x: Example) => ReactNode }[] = [
  {
    title: 'The five steps',
    text: 'Your phone and Anna’s phone make every roll together.',
    body: () => (
      <Group>{MAP.map(([name, what], i) => <Row key={name} left={<T v="title" dim>{i + 1}</T>} title={name} detail={what} />)}</Group>
    ),
  },
  {
    title: 'Your list',
    text: 'Your phone picks one large random number, your secret, or makes it from a text you type. It is no. 4095. Scrambled, it gives no. 4094, and so on down to no. 0. The secret stays on your phone.',
    body: (x) => (
      <>
        <Box name="no. 4095, your secret" value={short(x.secret)} />
        <Arrow label="scramble 4095 times" />
        <Box name="no. 0" value={short(x.links.w)} />
      </>
    ),
  },
  {
    title: 'Seals',
    text: 'One more scramble after no. 0 gives your seal. It shows no number, but it fixes all of them. The phones swap seals. You and Anna compare one code made from both.',
    body: (x) => (
      <>
        <Box name="no. 0" value={short(x.links.w)} />
        <Arrow label="scramble" />
        <Box name="Your seal (no. −1), Anna’s seal" value={`${short(x.anchors.w)}  ${short(x.anchors.b)}`} />
        <Arrow label="scramble both seals together" />
        <Box name="Check code" value={checkCode(x.anchors.w, x.anchors.b)} />
      </>
    ),
  },
  {
    title: 'A roll',
    text: 'You press Roll, and your phone shows your next number. Anna’s phone answers with hers by itself. The first roll uses no. 0, the next no. 1, and so on. Once you have rolled, you cannot double on this turn.',
    body: (x) => (
      <>
        <Box name="Your no. 0, then Anna’s no. 0" value={`${short(x.links.w)}  ${short(x.links.b)}`} />
        <Arrow label="both numbers" />
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.md }}>
          {x.dice.map((d, i) => <DieFace key={i} value={d.value} />)}
        </View>
      </>
    ),
  },
  {
    title: 'The dice',
    text: 'For each die, your phone scrambles one line. The first two characters of the result are a number from 0 to 255. Divide by 6: what is left over, plus 1, is the die. 252 or more is skipped for the next two, so every face is equally likely.',
    body: (x) => (
      <>
        <Box name="The line: both seals, roll, die, both numbers"
          value={`${short(x.anchors.w)}  ${short(x.anchors.b)}  roll 0  die 1\n${short(x.links.w)}  ${short(x.links.b)}`} />
        <Arrow label="scramble" />
        <Group>
          {x.dice.map((d, i) => (
            <Row key={i} title={`${d.byte.toString(16).padStart(2, '0')} = ${d.byte} → ${d.value}`}
              detail={`Die ${i + 1}${i ? ', its own line' : ''}: ${d.byte} ÷ 6 leaves ${d.byte % 6}, plus 1`}
              right={<DieFace value={d.value} size={36} />} />
          ))}
        </Group>
        <ByHand die={x.dice[0]} />
      </>
    ),
  },
  {
    title: 'The check',
    text: 'Your phone scrambles (→) each new number from Anna. It must get the one before. A changed number fails, so nobody can swap one to get other dice.',
    body: (x) => {
      const changed = `${x.next.b[0] === '0' ? '1' : '0'}${x.next.b.slice(1)}`;
      const row = (from: string, to: string, what: string, bad?: boolean) => (
        <Row title={`${short(from)} → ${short(to)}`} detail={what} tone={bad ? color.coral : undefined}
          right={<T v="strong" tone={bad ? color.coral : color.greenText}>{bad ? '✗' : '✓'}</T>} />
      );
      return (
        <Group>
          {row(x.links.b, x.anchors.b, 'Her no. 0 gives her seal')}
          {row(x.next.b, x.links.b, 'Her no. 1 gives her no. 0')}
          {row(changed, sha256Hex(changed), 'A changed no. 1 misses no. 0: your phone raises the alarm', true)}
        </Group>
      );
    },
  },
];

export default function HowDiceWork() {
  const [example] = useState(makeExample);
  const [at, setAt] = useState(0);
  const step = STEPS[at];
  const last = at === STEPS.length - 1;
  return (
    <Screen title="How the dice work" onBack={goBack} footer={(
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {at > 0 && <Button kind="quiet" label="Previous step" style={{ flex: 1 }} onPress={() => setAt(at - 1)} />}
        <Button label={last ? 'Done' : 'Next step'} style={{ flex: 1 }} onPress={last ? goBack : () => setAt(at + 1)} />
      </View>
    )}>
      <View accessibilityLiveRegion="polite" style={{ gap: space.md, paddingTop: space.sm }}>
        <T v="small" dim>{`Step ${at + 1} of ${STEPS.length}, example with Anna`}</T>
        <T v="title" accessibilityRole="header">{step.title}</T>
        <T dim>{step.text}</T>
        {step.body(example)}
        {last && <T v="small" dim>You still have to trust that both phones run the official app.</T>}
      </View>
    </Screen>
  );
}

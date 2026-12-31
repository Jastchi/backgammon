import { Pressable } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { color } from '../theme';

const icons = {
  back: <Path d="M14.5 5 8 12l6.5 7" />,
  close: <Path d="M6 6l12 12M18 6 6 18" />,
  more: <><Circle cx={5.5} cy={12} r={0.9} /><Circle cx={12} cy={12} r={0.9} /><Circle cx={18.5} cy={12} r={0.9} /></>,
  replay: <><Path d="M4.500 9.500a8 8 0 1 1-.4 4.500" /><Path d="M4 4.500v5h5" /><Path d="M12 8v4.500l3 1.800" /></>,
  chevron: <Path d="m9.5 6 6 6-6 6" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  link: <><Path d="M10 14a4.200 4.200 0 0 0 6 0l3-3a4.240 4.240 0 0 0-6-6l-1 1" /><Path d="M14 10a4.200 4.200 0 0 0-6 0l-3 3a4.240 4.240 0 0 0 6 6l1-1" /></>,
  check: <Path d="m5 12.5 4.5 4.5L19 7.5" />,
  play: <><Rect x={4} y={4} width={16} height={16} rx={4} /><Circle cx={9} cy={9} r={0.8} /><Circle cx={15} cy={15} r={0.8} /><Circle cx={12} cy={12} r={0.8} /></>,
  friends: <><Circle cx={9} cy={8.5} r={3.5} /><Path d="M3 19.5c.4-3.6 2.8-5.5 6-5.5s5.600 1.900 6 5.500" /><Path d="M15.500 5.300a3.500 3.500 0 0 1 0 6.400M17.500 14.500c2 .700 3.200 2.400 3.500 5" /></>,
  profile: <><Circle cx={12} cy={8.5} r={4} /><Path d="M4.500 20c.6-4 3.600-6 7.500-6s6.900 2 7.500 6" /></>,
};
export type IconName = keyof typeof icons;
export const Icon = ({ name, size = 24, tint = color.ink }: { name: IconName; size?: number; tint?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={tint} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
    {icons[name]}
  </Svg>
);
export const IconButton = ({ name, label, onPress }: { name: IconName; label: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? color.press : 'transparent' })}>
    <Icon name={name} />
  </Pressable>
);

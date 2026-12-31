import { Easing } from 'react-native-reanimated';

/** Out fast, in softly. A plain bezier, because entering animations on the web know no other custom curve. */
export const ease = Easing.bezier(0.22, 0.9, 0.3, 1);

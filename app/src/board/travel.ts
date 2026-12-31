// How long a checker is on its way; what belongs to its journey is timed by this.
import { Easing } from 'react-native-reanimated';

export const TRAVEL_MS = 280;
export const travel = { duration: TRAVEL_MS, easing: Easing.out(Easing.cubic) };

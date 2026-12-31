import { router } from 'expo-router';

/** To the list of matches, whatever lies in between. */
export const goHome = () => router.dismissTo('/');

/** One step back, or home if a link opened the screen directly. */
export const goBack = () => (router.canGoBack() ? router.back() : goHome());

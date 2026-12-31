import { Redirect, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler, Platform } from 'react-native';
import { goHome } from '../../nav';
import { InviteWaiting } from '../../match-ui/InviteWaiting';
import { Table } from '../../match-ui/Table';
import { loadMatch, refreshHome, useStore } from '../../store';
import { Button, MessageScreen, Screen } from '../../ui';
import { useLoad } from '../../useAction';

export default function MatchScreen() {
  const code = String(useLocalSearchParams<{ code: string }>().code).toUpperCase();
  const view = useStore((s) => s.matches[code]);
  const trouble = useStore((s) => s.trouble[code]);
  const signedIn = useStore((s) => !!s.token);
  const me = useStore((s) => s.home?.me.id);
  const homeError = useStore((s) => s.homeError);
  const { problem, load } = useLoad(useCallback(() => loadMatch(code), [code]));

  // Android's back does the same as the button. Only in front: this screen stays mounted under the player page and the replay.
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { goHome(); return true; });
    return () => back.remove();
  }, []));

  if (!signedIn) return <Redirect href={`/j/${code}`} />;
  if (!view || !me) {
    if (!problem && !homeError) return <Screen onBack={goHome}><></></Screen>;
    // Not yours to see (yet): the invite page knows what to do with the code.
    if (problem?.status === 403 || problem?.status === 404) return <Redirect href={`/j/${code}`} />;
    return <MessageScreen onBack={goHome} title="The match did not load" body={problem?.message ?? homeError ?? ''} footer={<Button label="Try again" onPress={() => { load(); void refreshHome(); }} />} />;
  }
  if (view.status === 'closed') {
    return <MessageScreen onBack={goHome} title={view.black ? 'This match was called off' : 'This invite is closed'} body={trouble ?? (view.invited && view.white.id === me && !view.black ? `${view.invited.name} declined, or you cancelled it.` : 'It was cancelled before the match started.')} footer={<Button label="Go to your matches" onPress={goHome} />} />;
  }
  if (view.status === 'open') return view.white.id === me ? <InviteWaiting view={view} /> : <Redirect href={`/j/${code}`} />;
  // Keyed, because a rematch replaces the match on the same screen.
  return view.match && <Table key={code} view={view} match={view.match} me={me} />;
}

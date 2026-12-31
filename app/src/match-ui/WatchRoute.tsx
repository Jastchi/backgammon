import { Redirect, useLocalSearchParams } from 'expo-router';
import { useCallback, type ComponentType } from 'react';
import type { MatchView } from '../contract';
import { goBack } from '../nav';
import type { Match } from '../match';
import { loadMatch, useStore } from '../store';
import { Screen } from '../ui';
import { useLoad } from '../useAction';

/** A screen about what was played in the match of its address, for its players and once there is something to show. */
export function WatchRoute({ show: Show, when }: { show: ComponentType<{ view: MatchView; match: Match; me: string }>; when: (m: Match) => boolean }) {
  const code = String(useLocalSearchParams<{ code: string }>().code).toUpperCase();
  const view = useStore((s) => s.matches[code]);
  const me = useStore((s) => s.home?.me.id);
  const homeError = useStore((s) => s.homeError);
  const { problem } = useLoad(useCallback(() => loadMatch(code), [code]));
  if (view?.match && when(view.match) && me) return <Show key={code} view={view} match={view.match} me={me} />;
  // The match screen explains whatever is in the way. Opened directly, the match can be here before we know who is looking.
  if ((view && me) || problem || homeError) return <Redirect href={`/match/${code}`} />;
  return <Screen onBack={goBack}><></></Screen>;
}

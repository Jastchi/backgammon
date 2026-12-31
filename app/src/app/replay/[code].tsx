import { hasBegun } from '../../match-ui/playback';
import { Replay } from '../../match-ui/Replay';
import { WatchRoute } from '../../match-ui/WatchRoute';

export default function ReplayScreen() {
  return <WatchRoute show={Replay} when={hasBegun} />;
}

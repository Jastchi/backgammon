import { DiceStats } from '../../match-ui/DiceStats';
import { hasBegun } from '../../match-ui/playback';
import { WatchRoute } from '../../match-ui/WatchRoute';

export default function DiceScreen() {
  return <WatchRoute show={DiceStats} when={hasBegun} />;
}

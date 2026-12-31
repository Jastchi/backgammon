import { Analysis } from '../../match-ui/Analysis';
import { WatchRoute } from '../../match-ui/WatchRoute';

export default function AnalysisScreen() {
  return <WatchRoute show={Analysis} when={(m) => m.results.length > 0} />;
}

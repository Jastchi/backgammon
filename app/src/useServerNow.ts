import { useEffect, useState } from 'react';
import { serverNow } from './store';

/** Server time, refreshed every `ms` while `running`; a few times a second for a clock. */
export function useServerNow(running: boolean, ms = 200) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => tick((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [running, ms]);
  return serverNow();
}

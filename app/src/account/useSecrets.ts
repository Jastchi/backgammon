import { useEffect, useState } from 'react';
import { dropSecrets, runningSecrets } from '../fair-dice';

/** The secrets for fair dice on this device; `count`: how many running matches still need theirs. Asked anew each time the sheet opens. */
export function useSecrets(open: boolean) {
  const [secrets, setSecrets] = useState<Awaited<ReturnType<typeof runningSecrets>>>([]);
  useEffect(() => { if (open) void runningSecrets().then(setSecrets); }, [open]);
  return { count: secrets.filter((s) => s.fair).length, drop: () => dropSecrets(secrets) };
}

// Checks what the server says about a fair match against what this phone remembers. The rules for that are in fair.ts.
import { api } from '../api';
import type { MatchView } from '../contract';
import { firstPin, paced, STOP, Tampered, verify } from '../fair';
import { claimOf, colorOf, locked, playsWith, readPin, theirs, used, writePin } from './memory';

/** What the phone works out itself from the newest version of a match; throws Tampered if the server's story does not add up. */
export async function checked(seen: MatchView) {
  const pin = await readPin(seen);
  // Another tab, or a slow answer, can be behind what this phone already saw; and after a lost answer the server may
  // have done more than this phone knows. Only the server's newest word counts.
  const view = pin && (pin.unsure || seen.fair!.events.length < pin.seen) ? await api.match(seen.code) : seen;
  const me = colorOf(view);
  const claim = claimOf(view);
  const met = await theirs.read(view.code);
  if (met && met !== claim.anchors.w) throw new Tampered(STOP);
  // A list belongs to the first match it is used in: the numbers it has shown there are known.
  const seal = claim.anchors[me];
  // Across matches, so under a lock of its own.
  await locked('used', async () => {
    const usedIn = await used.read(seal);
    if (usedIn && usedIn !== view.code) throw new Tampered(STOP);
    // It has been here before, and what it saw then has gone.
    if (usedIn && !pin) throw new Tampered(STOP);
    if (usedIn) return;
    if (!pin) await writePin(view, firstPin(claim));
    await used.write(seal, view.code);
  });
  await playsWith(view.code, seal);
  const { match, pin: next } = verify({ ...(pin ?? firstPin(claim)), unsure: false }, claim, me);
  return { match, pin: paced(next, claim, me, Date.now()), me, view };
}

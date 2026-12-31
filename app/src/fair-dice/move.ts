// Taking a fair match to another device: the secret list goes there by hand, and the server never sees it.
import type { MatchView } from '../contract';
import { anchorOf, type Pin } from '../fair';
import { isHash } from '../sha256';
import { checked } from './check';
import { claimOf, colorOf, dropSeed, locked, made, madeFor, readPin, saveSeed, sealOf, seedFor, writePin } from './memory';
import { lookAgain } from './watch';

/** Everything another device needs to go on with this match, to be copied there. The server never sees it. */
export async function moveOut(view: MatchView): Promise<string> {
  return locked(view.code, async () => {
    const own = await madeFor([sealOf(view)!]);
    const { pin } = await checked(view);
    // Noted, so that forget() can tell whether anything has happened since.
    await writePin(view, pin);
    return JSON.stringify({ match: view.code, list: await seedFor(view), made: own?.made, seen: pin });
  });
}
/** Once `copied` from moveOut is on its way. Refused if this phone has gone on since: the other one would not know of it. */
export const forget = (view: MatchView, copied: string) => locked(view.code, async () => {
  const { seen } = JSON.parse(copied) as { seen: Pin };
  if (JSON.stringify(seen) !== JSON.stringify(await readPin(view))) throw new Error('The match has moved on since. Copy it again.');
  await dropSeed(sealOf(view)!);
});
export async function moveIn(view: MatchView, text: string) {
  let parsed: { match?: string; list?: string; made?: string; seen?: Pin };
  try { parsed = JSON.parse(text); } catch { throw new Error('That is not the text from your other device.'); }
  const { match, list, seen } = parsed;
  const seal = isHash(list) ? anchorOf(list) : null;
  if (match !== view.code || !seal || !seen || seal !== claimOf(view).anchors[colorOf(view)]) {
    throw new Error('That text is for a different match or player.');
  }
  await saveSeed(seal, list!);
  if (parsed.made) await made.write(seal, parsed.made);
  // The time in it is from the other device's clock.
  await writePin(view, { ...seen, first: undefined });
  await lookAgain(view);
}

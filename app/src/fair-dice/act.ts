// Sends this player's actions in a fair match, each noted before it goes out.
import { api, ApiError } from '../api';
import type { MatchView } from '../contract';
import { firstPin, noteRefused, noteSent, noteTime, prepare, type Pin } from '../fair';
import { isDraw, type Action } from '../match';
import { receive, serverNow } from '../store';
import { checked } from './check';
import { claimOf, locked, readPin, seedFor, writePin } from './memory';

const notePin = (view: MatchView, change: (pin: Pin) => Pin) => locked(view.code, async () => {
  await writePin(view, change((await readPin(view)) ?? firstPin(claimOf(view))));
});

/**
 * Sends an action that is already noted as this phone's own. What the server refuses is forgotten again, or it could be
 * added to the record later with this phone's blessing. After a lost answer it stays: the action may have arrived.
 */
async function deliver(view: MatchView, action: Action, send: () => Promise<MatchView>): Promise<MatchView> {
  let answered: MatchView;
  try {
    answered = await send();
  } catch (e) {
    if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
      await notePin(view, (pin) => ({ ...noteRefused(pin, action), unsure: false }));
    } else {
      // Set again: a check made while this was on its way may have cleared it.
      await notePin(view, (pin) => ({ ...pin, unsure: true })).catch(() => {});
    }
    throw e;
  }
  // Not waited for: the answer is here, and a flag left standing only costs one more look.
  void notePin(view, (pin) => ({ ...pin, unsure: false })).catch(() => {});
  return answered;
}

/** Sends an action that goes out unchecked, noted first, so that this phone knows it as its own. */
async function unchecked(view: MatchView, action: Action): Promise<MatchView> {
  await notePin(view, (pin) => ({ ...noteTime(noteSent(pin, action, view.fair!.events.length), view.fair!.events.length, Date.now()), unsure: true }));
  return deliver(view, action, () => api.act(view.code, view.version, action));
}

/** Sends an action of a fair match, with this phone's next number if the action makes it due. */
export async function act(view: MatchView, action: Action): Promise<MatchView> {
  // Giving up the match needs no number, so it works from any device and after an alarm. A draw is offered because a
  // check failed, so it cannot wait for one.
  if (isDraw(action.type) || (action.type === 'resign' && action.scope === 'match')) {
    return unchecked(view, action);
  }
  // The lock covers deciding and remembering, not the request: one that hangs must not stop other matches.
  const full = await locked(view.code, async () => {
    const seed = await seedFor(view);
    if (!seed) throw new Error('This match is on another device.');
    const { match, pin, me, view: newest } = await checked(view);
    // What was tapped is about a match that has moved since: show that one, and note no number for it.
    if (newest.version !== view.version) {
      await writePin(view, pin);
      receive(newest);
      throw new Error('The match has moved on. Please try again.');
    }
    const next = prepare(pin, match, me, seed, action, serverNow());
    await writePin(view, { ...noteTime(next.pin, pin.seen, Date.now()), unsure: true });
    return next.action;
  });
  return deliver(view, full, () => api.act(view.code, view.version, full));
}

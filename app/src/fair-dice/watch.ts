// Looks at every fair match that is loaded, and shows this phone's number by itself whenever a roll waits for it.
import { api, ApiError } from '../api';
import type { MatchView } from '../contract';
import { agreed, ENDING, lostTooSoon, sameEnd, STOP, Tampered, TOO_SOON } from '../fair';
import { actor, expire, hasRolled, type Match } from '../match';
import { getState, loadMatch, receive, setTrouble, watchStore } from '../store';
import { act } from './act';
import { checked } from './check';
import { claimOf, colorOf, done, dropSeed, finishWith, hasOtherSeal, hasPlayed, isFairMatch, locked, mine, minePlayed, readPin, sealOf, seedFor, seedOf, wanted, writePin } from './memory';

/** How long the server may take between looking at the clock and stamping what it sends. */
const STAMP_MS = 10_000;

/** The secret made for a match that turned out not to use it. */
async function forgetUnused(code: string) {
  const seal = await mine.read(code);
  if (seal) await dropSeed(seal);
}

/** Checks the newest version of a match and shows this phone's number if a roll waits for it. */
async function look(seen: MatchView): Promise<void> {
  if (!getState().home || seen.status === 'open') return;
  const ended = seen.status === 'finished';
  if (seen.status === 'closed' && !seen.match) {
    // Taken back before anybody joined, which cannot be said of a match that this phone has played in.
    if (await hasPlayed(seen.code)) throw new Tampered(ENDING);
    return forgetUnused(seen.code);
  }
  if (!isFairMatch(seen)) {
    if (seen.match && (await wanted.read(seen.code))) throw new Tampered(STOP);
    if (seen.match) await forgetUnused(seen.code);
    return;
  }
  // Once it was over here, it stays under watch without its secret.
  if (!(await seedFor(seen)) && !(await done.read(seen.code))) {
    // On another device, unless this phone has played this match with a seal that is not this player's any more.
    if (await hasOtherSeal(seen)) throw new Tampered(ended ? ENDING : STOP);
    return;
  }
  // Called off, which nobody may do any more who can have seen a roll.
  if (seen.status === 'closed') {
    return locked(seen.code, async () => {
      const { match } = await checked(seen);
      if (hasRolled(match, 'w') && hasRolled(match, 'b')) throw new Tampered(ENDING);
      await finishWith(seen.code, sealOf(seen)!);
    });
  }
  // How it ended has to follow from the record too.
  if (ended) {
    // A warning from before the end says more than one about the end, except about a draw this player never agreed to.
    if (getState().trouble[seen.code]) {
      const pin = await readPin(seen);
      if (seen.match!.winner === null && !(pin && agreed(pin, claimOf(seen), colorOf(seen), null))) throw new Tampered(ENDING);
      return;
    }
    return locked(seen.code, async () => {
      let result;
      try {
        result = await checked(seen);
      } catch (e) {
        if (!(e instanceof Tampered)) throw e;
        const pin = await readPin(seen);
        if (pin && agreed(pin, claimOf(seen), colorOf(seen), seen.match!.winner)) return finishWith(seen.code, sealOf(seen)!);
        throw new Tampered(ENDING);
      }
      // A record that checks out decides alone.
      const { match, pin, view } = result;
      if (!sameEnd(match, view.match!)) throw new Tampered(ENDING);
      await writePin(view, pin);
      if (lostTooSoon(pin, claimOf(view), colorOf(view), match.winner)) throw new Tampered(TOO_SOON);
      await finishWith(seen.code, sealOf(seen)!);
    });
  }
  await wanted.write(seen.code, '1');
  const owed = await locked(seen.code, async () => {
    const { match, pin, me, view } = await checked(seen);
    await writePin(view, pin);
    // What is on the screen has to be what this phone works out itself.
    const shown = (m: Match) => JSON.stringify([m.phase, m.turn, m.position, m.dice, m.cube, m.score]);
    const now = expire(match, view.now, () => 0);
    // The server stamps a view a moment after it looked at the clock, so a deadline in that moment is not in it yet.
    const justBefore = expire(match, view.now - STAMP_MS, () => 0);
    if (view.status === 'active' && shown(now) !== shown(view.match!) && shown(justBefore) !== shown(view.match!)) throw new Tampered(STOP);
    return view.status === 'active' && now.phase === 'dice' && actor(now) === me ? view : null;
  });
  if (owed) receive(await act(owed, { type: 'link' }));
}

const RETRY_MS = 3000;
/** Until it works, ever more rarely: nothing else may happen to start another try, and the other player is waiting. */
function answer(view: MatchView, tries = 0) {
  look(view).catch(async (e) => {
    if (e instanceof Tampered) return setTrouble(view.code, e.message);
    if (e instanceof ApiError && e.status === 409) await loadMatch(view.code).catch(() => {});
    setTimeout(() => {
      const { home, matches } = getState();
      const latest = matches[view.code] ?? view; // one that has ended is looked at without being kept, see settle
      if (home && latest.version === view.version) answer(latest, tries + 1);
    }, Math.min(30_000, RETRY_MS * 2 ** tries));
  });
}

/** One that ended while the app was closed is looked at once more, and then its secret goes. */
const settle = (code: string) => (settling = settling.catch(() => {}).then(async () => {
  if (await seedOf(await mine.read(code))) answer(await api.match(code));
}));
/** One after another: after a long time away there can be many. */
let settling = Promise.resolve();
/** Older ones than the list goes back to, and invites that were declined or taken back elsewhere. */
async function settleRest(listed: Set<string>) {
  for (const code of await minePlayed()) if (!listed.has(code)) await settle(code).catch(() => {}); // tried again at the next start
}
/** Every match gets a secret when it is made, because fair dice can still be asked for by the one who joins. */
async function sweep(code: string) {
  if (!(await wanted.read(code))) await forgetUnused(code);
}

/** The version of each match that was looked at last, and the matches asked for because of the list. */
const looked: Record<string, number> = {};
const asked = new Set<string>();
let restAsked = false;
/** After the secret list has arrived: this version was passed over without it. */
export function lookAgain(view: MatchView): Promise<void> {
  delete looked[view.code];
  return look(view);
}

/** Starts answering for every fair match that is loaded or waits for this phone. */
export function watchDice() {
  return watchStore(() => {
    const { matches, home } = getState();
    if (!home) {
      // Signed out: whoever comes next starts afresh.
      asked.clear();
      restAsked = false;
      for (const code of Object.keys(looked)) delete looked[code];
      return;
    }
    for (const view of Object.values(matches)) {
      if (looked[view.code] === view.version) continue;
      looked[view.code] = view.version;
      answer(view);
    }
    // The list of matches does not carry what a number is made from.
    for (const row of home.matches) {
      if (matches[row.code] || asked.has(row.code)) continue;
      const task = !row.settings.fair ? (row.status === 'open' ? null : sweep) : row.status === 'finished' ? settle : row.yourMove ? loadMatch : null;
      if (!task) continue;
      asked.add(row.code);
      task(row.code).catch(() => asked.delete(row.code));
    }
    if (!restAsked) {
      restAsked = true;
      void settleRest(new Set(home.matches.map((row) => row.code)));
    }
  });
}

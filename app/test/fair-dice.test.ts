import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { turnsOf } from '../src/analysis/analyse.ts';
import type { MatchView } from '../src/contract.ts';
import { ENDING, firstPin, prepare, STOP, tidy, TOO_SOON, verify, type Claim, type Pin } from '../src/fair.ts';
import { actor, type Action } from '../src/match.ts';
import storage from './native.ts';

// A server that this phone must not trust: `lie` changes what it says.
let view: MatchView;
let lie = (v: MatchView) => v;
let myId = 'me';
let rows: object[] = [];
let loses = false;
let theirPin: Pin | undefined;
const claim = (): Claim => ({ settings: view.settings, anchors: { w: view.fair!.creator, b: view.fair!.joiner! }, events: view.fair!.events });
function record(by: 'w' | 'b', action: Action) {
  const events = [...view.fair!.events, { by, action: tidy(action), at: Date.now() }];
  const { match } = verify({ ...firstPin(claim()), sent: events.filter((e) => e.by === 'w').map((e) => JSON.stringify(e.action)) }, { ...claim(), events }, 'w');
  view = { ...view, match, version: view.version + 1, fair: { ...view.fair!, events }, status: match.phase === 'over' ? 'finished' : 'active', winner: match.winner };
}
globalThis.WebSocket = class { close() {} } as never;
globalThis.fetch = (async (url: string, init: { body?: string }) => {
  const path = String(url).split('/api/')[1];
  const body = JSON.parse(init.body ?? '{}');
  if (path === 'home') return Response.json({ me: { id: myId, name: 'me' }, matches: rows, friends: [], requests: [], requested: [] });
  if (path === 'matches') view = { ...view, fair: { creator: body.seal, joiner: null, events: [] } };
  if (path.endsWith('/act')) {
    if (loses) { loses = false; return Response.json({ error: 'gone' }, { status: 502 }); }
    record('w', body.action);
  }
  return Response.json(lie(view));
}) as typeof fetch;

const { begin, end, getState, receive, refreshHome } = await import('../src/store.ts');
const device = await import('../src/fair-dice/index.ts');
const theirs = device.newSecret();
const { anchorOf } = await import('../src/fair.ts');
const settled = async () => { for (let i = 0; i < 200; i++) await new Promise((r) => { setImmediate(r); }); };
const them = (action: Action) => {
  const { match, pin } = verify(theirPin ?? firstPin(claim()), claim(), 'b');
  const next = prepare(pin, match, 'b', theirs, action, Date.now());
  theirPin = next.pin;
  record('b', next.action);
};
/** What the phone is shown next, and what it says about it. */
async function show(change: (v: MatchView) => MatchView = (v) => v) {
  lie = change;
  view = { ...view, version: view.version + 1 };
  receive(change(view));
  await settled();
  lie = (v) => v;
  return getState().trouble[view.code];
}
const keys = () => [...storage.all().keys()];
let round = 0;
let stop = () => {};

beforeEach(async () => {
  stop();
  myId = 'me';
  await end();
  await begin({ token: 't', me: { id: 'me', name: 'me' } } as never);
  theirPin = undefined;
  rows = [];
  loses = false;
  lie = (v) => v;
  const settings = { length: 3, clock: null, fair: true } as const;
  view = { code: `FAIR0${++round}`, status: 'open', settings, white: { id: 'me', name: 'me' }, black: null, invited: null, winner: null, version: 0, match: null, fair: null, rematch: null, gone: false, updatedAt: 0, now: Date.now() };
  await device.create(settings);
  view = { ...view, status: 'active', black: { id: 'them', name: 'them' }, fair: { ...view.fair!, joiner: anchorOf(theirs) } };
  const { createMatch, startGame } = await import('../src/match.ts');
  view.match = startGame(createMatch(settings, claim().anchors), 0, () => 0);
  stop = device.watchDice();
  them({ type: 'link' });
  assert.equal(await show(), undefined);
  assert.equal(view.match!.phase, 'move', 'this phone has answered by itself');
});

test('the server cannot make this phone forget by calling the player something else', async () => {
  const other = (v: MatchView) => ({ ...v, white: { id: 'renamed', name: 'me' } });
  myId = 'renamed';
  await refreshHome();
  assert.equal(await show(other), undefined);
  assert.equal(await show((v) => ({ ...other(v), fair: { ...v.fair!, events: [] } })), STOP);
});

test('a phone that has shown numbers and lost what it saw does not start afresh', async () => {
  for (const key of keys().filter((k) => k.startsWith('backgammon.seen.'))) await storage.removeItem(key);
  assert.equal(await show(), STOP);
});

test('what an older version noted is still found', async () => {
  await storage.removeItem(`backgammon.seen.${view.fair!.creator}.${view.code}`);
  assert.equal(await show(), undefined);
});

test('a move made in a tab with the older version is this phone’s own too', async () => {
  const old = `backgammon.seen.me.${view.code}`;
  const pin = JSON.parse((await storage.getItem(old))!) as Pin;
  const offer: Action = { type: 'offerDraw' };
  await storage.setItem(old, JSON.stringify({ ...pin, sent: [...pin.sent, JSON.stringify(offer)] }));
  record('w', offer);
  assert.equal(await show(), undefined);
  record('w', { type: 'takeOff', on: false });
  assert.equal(await show(), STOP, 'what neither has sent is still a lie');
});

test('another seal in place of this phone’s own is no match on another device', async () => {
  assert.equal(await show((v) => ({ ...v, fair: { ...v.fair!, creator: 'e'.repeat(64) } })), STOP);
});

test('a match that was rolled in cannot be called off', async () => {
  assert.equal(await show((v) => ({ ...v, status: 'closed' })), ENDING);
});

test('nor can the server say that nobody ever joined it', async () => {
  assert.equal(await show((v) => ({ ...v, status: 'closed', match: null, black: null, fair: null })), ENDING);
  assert.ok(await device.seedOf(mySeal()), 'the secret stays');
});

test('the players changing places is no match on another device', async () => {
  assert.equal(await show((v) => ({ ...v, white: v.black!, black: v.white, status: 'finished', winner: 'w', match: { ...v.match!, phase: 'over', winner: 'w' } })), ENDING);
});

test('the other player signing in on this device is no alarm', async () => {
  await end();
  myId = 'them';
  await begin({ token: 't2', me: { id: 'them', name: 'them' } } as never);
  assert.equal(await show(), undefined);
});

test('a draw this player never agreed to is reported, also after an earlier alarm', async () => {
  assert.equal(await show((v) => ({ ...v, fair: { ...v.fair!, events: [] } })), STOP);
  assert.equal(await show((v) => ({ ...v, status: 'finished', winner: null, match: { ...v.match!, phase: 'over', winner: null } })), ENDING);
});

test('what this phone noted under one account id is not undone by an older copy under another', async () => {
  const key = `backgammon.seen.${view.fair!.creator}.${view.code}`;
  const pin = JSON.parse((await storage.getItem(key))!) as Pin;
  const offer: Action = { type: 'offerDraw' };
  await storage.setItem(key, JSON.stringify({ ...pin, sent: [...pin.sent, JSON.stringify(offer)] }));
  record('w', offer);
  assert.equal(await show(), undefined);
});

test('moving to another device is refused once this one has gone on', async () => {
  const early = await device.moveOut(view);
  const { match } = view;
  if (match!.turn === 'w') await device.act(view, { type: 'offerDraw' }).then(receive);
  else { them({ type: 'offerDraw' }); await show(); }
  await settled();
  await assert.rejects(device.forget(view, early), /moved on/);
  assert.ok(await device.seedFor(view), 'the list is still here');
  await device.forget(view, await device.moveOut(view));
  assert.equal(await device.seedFor(view), null);
  assert.equal(await show(), undefined, 'the match is on another device now, and that is no alarm');
  assert.ok(actor(view.match!));
});

const mySeal = () => view.fair!.creator;
const giveUp = () => device.act(view, { type: 'resign', scope: 'match' });

test('the secret is deleted once the match is over, and the end stays under watch without it', async () => {
  assert.ok(await device.seedOf(mySeal()));
  receive(await giveUp());
  await settled();
  assert.equal(await show(), undefined);
  assert.equal(await device.seedOf(mySeal()), null);
  const over = view.match!;
  assert.equal(await show((v) => ({ ...v, match: { ...over, score: { w: 3, b: 0 } } })), ENDING);
});

test('an end that does not check out keeps the secret, for the check that says so', async () => {
  assert.equal(await show((v) => ({ ...v, status: 'finished', match: { ...v.match!, phase: 'over', winner: 'b' } })), ENDING);
  assert.ok(await device.seedOf(mySeal()));
});

test('a match that ended while the app was closed gives up its secret at the next start', async () => {
  stop();
  await giveUp();
  assert.ok(await device.seedOf(mySeal()));
  await end();
  rows = [{ code: view.code, settings: view.settings, status: 'finished', yourMove: false }];
  stop = device.watchDice();
  await begin({ token: 't', me: { id: 'me', name: 'me' } } as never);
  await refreshHome();
  await settled();
  assert.equal(await device.seedOf(mySeal()), null);
});

test('an invite nobody took gives up its secret when it is taken back', async () => {
  view = { ...view, code: `${view.code}X`, status: 'open', black: null, match: null, fair: null };
  await device.create(view.settings);
  assert.ok(await device.seedOf(mySeal()));
  assert.equal(await show((v) => ({ ...v, status: 'closed' })), undefined);
  assert.equal(await device.seedOf(mySeal()), null);
});

test('an invite that was declined, and is in no list any more, gives up its secret at the next start', async () => {
  view = { ...view, code: `${view.code}Z`, status: 'open', black: null, match: null, fair: null };
  await device.create(view.settings);
  stop();
  await end();
  view = { ...view, status: 'closed' };
  stop = device.watchDice();
  await begin({ token: 't', me: { id: 'me', name: 'me' } } as never);
  await refreshHome();
  await settled();
  assert.equal(await device.seedOf(mySeal()), null);
});

test('the secret of a match played without fair dice goes by itself, unless this phone asked for them', async () => {
  const code = `${view.code}Y`;
  view = { ...view, code, status: 'open', black: null, match: null, fair: null };
  await device.create({ ...view.settings, fair: false });
  rows = [{ code, settings: { ...view.settings, fair: false }, status: 'open', yourMove: false }];
  await refreshHome();
  await settled();
  assert.ok(await device.seedOf(mySeal()), 'the one who joins can still ask for fair dice');
  rows = [{ ...rows[0], status: 'active' }];
  await refreshHome();
  await settled();
  assert.equal(await device.seedOf(mySeal()), null);
});

test('signing out can take the secrets of running matches along, and no others', async () => {
  rows = [{ code: view.code, settings: view.settings, status: 'active', yourMove: false }];
  await refreshHome();
  const running = await device.runningSecrets();
  assert.deepEqual(running, [{ code: view.code, seal: mySeal(), fair: true }]);
  rows = [{ code: view.code, settings: { ...view.settings, fair: false }, status: 'open', yourMove: false }];
  await refreshHome();
  assert.deepEqual((await device.runningSecrets()).map((s) => s.fair), [false], 'made in case the other one asks for fair dice');
  await device.dropSecrets(running);
  assert.equal(await device.seedOf(mySeal()), null);
  assert.deepEqual(await device.runningSecrets(), []);
  assert.equal(await show(), undefined, 'the match is played elsewhere now, or not at all');
});

test('a resignation the server held back is refused later in the match', async () => {
  loses = true;
  await assert.rejects(giveUp());
  await settled();
  const held: Action = { type: 'resign', scope: 'match' };
  // This phone plays on: moves, or rolls after their move.
  const { position, turn, dice } = view.match!;
  const move: Action = { type: 'move', moves: turnsOf(position, turn, dice!)[0].moves };
  if (turn === 'w') receive(await device.act(view, move));
  else { them(move); await show(); receive(await device.act(getState().matches[view.code], { type: 'roll' })); }
  await settled();
  assert.equal(getState().trouble[view.code], undefined);
  record('w', held);
  assert.equal(await show(), ENDING);
});

test('a loss on time before the time was up is reported, and the secret stays; one in time is not', async () => {
  for (const early of [true, false]) {
    const settings = { length: 1, clock: { perMove: 30, bank: 0 }, fair: true } as const;
    const { createMatch } = await import('../src/match.ts');
    theirPin = undefined;
    view = { ...view, code: `TIME${early}`, status: 'open', settings, black: null, match: null, fair: null, version: 0, now: Date.now() };
    receive(await device.create(settings));
    view = { ...view, status: 'active', black: { id: 'them', name: 'them' }, fair: { ...view.fair!, joiner: anchorOf(theirs) } };
    view.match = createMatch(settings, claim().anchors);
    assert.equal(await show(), undefined);
    receive(await device.act(view, { type: 'ready' }));
    them({ type: 'ready' });
    await show();
    for (let i = 0; i < 6 && view.match!.phase === 'dice'; i++) { if (actor(view.match!) === 'b') them({ type: 'link' }); await show(); }
    while (actor(view.match!) !== 'w') {
      const { position, turn, dice, phase } = view.match!;
      them(phase === 'roll' ? { type: 'roll' } : { type: 'move', moves: turnsOf(position, turn, dice!)[0].moves });
      await show();
    }
    const real = Date.now;
    const later = real() + 120_000;
    const events = [...view.fair!.events, { by: null, action: { type: 'expire' as const }, at: later }];
    const { match } = verify({ ...firstPin(claim()), sent: events.filter((e) => e.by === 'w').map((e) => JSON.stringify(e.action)) }, { ...claim(), events }, 'w');
    view = { ...view, match, now: later, fair: { ...view.fair!, events }, status: 'finished', winner: match.winner };
    assert.equal(match.winner, 'b');
    if (!early) Date.now = () => real() + 120_000;
    try { assert.equal(await show(), early ? TOO_SOON : undefined); } finally { Date.now = real; }
    assert.equal(!!(await device.seedFor(view)), early);
  }
});

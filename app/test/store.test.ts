import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import type { Home, MatchSummary, MatchView } from '../src/contract.ts';
import { createMatch, startGame } from '../src/match.ts';
import { appState } from './native.ts';

const NOW = 1_000_000_000;
mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: NOW });

/** Requests wait here until a test answers them. */
let asked: { path: string; answer: (body: unknown, status?: number) => Promise<void> }[] = [];
globalThis.fetch = ((url: string) => new Promise<Response>((resolve) => {
  asked.push({ path: String(url).split('/api/')[1], answer: async (body, status = 200) => { resolve(Response.json(body, { status })); await settle(); } });
})) as typeof fetch;

class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen = () => {};
  onmessage = (_: { data: string }) => {};
  onclose = (_: { code: number }) => {};
  constructor() { FakeSocket.all.push(this); }
  send(text: string) { this.sent.push(text); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen(); }
  push(match: MatchView) { this.onmessage({ data: JSON.stringify({ type: 'match', match }) }); }
  lose(code = 1006) { this.readyState = 3; this.onclose({ code }); }
}
globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;

const { begin, dismissNews, end, receive, refreshHome, serverNow, getState, loadMatch } = await import('../src/store.ts');

const settle = () => new Promise<void>((resolve) => { setImmediate(resolve); });
const socket = () => FakeSocket.all.at(-1)!;
const homes = () => asked.filter((a) => a.path === 'home');

const me = { id: 'jan', name: 'jan' };
const white = startGame(createMatch({ length: 5, clock: null }), NOW, (() => { const dice = [0.9, 0.1]; return () => dice.shift()!; })());
const view = (version: number, turn: 'w' | 'b', now = Date.now()): MatchView => ({
  code: 'ABCDEF', status: 'active', settings: { length: 5, clock: null }, white: me, black: { id: 'mara', name: 'mara' }, invited: null,
  winner: null, version, match: { ...white, turn }, fair: null, rematch: null, gone: false, updatedAt: now, now,
});
const row = (yourMove: boolean) => ({ code: 'ABCDEF', status: 'active', yourMove, score: { you: 0, them: 0 }, updatedAt: 0 }) as MatchSummary;
const home = (...matches: MatchSummary[]) => ({ me, matches, friends: [], requests: [], requested: [] }) as unknown as Home;

beforeEach(async () => {
  await end();
  asked = [];
  void begin({ token: 't', me } as never);
  await settle();
  socket().open();
  await settle();
  for (const a of homes()) await a.answer(home(row(false)));
  asked = [];
});

test('a move that arrives while the home data is on its way is not undone by it', async () => {
  void refreshHome();
  socket().push(view(2, 'w'));
  assert.equal(getState().home!.matches[0].yourMove, true);
  await homes()[0].answer(home(row(false)));
  assert.equal(getState().home!.matches[0].yourMove, true);
});

test('the list shows since when a match waits, not when this device heard of it', () => {
  socket().push({ ...view(2, 'w'), updatedAt: NOW - 5000 });
  assert.equal(getState().home!.matches[0].updatedAt, NOW - 5000);
});

test('home data shows as soon as any answer arrives, and an older answer never replaces a newer one', async () => {
  void refreshHome();
  void refreshHome();
  void refreshHome();
  await homes()[1].answer(home());
  assert.equal(getState().home!.matches.length, 0);
  await homes()[0].answer(home(row(true)));
  assert.equal(getState().home!.matches.length, 0);
});

test('a connection that no longer answers is replaced', () => {
  const first = socket();
  mock.timers.tick(30_000);
  assert.deepEqual(first.sent, ['ping']);
  first.onmessage({ data: 'pong' });
  mock.timers.tick(30_000);
  assert.equal(socket(), first);
  mock.timers.tick(10_000);
  assert.notEqual(socket(), first);
  assert.equal(getState().connected, false);
});

test('coming back to the app checks a connection that looks open', () => {
  const first = socket();
  appState('background');
  appState('active');
  assert.deepEqual(first.sent, ['away', 'here', 'ping']);
  assert.equal(homes().length, 1);
  mock.timers.tick(10_000);
  assert.notEqual(socket(), first);
});

test('a session that ended while offline is noticed when the connection is refused', async () => {
  socket().lose();
  mock.timers.tick(1000);
  asked = [];
  socket().lose();
  await homes()[0].answer({ error: 'Please sign in again.' }, 401);
  assert.equal(getState().token, null);
});

test('a push that waited for a sleeping device does not turn the clock back', () => {
  receive(view(2, 'w'));
  socket().push(view(3, 'w', Date.now() - 60_000));
  assert.equal(serverNow(), Date.now());
  receive(view(3, 'w', Date.now() - 5000)); // an answer counts even when its version is known: the device clock may be ahead
  assert.equal(serverNow(), Date.now() - 5000);
});

test('after signing out nothing more is asked for or kept', async () => {
  socket().onmessage({ data: JSON.stringify({ type: 'home' }) });
  await end();
  receive(view(9, 'w'));
  mock.timers.tick(1000);
  assert.equal(asked.length, 0);
  assert.deepEqual(getState().matches, {});
});

test('someone coming and going shows for friends and opponents', () => {
  const opponent = () => getState().home!.matches[0].opponent!;
  const { home: before } = getState();
  before!.matches[0].opponent = { id: 'mara', name: 'mara', online: false, lastSeen: 5 };
  const say = (online: boolean, lastSeen: number | null) => socket().onmessage({ data: JSON.stringify({ type: 'presence', id: 'mara', online, lastSeen }) });
  say(true, null);
  assert.deepEqual([opponent().online, opponent().lastSeen], [true, 5]);
  say(false, 9);
  assert.deepEqual([opponent().online, opponent().lastSeen], [false, 9]);
});

test('a move in one match is news, once', () => {
  assert.equal(getState().news, null);
  socket().push(view(2, 'w'));
  assert.equal(getState().news?.path, '/match/ABCDEF');
  dismissNews();
  socket().push(view(3, 'w'));
  assert.equal(getState().news, null, 'it was your turn already');
});

test('an answer to the last account does not reach the next one on this device', async () => {
  const loading = loadMatch('ABCDEF');
  const late = asked.find((a) => a.path === 'matches/ABCDEF')!;
  await end();
  void begin({ token: 'u', me } as never);
  await settle();
  const refused = assert.rejects(loading, /signed out/);
  await late.answer(view(9, 'w'));
  await refused;
  assert.deepEqual(getState().matches, {});
});

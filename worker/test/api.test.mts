// The API as the app uses it, against a real local Worker: npm run test:api
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test, { after, before } from 'node:test';
import type { History, Home, InvitePreview, MatchSettings, MatchView, Me, PlayedGame, Push, Session } from '../../app/src/contract.ts';
import { anchorOf, checkPrompt, firstPin, linkAt, prepare, replay, sameEnd, verify, type Claim, type Pin } from '../../app/src/fair.ts';
import { act, actor, type Action, type Match } from '../../app/src/match.ts';
import { applyMove, expandDice, legalMoves, type Color, type Move } from '../../app/src/rules.ts';
import { authenticator } from './authenticator.mts';
import type { News } from '../../app/src/news.ts';
import { device } from './device.mts';
import { allHaveRead, request, startServer } from './server.mts';

let server: Awaited<ReturnType<typeof startServer>>;
before(async () => { server = await startServer(); }, { timeout: 90_000 });
after(() => server?.stop());

let count = 0;
/** A signed-up player; get/post expect success and return the data, `try` returns status and data, `race` is `try` for requests that must collide. */
async function player(name = `p${++count}`) {
  const { status, data } = await request<Session>(server.base, 'signup', undefined, { name });
  assert.equal(status, 200, String(data.error));
  return as(data.token, data.me);
}
function as(token: string, me: Me) {
  const attempt = <T = any,>(path: string, body?: unknown) => request<T>(server.base, path, token, body);
  const race = <T = any,>(path: string, body: unknown = {}) => request<T>(server.base, path, token, body, true);
  async function ok<T>(path: string, body?: unknown): Promise<T> {
    const r = await attempt<T>(path, body);
    assert.equal(r.status, 200, `${path}: ${r.data.error}`);
    return r.data;
  }
  return {
    token, me, try: attempt, race,
    get: <T = MatchView,>(path: string) => ok<T>(path),
    post: <T = MatchView,>(path: string, body: unknown = {}) => ok<T>(path, body),
    home: () => ok<Home>('home'),
  };
}
type Player = Awaited<ReturnType<typeof player>>;

/** Makes the passkeys and the sign-in code of an account old enough that every session has to prove who asks. */
async function ripen(p: Player) {
  const days = 4 * 24 * 3_600_000;
  await server.query('UPDATE users SET signin_at = signin_at - ? WHERE id = ?', days, p.me.id);
  await server.query('UPDATE passkeys SET created_at = created_at - ? WHERE user_id = ?', days, p.me.id);
}
async function befriend(a: Player, b: Player) {
  await a.post('friends/link', { code: b.me.friendCode });
}
const untimed = (length: MatchSettings['length'] = 1): MatchSettings => ({ length, clock: null });
/** A started match and its players by colour. */
async function started(settings: MatchSettings, a?: Player, b?: Player) {
  a ??= await player();
  b ??= await player();
  const { code } = await a.post('matches', { settings });
  const view = await b.post(`matches/${code}/join`);
  return { code, view, w: view.white.id === a.me.id ? a : b, b: view.white.id === a.me.id ? b : a };
}
function wholeTurn(m: Match): Move[] {
  let pos = m.position;
  let dice = expandDice(m.dice!);
  const moves: Move[] = [];
  for (let legal = legalMoves(pos, m.turn, dice); legal.length; legal = legalMoves(pos, m.turn, dice)) {
    moves.push(legal[0]);
    pos = applyMove(pos, m.turn, legal[0]);
    dice = dice.toSpliced(dice.indexOf(legal[0].die), 1);
  }
  return moves;
}
function nextAction(m: Match): Action {
  switch (m.phase) {
    case 'ready': return { type: 'ready' };
    case 'double': return { type: 'take' };
    case 'move': return { type: 'move', moves: wholeTurn(m) };
    default: return m.cube.value === 1 && m.log.length > 6 ? { type: 'double' } : { type: 'roll' };
  }
}
async function until<T>(what: string, check: () => T | undefined | false | Promise<T | undefined | false>, ms = 5000): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 25))) {
    const v = await check();
    if (v) return v;
  }
  throw new Error(`timed out waiting for ${what}`);
}
function listen(token: string, slow = false) {
  const ws = new WebSocket(`${server.base.replace('http', 'ws')}/api/socket`, { protocols: ['backgammon', token], headers: slow ? { 'x-slow-writes': '1' } : {} } as never);
  const got: Push[] = [];
  const raw: string[] = [];
  const state = { closed: 0 };
  ws.onmessage = (e) => { raw.push(e.data); if (e.data !== 'pong') got.push(JSON.parse(e.data)); };
  ws.onclose = (e) => { state.closed = e.code; };
  const opened = new Promise<void>((done, fail) => { ws.onopen = () => done(); ws.onerror = () => fail(new Error('socket refused')); });
  const versions = () => got.flatMap((p) => (p.type === 'match' ? [p.match.version] : []));
  const nudges = () => got.filter((p) => p.type === 'home').length;
  /** The server has ended it; when the connection itself goes away is up to the network layer. */
  const ending = () => ws.readyState >= WebSocket.CLOSING;
  return { ws, got, raw, state, opened, versions, nudges, ending };
}

test('names: rules, uniqueness regardless of case', async () => {
  await player('Mara');
  for (const [name, status] of [['mARA', 409], ['x', 400], ['a'.repeat(17), 400], ['a b', 400], ['<b>', 400], [7, 400],
    ['Mara\u1160', 400], ['Mara\u3164', 400], ['M\u0430ra', 400], ['M\u03B1ra', 400]] as const) {
    const r = await request(server.base, 'signup', undefined, { name });
    assert.equal(r.status, status, String(name));
    assert.ok(r.data.error);
  }
  assert.equal((await player('Jürgen_1')).me.name, 'Jürgen_1');
  for (const name of ['Борис', '田中さくら', 'Νίκος7']) assert.equal((await player(name)).me.name, name);
  const both = await Promise.all([1, 2].map(() => request(server.base, 'signup', undefined, { name: 'Twin' })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
});

test('without a valid token nothing works', async () => {
  for (const token of [undefined, 'nonsense']) {
    for (const [path, body] of [['home'], ['matches', {}], ['signout', {}], ['me/delete', {}], ['matches/ABCDEF']] as const) {
      assert.equal((await request(server.base, path, token, body)).status, 401, path);
    }
  }
  await assert.rejects(listen('nonsense').opened);
  assert.equal((await request(server.base, 'nope')).status, 404);
  const site = await fetch(`${server.base}/join/ABCDEF`);
  assert.match(await site.text(), /<div id="root">/, 'other paths serve the app');
});

test('sign-in code: opens the account elsewhere, a new one replaces it, signing out ends one session', async () => {
  const a = await player();
  assert.equal(a.me.hasSignInCode, false);
  const first = (await a.post<{ code: string }>('signin-code')).code;
  assert.match(first, /^([A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/);
  const { code } = await a.post<{ code: string }>('signin-code');
  assert.equal((await request(server.base, 'signin', undefined, { code: first })).status, 401);
  assert.equal((await request(server.base, 'signin', undefined, {})).status, 401);
  const other = await request<Session>(server.base, 'signin', undefined, { code: ` ${code.toLowerCase().replaceAll('-', ' ')}` });
  assert.equal(other.status, 200);
  assert.equal(other.data.me.id, a.me.id);
  assert.equal(other.data.me.hasSignInCode, true);

  const here = listen(a.token);
  const there = listen(other.data.token);
  await Promise.all([here.opened, there.opened]);
  await a.post('signout');
  assert.equal((await a.try('home')).status, 401);
  await until('the signed-out connection to close', () => here.ending());
  assert.equal(there.ending(), false);
  assert.equal((await request(server.base, 'home', other.data.token)).status, 200);
  there.ws.close();
});

test('signing out the other devices ends their sessions, connections and notifications; asked for on two at once, one stays', async () => {
  const a = await player();
  const { code } = await a.post<{ code: string }>('signin-code');
  const enter = async () => as((await request<Session>(server.base, 'signin', undefined, { code })).data.token, a.me);
  const [b, stranger] = [await enter(), await player()];
  await b.post('push', (await device()).subscription);
  const [here, there] = [listen(a.token), listen(b.token)];
  await Promise.all([here.opened, there.opened]);
  await a.post('signout/others');
  await until('the other connection to close', () => there.ending());
  assert.equal(here.ending(), false);
  assert.deepEqual([(await a.try('home')).status, (await b.try('home')).status, (await stranger.try('home')).status], [200, 401, 200]);
  assert.deepEqual(await server.query('SELECT 1 FROM push_subscriptions WHERE user_id = ?', a.me.id), []);
  here.ws.close();

  const c = await enter();
  await Promise.all([a.race('signout/others'), c.race('signout/others')]);
  assert.equal((await server.query('SELECT 1 FROM sessions WHERE user_id = ?', a.me.id)).length, 1);
});

test('a connection that opens while its session is signed out does not stay', async () => {
  const a = await player();
  const late = listen(a.token, true);
  await allHaveRead(); // the token was good; the connection is still on its way
  await a.post('signout');
  await late.opened;
  await until('it to close', () => late.ending());
  assert.deepEqual(await server.query('SELECT online FROM users WHERE id = ?', a.me.id), [{ online: 0 }]);
});

test('settings are checked', async () => {
  const a = await player();
  const bad = [undefined, {}, { length: 2, clock: null }, { length: '3', clock: null }, { length: 3 }, { length: 3, clock: {} },
    { length: 3, clock: { perMove: 0, bank: 0 } }, { length: 3, clock: { perMove: 301, bank: 0 } }, { length: 3, clock: { perMove: -1, bank: 60 } },
    { length: 3, clock: { perMove: 1.5, bank: 60 } }, { length: 3, clock: { perMove: 10, bank: 3601 } }];
  for (const settings of bad) assert.equal((await a.try('matches', { settings })).status, 400, JSON.stringify(settings));
  const made = await a.post('matches', { settings: { length: 3, clock: { perMove: 300, bank: 3600, extra: 1 } } });
  assert.deepEqual(made.settings, { length: 3, clock: { perMove: 300, bank: 3600 } });
  assert.match(made.code, /^[A-HJ-NP-Z2-9]{6}$/);
});

test('a whole match over HTTP, with every change arriving on both sockets', async () => {
  const { code, w, b, view } = await started(untimed(3));
  assert.equal(view.status, 'active');
  assert.equal(view.match!.phase, 'move', 'untimed matches start on joining');
  const [sw, sb] = [listen(w.token), listen(b.token)];
  await Promise.all([sw.opened, sb.opened]);
  assert.equal(sw.ws.protocol, 'backgammon');
  sw.ws.send('ping');
  await until('pong', () => sw.raw.includes('pong'));

  let now = view;
  let requests = 0;
  while (now.status === 'active') {
    assert.ok(requests++ < 3000);
    const who = (actor(now.match!) ?? 'w') === 'w' ? w : b;
    now = await who.post(`matches/${code}/act`, { version: now.version, action: nextAction(now.match!) });
  }
  assert.equal(now.status, 'finished');
  assert.equal(now.version, view.version + requests);
  assert.ok(now.match!.score[now.winner!] >= 3);
  for (const s of [sw, sb]) {
    await until('all pushes', () => s.versions().includes(now.version));
    assert.deepEqual(new Set(s.versions()).size, requests, 'one push per change');
  }
  const winner = now.winner === 'w' ? w : b;
  const loser = winner === w ? b : w;
  const [hw, hl] = [await winner.home(), await loser.home()];
  assert.deepEqual([hw.me.stats.played, hw.me.stats.won, hl.me.stats.won], [1, 1, 0]);
  assert.equal(hw.me.stats.gammons, now.match!.results.filter((g) => g.winner === now.winner && /gammon/.test(g.how)).length);
  const row = hl.matches.find((m) => m.code === code)!;
  assert.equal(row.won, false);
  assert.equal(row.opponent!.id, winner.me.id);
  assert.deepEqual(row.score, { you: hw.matches[0].score.them, them: hw.matches[0].score.you });
  assert.deepEqual(row.position, now.match!.position);
  sw.ws.close(); sb.ws.close();
});

test('earlier games of a match stay on record, each once, for its players only', async () => {
  const { code, view, w, b } = await started(untimed(5));
  let now = view;
  const logs: Match['log'][] = [];
  while (now.status === 'active' && logs.length < 2) {
    const who = (actor(now.match!) ?? 'w') === 'w' ? w : b;
    if (now.match!.phase === 'ready') {
      logs.push(now.match!.log);
      assert.equal((await w.get<PlayedGame[]>(`matches/${code}/games`)).length, logs.length - 1, 'the latest game is in the match itself');
      // Both say "ready" for the next game at the same moment: it starts once, and the record is kept once.
      const both = await Promise.all([w, b].map((p) => p.race(`matches/${code}/act`, { action: { type: 'ready' } })));
      assert.ok(both.some((r) => r.status === 200) && both.every((r) => r.status === 200 || r.status === 400), String(both.map((r) => r.status)));
      now = await w.get(`matches/${code}`);
      assert.deepEqual([now.match!.phase, now.match!.log], ['move', []]);
    } else now = await who.post(`matches/${code}/act`, { version: now.version, action: now.match!.log.length > 12 ? { type: 'resign', scope: 'game' } : nextAction(now.match!) });
  }
  assert.ok(logs.length > 0);
  assert.deepEqual(await b.get<PlayedGame[]>(`matches/${code}/games`), logs.map((log, i) => ({ game: i + 1, log })));
  assert.equal((await (await player()).try(`matches/${code}/games`)).status, 403);
});

test('acting: only players, only in turn, only on the latest version', async () => {
  const { code, view, w, b } = await started(untimed());
  const mover = view.match!.turn === 'w' ? w : b;
  const waiting = mover === w ? b : w;
  const action = nextAction(view.match!);
  const send = (p: Player, body: unknown) => p.try(`matches/${code}/act`, body);
  const stranger = await player();
  assert.equal((await stranger.try(`matches/${code}`)).status, 403);
  assert.equal((await send(stranger, { version: view.version, action })).status, 403);
  assert.equal((await stranger.try(`matches/${code}/rematch`, {})).status, 403);
  assert.equal((await stranger.try(`matches/${code}/cancel`, {})).status, 403);
  assert.equal((await stranger.try(`matches/${code}/decline`, {})).status, 403);
  assert.equal((await send(waiting, { version: view.version, action })).status, 400);
  assert.equal((await send(mover, { version: view.version - 1, action })).status, 409);
  for (const bad of [undefined, null, 'x', {}, { type: 'toString' }, { type: 'move' }, { type: 'move', moves: [{}] }, { type: 'resign' }]) {
    assert.equal((await send(mover, { version: view.version, action: bad })).status, 400, JSON.stringify(bad));
  }
  const shape = await fetch(`${server.base}/api/matches/${code}/act`, { method: 'POST', headers: { authorization: `Bearer ${mover.token}` }, body: '{' });
  assert.equal(shape.status, 400);
  assert.equal((await mover.get(`matches/${code}`)).version, view.version, 'nothing changed');
});

test('two actions at once: one counts, the other gets 409', async () => {
  for (let i = 0; i < 5; i++) {
    const { code, view, w, b } = await started(untimed());
    const mover = view.match!.turn === 'w' ? w : b;
    const body = { version: view.version, action: nextAction(view.match!) };
    const both = await Promise.all([1, 2, 3].map(() => mover.race(`matches/${code}/act`, body)));
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409, 409]);
    assert.equal((await mover.get(`matches/${code}`)).version, view.version + 1);
  }
});

/** An untimed match to 1 in which both bear off, with it being the turn of `mover`; the other one can only roll what takes checkers off. */
async function bearingOff() {
  const { code, w, b } = await started(untimed());
  const pts = Array<number>(25).fill(0);
  pts[1] = 6;
  pts[24] = -14; // too many to be done first, whatever they roll
  const patch = { position: { pts, bar: { w: 0, b: 0 }, off: { w: 9, b: 1 } }, phase: 'move', turn: 'b', dice: [2, 1] };
  await server.query("UPDATE matches SET state = json_patch(state, ?), version = version + 1 WHERE code = ?", JSON.stringify(patch), code);
  return { code, view: await w.get(`matches/${code}`), w, b };
}

test('taking off for you: the server plays without the app, and tells only of the end', async () => {
  const { code, view: first, w, b } = await bearingOff();
  const phone = await reachable(w);
  const send = (p: Player, version: number, action: unknown) => p.try(`matches/${code}/act`, { version, action });
  assert.equal((await send(await player(), first.version, { type: 'takeOff', on: true })).status, 403);
  let view = await w.post(`matches/${code}/act`, { version: first.version, action: { type: 'takeOff', on: true } });
  assert.deepEqual(view.match!.dice, [2, 1], 'their turn goes on');
  assert.equal(view.updatedAt, first.updatedAt, 'and so does the wait for them');
  while (view.status === 'active') {
    assert.equal(actor(view.match!), 'b', 'it is never w who is waited for');
    view = await b.post(`matches/${code}/act`, { version: view.version, action: nextAction(view.match!) });
  }
  assert.equal(view.winner, 'w');
  assert.equal((await phone.nth(1)).body, 'The match is over. You won.');
  await quiet();
  assert.equal(phone.mine().length, 1);
});

test('taking off for you: asked for while the other one moves, a move wins against it and stands beside it', async () => {
  for (let i = 0; i < 4; i++) {
    const { code, view, w, b } = await bearingOff();
    const ask = { type: 'takeOff', on: true };
    const [asked, moved] = await Promise.all([
      w.race(`matches/${code}/act`, { version: view.version, action: ask }),
      b.race(`matches/${code}/act`, { version: view.version, action: nextAction(view.match!) }),
    ]);
    // Switching plays nothing, so the move is good whichever came first; the switch has to be asked for on what is there now.
    assert.equal(moved.status, 200);
    assert.ok([200, 409].includes(asked.status));
    const after = await w.get(`matches/${code}`);
    assert.equal(after.version, view.version + (asked.status === 200 ? 2 : 1));
    assert.deepEqual([!!after.match!.takingOff?.w, after.match!.log.length > view.match!.log.length], [asked.status === 200, true]);
    const again = asked.status === 200 ? after : await w.post(`matches/${code}/act`, { version: after.version, action: ask });
    assert.equal(again.match!.turn, 'b');
    assert.equal(again.match!.position.off.w, again.match!.log.at(-1)!.by === 'w' && (again.match!.log.at(-1) as { dice: number[] }).dice[0] === (again.match!.log.at(-1) as { dice: number[] }).dice[1] ? 13 : 11);
  }
});

test('taking off for you: switching to and fro does not keep the other one from moving, and a move ends what was good before it', async () => {
  const { code, view, w, b } = await bearingOff();
  const act = (p: Player, version: number, action: unknown) => p.try(`matches/${code}/act`, { version, action });
  let version = view.version;
  for (const on of [true, false, true, false]) version = (await w.post(`matches/${code}/act`, { version, action: { type: 'takeOff', on } })).version;
  assert.equal(version, view.version + 4);
  for (const wrong of [view.version - 1, version + 1, String(version), null]) assert.equal((await act(b, wrong as number, nextAction(view.match!))).status, 409);
  const moved = await act(b, view.version, nextAction(view.match!));
  assert.equal(moved.status, 200, String(moved.data.error));
  assert.equal((await act(w, view.version, nextAction(moved.data.match!))).status, 409, 'the board has changed since');
  assert.equal((await act(w, version, nextAction(moved.data.match!))).status, 409);
});

test('link invite: preview is public, the first to join plays, joining twice is fine', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const { code } = await a.post('matches', { settings: untimed(5) });
  const preview = await request(server.base, `invites/${code.toLowerCase()}`);
  assert.deepEqual(preview.data, { from: { id: a.me.id, name: a.me.name }, settings: untimed(5), status: 'open', addressed: false, seal: null });
  assert.equal((await a.try(`matches/${code}/join`, {})).status, 409);
  assert.equal((await b.try(`matches/${code}`)).status, 403);
  const open = (await a.home()).matches[0];
  assert.deepEqual([open.you, open.position, open.opponent, open.incoming], [null, null, null, false]);

  const joins = await Promise.all([b, c, b, c].map((p) => p.race(`matches/${code}/join`)));
  assert.deepEqual(joins.map((r) => r.status).sort(), [200, 200, 409, 409]);
  const winner = joins[0].status === 200 ? b : c;
  const view = await winner.post(`matches/${code}/join`);
  assert.equal(view.status, 'active');
  assert.deepEqual([view.white.id, view.black!.id].sort(), [a.me.id, winner.me.id].sort());
  assert.equal(view.version, 1);
  assert.equal((await a.try(`matches/${code}/cancel`, {})).status, 409);
});

test('joining and cancelling at once: exactly one of them happens', async () => {
  const [a, b] = [await player(), await player()];
  for (let i = 0; i < 4; i++) {
    const { code } = await a.post('matches', { settings: untimed() });
    const [cancel, join] = await Promise.all([a.race(`matches/${code}/cancel`), b.race(`matches/${code}/join`)]);
    assert.deepEqual([cancel.status, join.status].sort(), [200, 409]);
    assert.equal((await a.get(`matches/${code}`)).status, cancel.status === 200 ? 'closed' : 'active');
  }
});

test('deleting an account while the opponent moves still ends the match', async () => {
  const { code, view, w, b } = await started(untimed());
  const mover = view.match!.turn === 'w' ? w : b;
  const leaver = mover === w ? b : w;
  const deleting = leaver.race('me/delete');
  await allHaveRead(); // it has read the match by now, and waits to write
  await mover.post(`matches/${code}/act`, { version: view.version, action: nextAction(view.match!) });
  assert.equal((await deleting).status, 200);
  const after = await mover.get(`matches/${code}`);
  assert.deepEqual([after.status, after.version, after.winner], ['finished', view.version + 2, mover === w ? 'w' : 'b']);
});

test('challenging a friend: they alone may join or decline; the creator may cancel', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  assert.equal((await a.try('matches', { settings: untimed(), friendId: b.me.id })).status, 403, 'not friends yet');
  await befriend(a, b);
  const live = listen(b.token);
  await live.opened;
  const make = () => a.post('matches', { settings: untimed(), friendId: b.me.id });
  const one = await make();
  assert.equal(one.invited!.id, b.me.id);
  await until('a nudge', () => live.nudges() > 0);
  const [theirs] = (await b.home()).matches;
  assert.deepEqual([theirs.incoming, theirs.opponent!.id, theirs.status], [true, a.me.id, 'open']);
  const [mine] = (await a.home()).matches;
  assert.deepEqual([mine.incoming, mine.opponent!.id], [false, b.me.id]);
  assert.equal((await b.get(`matches/${one.code}`)).code, one.code);
  assert.equal((await c.try(`matches/${one.code}`)).status, 403);
  assert.equal((await c.try(`matches/${one.code}/join`, {})).status, 403);
  assert.equal((await c.try(`matches/${one.code}/decline`, {})).status, 403);
  assert.equal((await b.try(`matches/${one.code}/cancel`, {})).status, 403);
  assert.equal((await request(server.base, `invites/${one.code}`)).data.addressed, true);
  assert.equal((await b.post(`matches/${one.code}/decline`)).status, 'closed');
  assert.equal((await a.get(`matches/${one.code}`)).invited!.name, b.me.name, 'the challenger can be told who declined');
  assert.equal((await b.try(`matches/${one.code}/join`, {})).status, 409);

  const two = await make();
  assert.equal((await a.post(`matches/${two.code}/cancel`)).status, 'closed');
  await until('the friend looking at it to be told', () => live.got.some((p) => p.type === 'match' && p.match.code === two.code && p.match.status === 'closed'));
  assert.equal((await b.get(`matches/${two.code}`)).status, 'closed');
  const three = await make();
  assert.equal((await b.post(`matches/${three.code}/join`)).status, 'active');
  live.ws.close();
});

test('at most 20 open invitations, also when asked for at once', async () => {
  const a = await player();
  const all = await Promise.all(Array.from({ length: 24 }, () => a.race('matches', { settings: untimed() })));
  assert.equal(all.filter((r) => r.status === 200).length, 20);
  assert.equal(all.filter((r) => r.status === 409).length, 4);
});

test('friends: ask, accept, decline, both ask at once, link, remove', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const ask = (x: Player, y: Player) => x.post<{ status: string }>('friends', { name: y.me.name.toUpperCase() });
  assert.equal((await a.try('friends', { name: 'nobody-here' })).status, 404);
  assert.equal((await a.try('friends', { name: a.me.name })).status, 400);
  assert.deepEqual(await ask(a, b), { status: 'requested' });
  assert.deepEqual(await ask(a, b), { status: 'requested' }, 'asking twice changes nothing');
  assert.equal((await a.try(`friends/${b.me.id}/accept`, {})).status, 404, 'one cannot accept for the other');
  assert.deepEqual((await a.home()).requested.map((p) => p.id), [b.me.id]);
  assert.deepEqual((await b.home()).requests.map((p) => p.id), [a.me.id]);
  await b.post(`friends/${a.me.id}/accept`);
  const [friend] = (await a.home()).friends;
  assert.deepEqual(friend, { id: b.me.id, name: b.me.name, online: false, lastSeen: null, record: { won: 0, lost: 0 } });
  await b.post(`friends/${a.me.id}/remove`);
  assert.deepEqual((await a.home()).friends, []);

  await Promise.all([a.race('friends', { name: c.me.name }), c.race('friends', { name: a.me.name })]);
  assert.equal((await a.home()).friends.length, 1);
  assert.equal((await c.home()).requests.length, 0);

  b.me.friendCode = (await b.home()).me.friendCode; // a new one since the removal above
  assert.deepEqual((await request(server.base, `people/${b.me.friendCode}`)).data, { id: b.me.id, name: b.me.name });
  assert.equal((await b.post<{ id: string }>('friends/link', { code: c.me.friendCode })).id, c.me.id);
  assert.equal((await b.try('friends/link', { code: b.me.friendCode })).status, 400);
  assert.equal((await b.try('friends/link', { code: 'WRONG' })).status, 404);
  assert.equal((await c.home()).friends.length, 2);
});

test('removing a friend ends direct challenges both ways, open ones and rematches too, until they are friends again', async () => {
  const { code, w, b } = await finished();
  await befriend(w, b);
  const open = await w.post('matches', { settings: untimed(), friendId: b.me.id });
  const back = await b.post('matches', { settings: untimed(), friendId: w.me.id });
  const link = await w.post('matches', { settings: untimed() });
  await b.post(`friends/${w.me.id}/remove`);
  for (const [p, c] of [[b, open.code], [w, back.code]] as const) assert.equal((await p.try(`matches/${c}/join`, {})).status, 409);
  assert.equal((await b.get(`matches/${open.code}`)).status, 'closed');
  assert.equal((await w.get(`matches/${link.code}`)).status, 'open', 'a link is for anybody');
  for (const p of [w, b]) assert.equal((await p.try(`matches/${code}/rematch`, {})).status, 403);
  await w.post('friends', { name: b.me.name });
  assert.equal((await w.try(`matches/${code}/rematch`, {})).status, 403, 'asking to be friends is not enough');
  await b.post(`friends/${w.me.id}/accept`);
  assert.equal((await w.post(`matches/${code}/rematch`)).status, 'open');
});

test('declining a friend request leaves rematches as they were', async () => {
  const { code, w, b } = await finished();
  await w.post('friends', { name: b.me.name });
  const asked = await w.post(`matches/${code}/rematch`);
  await b.post(`friends/${w.me.id}/remove`);
  assert.equal((await b.get(`matches/${asked.code}`)).status, 'open');
  assert.equal((await b.post(`matches/${code}/rematch`)).status, 'active');
});

test('removing a friend while they challenge or ask for a rematch leaves no challenge open', async () => {
  const { code, w, b } = await finished();
  await befriend(w, b);
  const asking = [w.race(`matches/${code}/rematch`), w.race('matches', { settings: untimed(), friendId: b.me.id })];
  await allHaveRead(); // both were friends when it was asked; nothing is written yet
  await b.post(`friends/${w.me.id}/remove`);
  assert.deepEqual((await Promise.all(asking)).map((r) => r.status), [403, 403]);
  assert.deepEqual((await b.home()).matches.filter((m) => m.status === 'open'), []);
});

test('removing a friend ends the link they came by, also when they use it at that moment; a request that is declined does not', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  await befriend(b, a);
  await a.post(`friends/${b.me.id}/remove`);
  assert.equal((await b.try('friends/link', { code: a.me.friendCode })).status, 404);
  const { friendCode } = (await a.home()).me;
  assert.notEqual(friendCode, a.me.friendCode);
  assert.equal((await b.home()).me.friendCode, b.me.friendCode, 'only the link of the one who removes');
  await c.post('friends', { name: a.me.name });
  await a.post(`friends/${c.me.id}/remove`);
  assert.equal((await a.home()).me.friendCode, friendCode);
  await c.post('friends/link', { code: friendCode });
  const again = c.race('friends/link', { code: friendCode });
  await allHaveRead(); // the link was good
  await a.post(`friends/${c.me.id}/remove`);
  assert.equal((await again).status, 404);
  assert.deepEqual((await a.home()).friends, []);
});

test('a new friend link: the old one stops working, also for somebody using it at that moment, and friends stay', async () => {
  const [a, friend, removed] = [await player(), await player(), await player()];
  await befriend(friend, a);
  await befriend(removed, a);
  await a.post(`friends/${removed.me.id}/remove`);
  a.me.friendCode = (await a.home()).me.friendCode;
  const adding = removed.race('friends/link', { code: a.me.friendCode });
  await allHaveRead(); // the link was good; the friendship is not written yet
  const { friendCode } = await a.post<{ friendCode: string }>('friend-code');
  assert.equal((await adding).status, 404);
  assert.equal((await removed.try('friends/link', { code: a.me.friendCode })).status, 404);
  const home = await a.home();
  assert.deepEqual([home.me.friendCode, home.friends.map((f) => f.id)], [friendCode, [friend.me.id]]);
  assert.equal((await removed.post<{ id: string }>('friends/link', { code: friendCode })).id, a.me.id);
});

test('history: every finished match between two players, friends or not, and nobody else\'s', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const resigned = async (loser: Player, other: Player) => {
    const { code, view } = await started(untimed(), loser, other);
    await loser.post(`matches/${code}/act`, { version: view.version, action: { type: 'resign', scope: 'match' } });
    return code;
  };
  const lost = await resigned(a, b);
  // More than the 20 that the home data holds.
  await Promise.all(Array.from({ length: 20 }, () => resigned(c, a)));
  const won = await resigned(b, a);
  await started(untimed(), a, b); // still being played
  const seen = async (x: Player, y: Player) => x.get<History>(`people/${y.me.id}/matches`);
  const { person, gone, matches } = await seen(a, b);
  assert.deepEqual([person, gone], [{ id: b.me.id, name: b.me.name }, false]);
  assert.deepEqual(matches.map((m) => [m.code, m.won, m.opponent!.id]), [[won, true, b.me.id], [lost, false, b.me.id]]);
  assert.deepEqual((await seen(b, a)).matches.map((m) => [m.code, m.won]), [[won, false], [lost, true]]);
  assert.equal((await seen(a, c)).matches.length, 20);
  assert.deepEqual((await seen(b, c)).matches, []);
  assert.equal((await a.try('people/nobody/matches')).status, 404);
  assert.equal((await request(server.base, `people/${b.me.id}/matches`)).status, 401);
  await b.post('me/delete');
  const left = await seen(a, b);
  assert.deepEqual([left.person.name, left.gone, left.matches.length], ['Deleted player', true, 3], 'the one being played was resigned');
});

test('presence follows the connections, whichever closes first', async () => {
  const [a, b] = [await player(), await player()];
  await befriend(a, b);
  const seen = async () => (await a.home()).friends[0];
  const one = listen(b.token);
  await one.opened;
  assert.equal((await seen()).online, true);
  const two = listen(b.token);
  await two.opened;
  one.ws.close();
  await until('close', () => one.state.closed);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal((await seen()).online, true, 'still connected elsewhere');
  two.ws.close();
  const three = listen(b.token); // a page reload
  await Promise.all([three.opened, until('close', () => two.state.closed)]);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal((await seen()).online, true);
  three.ws.close();
  const gone = await until('going offline', async () => { const f = await seen(); return !f.online && f; });
  assert.ok(Date.now() - gone.lastSeen! < 5000);
});

async function finished(settings = untimed()) {
  const m = await started(settings);
  const view = await m.w.post(`matches/${m.code}/act`, { version: m.view.version, action: { type: 'resign', scope: 'match' } });
  assert.equal(view.status, 'finished');
  assert.equal(view.winner, 'b');
  return { ...m, view };
}

test('rematch: both asking at once end up in one active match', async () => {
  for (let i = 0; i < 5; i++) {
    const { code, w, b } = await finished(untimed(3));
    const both = await Promise.all([w, b, w, b].map((p) => p.race(`matches/${code}/rematch`)));
    assert.deepEqual(both.map((r) => r.status), [200, 200, 200, 200], JSON.stringify(both.map((r) => r.data.error)));
    assert.equal(new Set(both.map((r) => r.data.code)).size, 1);
    const view = await w.get(`matches/${both[0].data.code}`);
    assert.equal(view.status, 'active');
    assert.deepEqual(view.settings, untimed(3));
    assert.equal((await b.get(`matches/${code}`)).rematch, view.code);
    assert.equal((await w.home()).matches.filter((m) => m.status !== 'finished').length, 1);
  }
});

test('rematch: a declined one can be asked for again', async () => {
  const { code, w, b, view } = await finished();
  const live = listen(b.token);
  await live.opened;
  const asked = await w.post(`matches/${code}/rematch`);
  assert.equal(asked.status, 'open');
  const told = await until('the finished match to show it', () => live.got.find((p) => p.type === 'match' && p.match.rematch === asked.code));
  assert.ok(told.type === 'match' && told.match.version > view.version);
  assert.equal((await w.post(`matches/${code}/rematch`)).code, asked.code);
  await b.post(`matches/${asked.code}/decline`);
  assert.equal((await w.get(`matches/${code}`)).rematch, null);
  const again = await b.post(`matches/${code}/rematch`);
  assert.notEqual(again.code, asked.code);
  assert.equal((await w.post(`matches/${code}/rematch`)).status, 'active');
  const before = await w.get(`matches/${code}`);
  assert.equal((await b.try(`matches/${again.code}/cancel`, {})).status, 409);
  assert.equal((await w.get(`matches/${code}`)).version, before.version, 'a refused cancel changes nothing');
  const active = await started(untimed());
  assert.equal((await active.w.try(`matches/${active.code}/rematch`, {})).status, 409);
  live.ws.close();
});

test('timed match: starts when both are ready, and time running out loses it on the next look', async () => {
  const { code, view, w, b } = await started({ length: 3, clock: { perMove: 1, bank: 0 } });
  assert.equal(view.match!.phase, 'ready');
  const ready = { version: view.version, action: { type: 'ready' } };
  const both = await Promise.all([w, b].map((p) => p.race(`matches/${code}/act`, ready)));
  assert.deepEqual(both.map((r) => r.status), [200, 200], 'saying ready at the same time is no conflict');
  const playing = await w.get(`matches/${code}`);
  assert.equal(playing.match!.phase, 'move');
  await new Promise((r) => setTimeout(r, 2700));
  // Everyone looks at once: the time-out is applied exactly once.
  const views = await Promise.all([w.get(`matches/${code}`), b.get(`matches/${code}`), w.home().then(() => w.get(`matches/${code}`))]);
  for (const v of views) {
    assert.equal(v.status, 'finished');
    assert.notEqual(v.winner, playing.match!.turn);
    assert.equal(v.version, playing.version + 1);
    assert.equal(v.match!.results.at(-1)!.how, 'time');
  }
});

test('timed match: home applies the time-out too, and a late move does not count', async () => {
  const start = async () => {
    const m = await started({ length: 1, clock: { perMove: 1, bank: 0 } });
    await m.w.post(`matches/${m.code}/act`, { action: { type: 'ready' } });
    return { ...m, view: await m.b.post(`matches/${m.code}/act`, { action: { type: 'ready' } }) };
  };
  const [x, y] = [await start(), await start()];
  await new Promise((r) => setTimeout(r, 2700));
  assert.equal((await x.w.home()).matches[0].status, 'finished');
  const late = y.view.match!.turn === 'w' ? y.w : y.b;
  const answer = await late.post(`matches/${y.code}/act`, { version: y.view.version, action: nextAction(y.view.match!) });
  assert.equal(answer.status, 'finished');
  assert.notEqual(answer.winner, y.view.match!.turn);
});

test('deleting an account frees the name, ends its matches and keeps the opponent\'s history', async () => {
  const [a, b] = [await player('Leaver'), await player()];
  await befriend(a, b);
  const { code: signin } = await a.post<{ code: string }>('signin-code');
  const { code } = await started(untimed(), a, b);
  const challenge = await b.post('matches', { settings: untimed(), friendId: a.me.id });
  const link = await a.post('matches', { settings: untimed() });
  const live = listen(a.token);
  await live.opened;
  await a.post('me/delete');
  await until('its connection to close', () => live.ending());
  assert.equal((await a.try('home')).status, 401);
  assert.equal((await request(server.base, 'signin', undefined, { code: signin })).status, 401);
  assert.equal((await request(server.base, `people/${a.me.friendCode}`)).status, 404);
  assert.equal((await request(server.base, `invites/${link.code}`)).data.status, 'closed');
  const h = await b.home();
  assert.deepEqual(h.friends, []);
  assert.deepEqual(h.matches.map((m) => [m.code, m.won, m.opponent!.name]), [[code, true, 'Deleted player']]);
  assert.equal((await b.get(`matches/${challenge.code}`)).status, 'closed');
  assert.equal((await b.get(`matches/${code}`)).gone, true, 'no rematch is offered');
  assert.equal((await b.try(`matches/${code}/rematch`, {})).status, 409);
  await player('leaver');
  await new Promise((r) => setTimeout(r, 200)); // the closed connection reports too
  const [left] = await server.query('SELECT * FROM users WHERE id = ?', a.me.id);
  assert.ok(left.deleted_at);
  assert.deepEqual({ ...left, created_at: 0, deleted_at: 0 }, {
    id: a.me.id, name: 'Deleted player', name_key: null, friend_code: null, signin_hash: null, signin_at: left.signin_at, online: 0, last_seen: null, created_at: 0, deleted_at: 0,
  });
  assert.deepEqual(await server.query('SELECT * FROM sessions WHERE user_id = ?', a.me.id), []);
});

test('deleting an account resigns every match exactly as resigning by hand does', async () => {
  const leaver = await player();
  const matches = [await started(untimed(3), leaver), await started({ length: 5, clock: { perMove: 10, bank: 60 } }, leaver)];
  const ready = matches[1];
  for (const p of [ready.w, ready.b]) ready.view = await p.post(`matches/${ready.code}/act`, { action: { type: 'ready' } });
  await leaver.post('me/delete');
  for (const { code, view, w, b } of matches) {
    const [color, stays] = w.me.id === leaver.me.id ? ['w', b] as const : ['b', w] as const;
    const after = await stays.get(`matches/${code}`);
    const byHand = act(view.match!, color, { type: 'resign', scope: 'match' }, Date.now(), () => { throw new Error('no dice'); });
    assert.deepEqual(after.match, byHand);
    assert.deepEqual([after.status, after.winner, after.version], ['finished', byHand.winner, view.version + 1]);
    assert.equal((await stays.home()).me.stats.won, 1);
  }
});

test('deleting an account calls off its rematch, and the opponent sees that', async () => {
  const { code, w, b } = await finished();
  await w.post(`matches/${code}/rematch`);
  const { version } = await b.get(`matches/${code}`);
  const live = listen(b.token);
  await live.opened;
  await w.post('me/delete');
  await until('the finished match without a rematch', () => live.got.some((p) => p.type === 'match' && p.match.code === code && p.match.rematch === null && p.match.version > version));
  live.ws.close();
});

test('befriending someone who deletes their account at that moment leaves nothing behind', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const adding = [b.race('friends/link', { code: a.me.friendCode }), c.race('friends', { name: a.me.name })];
  await allHaveRead(); // both have found the account by now, and wait to write
  await a.post('me/delete');
  assert.deepEqual((await Promise.all(adding)).map((r) => r.status), [404, 409]);
  assert.deepEqual([(await b.home()).friends, (await c.home()).requested], [[], []]);
});

/** A player with a passkey, and ways to sign in with it. */
async function withPasskey() {
  const a = await player();
  const key = await authenticator(server.base);
  await a.post('passkeys', await key.create(await a.post<{ challenge: string }>('passkeys/options')));
  const challenge = async () => (await request<{ challenge: string }>(server.base, 'signin/options', undefined, {})).data;
  const signIn = (body: unknown, slow = false) => request<Session>(server.base, 'signin/passkey', undefined, body, slow);
  return { a, key, challenge, signIn };
}

test('passkey: opens the account elsewhere, and each answer works once', async () => {
  const { a, key, challenge, signIn } = await withPasskey();
  assert.equal(a.me.hasPasskey, false);
  assert.equal((await a.home()).me.hasPasskey, true);
  const answer = await key.get(await challenge());
  const { status, data } = await signIn(answer);
  assert.equal(status, 200, String(data.error));
  assert.deepEqual([data.me.id, data.me.hasPasskey], [a.me.id, true]);
  assert.notEqual(data.token, a.token);
  assert.equal((await as(data.token, data.me).home()).me.name, a.me.name);
  assert.equal((await signIn(answer)).status, 400, 'the same answer again');
  const { excludeCredentials } = await a.post<{ excludeCredentials: { id: string }[] }>('passkeys/options');
  assert.deepEqual(excludeCredentials.map((c) => c.id), [key.id], 'the device is told that it has one already');
});

test('passkey: answers for another site, another purpose, another account or another key are refused', async () => {
  const { a, key, challenge, signIn } = await withPasskey();
  const b = await player();
  assert.equal((await signIn(await key.get(await challenge(), { from: 'https://evil.example' }))).status, 400);
  assert.equal((await signIn(await key.get({ challenge: 'bWFkZSB1cA' }))).status, 400, 'a challenge we never gave');
  assert.equal((await signIn(await key.get(await a.post<{ challenge: string }>('passkeys/options')))).status, 400, 'a challenge for adding');
  const fresh = await authenticator(server.base);
  assert.equal((await b.try('passkeys', await fresh.create(await a.post<{ challenge: string }>('passkeys/options')))).status, 400, 'a challenge of someone else');
  assert.equal((await signIn(await fresh.get(await challenge()))).status, 401, 'an unknown passkey');
  assert.equal((await signIn({ ...await fresh.get(await challenge()), id: key.id, rawId: key.id })).status, 400, 'signed by the wrong key');
  assert.equal((await b.try('passkeys', await key.create(await b.post<{ challenge: string }>('passkeys/options')))).status, 409, 'a passkey that is taken');
  for (const body of [{}, { id: key.id }, { response: { clientDataJSON: '!!' } }]) assert.equal((await signIn(body)).status, 400);
});

test('passkey: a session alone cannot remove one, nor can one added later; an older one can', async () => {
  const { a, key, challenge, signIn } = await withPasskey();
  const stranger = await authenticator(server.base);
  await a.post('passkeys', await stranger.create(await a.post<{ challenge: string }>('passkeys/options')));
  await ripen(a);
  assert.deepEqual((await a.get<{ id: string }[]>('passkeys')).map((p) => p.id), [key.id, stranger.id]);
  const options = (id: string) => a.post<{ challenge: string; allowCredentials: { id: string }[] }>(`passkeys/${id}/removal`);
  const remove = (id: string, passkey?: unknown) => a.try(`passkeys/${id}/remove`, { proof: passkey && { passkey } });

  const forOwn = await options(key.id);
  assert.deepEqual(forOwn.allowCredentials.map((p) => p.id), [key.id]);
  assert.equal((await remove(key.id)).status, 403);
  assert.equal((await remove(key.id, {})).status, 400);
  assert.equal((await remove(key.id, await stranger.get(forOwn))).status, 403, 'the later one');
  assert.equal((await remove(stranger.id, await key.get(await challenge()))).status, 400, 'a challenge for signing in');
  assert.equal((await signIn(await key.get(await options(key.id)))).status, 400, 'a challenge for removing');

  const b = await withPasskey();
  assert.equal((await b.a.try(`passkeys/${key.id}/removal`, {})).status, 404, 'of somebody else');
  const other = await b.a.post<{ challenge: string }>(`passkeys/${b.key.id}/removal`);
  assert.notEqual((await b.a.try(`passkeys/${key.id}/remove`, { proof: { passkey: await b.key.get(other) } })).status, 200);
  assert.equal((await a.get<unknown[]>('passkeys')).length, 2);

  const answer = await key.get(await options(stranger.id));
  assert.equal((await remove(stranger.id, answer)).status, 200);
  assert.equal((await remove(stranger.id, answer)).status, 400, 'each answer works once');
  assert.equal((await signIn(await stranger.get(await challenge()))).status, 401);
  assert.equal((await signIn(await key.get(await challenge()))).status, 200);
  assert.equal((await a.try('home')).status, 200, 'a refusal does not end the session');
});

test('a session alone cannot take the account over: a new code, a passkey, removing one and deleting all want proof', async () => {
  const a = await player();
  const { code } = await a.post<{ code: string }>('signin-code');
  assert.equal((await a.home()).me.needsProof, false, 'the device that made it may still change its mind');
  const thief = as((await request<Session>(server.base, 'signin', undefined, { code })).data.token, a.me);
  assert.equal((await thief.home()).me.needsProof, true, 'a later session has to prove it at once');
  await ripen(a);
  assert.equal((await a.home()).me.needsProof, true);
  const key = await authenticator(server.base);
  const created = async () => key.create(await a.post<{ challenge: string }>('passkeys/options'));
  for (const proof of [undefined, null, {}, { code: 'WRONG' }, { code: 7 }, { code: '' }]) {
    assert.equal((await a.try('signin-code', { proof })).status, 403, JSON.stringify(proof));
    assert.equal((await a.try('me/delete', { proof })).status, 403);
    assert.equal((await a.try('passkeys', { ...await created(), proof })).status, 403);
  }
  assert.deepEqual(await a.get('passkeys'), []);
  assert.equal((await request(server.base, 'signin', undefined, { code })).status, 200, 'nothing has changed');

  await a.post('passkeys', { ...await created(), proof: { code } });
  await ripen(a);
  const answer = async () => ({ passkey: await key.get(await a.post<{ challenge: string }>('proof')) });
  assert.equal((await a.try(`passkeys/${key.id}/remove`, { proof: { code: 'WRONG' } })).status, 403);
  const { code: next } = await a.post<{ code: string }>('signin-code', { proof: await answer() });
  assert.equal((await thief.try('home')).status, 401, 'a new code ends what the old one opened');
  assert.equal((await a.try('me/delete', { proof: { code } })).status, 403, 'the old code');
  await a.post(`passkeys/${key.id}/remove`, { proof: { code: next } });
  assert.deepEqual(await a.get('passkeys'), []);
  await a.post('me/delete', { proof: { code: next } });
  assert.equal((await a.try('home')).status, 401);
});

test('an owner whose account had neither passkey nor code can undo what a stranger adds', async () => {
  const a = await player();
  const stranger = await authenticator(server.base);
  await a.post('passkeys', await stranger.create(await a.post<{ challenge: string }>('passkeys/options')));
  const inside = as((await request<Session>(server.base, 'signin/passkey', undefined, await stranger.get((await request<{ challenge: string }>(server.base, 'signin/options', undefined, {})).data))).data.token, a.me);
  assert.equal((await inside.try('home')).status, 200);
  await a.post(`passkeys/${stranger.id}/remove`);
  assert.equal((await inside.try('home')).status, 401, 'removing it also ends what it opened');
  assert.equal((await a.try('home')).status, 200);
});

test('a code that is replaced at that moment proves nothing any more, and opens nothing', async () => {
  const a = await player();
  const { code } = await a.post<{ code: string }>('signin-code');
  await ripen(a);
  const other = as((await request<Session>(server.base, 'signin', undefined, { code })).data.token, a.me);
  const late = [other.race('me/delete', { proof: { code } }), request<Session>(server.base, 'signin', undefined, { code }, true)];
  await allHaveRead();
  const { code: next } = await a.post<{ code: string }>('signin-code', { proof: { code } });
  assert.deepEqual((await Promise.all(late)).map((r) => r.status), [401, 401]);
  assert.equal((await a.try('home')).status, 200, 'the account is still there');
  const { code: again } = await a.post<{ code: string }>('signin-code');
  assert.notEqual(again, next, 'the answer may have been lost, so this session can make another');
  assert.equal((await request(server.base, 'signin', undefined, { code: again })).status, 200);
});

test('a passkey that is removed at that moment opens nothing', async () => {
  const { a, key, challenge, signIn } = await withPasskey();
  const late = signIn(await key.get(await challenge(), { counter: 5 }), true);
  // The passkey has been checked and used, and the session is about to be written.
  await until('the answer to count', async () => (await server.query('SELECT 1 FROM passkeys WHERE id = ? AND counter = 5', key.id)).length);
  await a.post(`passkeys/${key.id}/remove`);
  await late;
  assert.equal((await server.query('SELECT 1 FROM sessions WHERE user_id = ?', a.me.id)).length, 1);
});

test('a session that was left without a connection can be ended later by its hash alone', async () => {
  const a = await player();
  const session = Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(a.token))).toString('hex');
  assert.equal((await request(server.base, 'signout/late', undefined, { session: a.token })).status, 200);
  assert.equal((await a.try('home')).status, 200);
  assert.equal((await request(server.base, 'signout/late', undefined, { session })).status, 200);
  assert.equal((await a.try('home')).status, 401);
  assert.equal((await request(server.base, 'signout/late', undefined, {})).status, 200);
});

test('a refused or withdrawn friend request cannot be repeated at once, but the other side can ask', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  await a.post('friends', { name: b.me.name });
  await b.post(`friends/${a.me.id}/remove`);
  assert.equal((await a.try('friends', { name: b.me.name })).status, 409);
  assert.deepEqual((await b.home()).requests, []);
  await b.post('friends', { name: a.me.name });
  assert.equal((await a.post<{ status: string }>('friends', { name: b.me.name })).status, 'friends', 'answering is no new request');
  await a.post('friends', { name: c.me.name });
  await a.post(`friends/${c.me.id}/remove`);
  assert.equal((await a.try('friends', { name: c.me.name })).status, 409);
  await server.query("UPDATE notices SET at = at - 301000 WHERE sender = ? AND receiver = ? AND kind = 'wait'", a.me.id, c.me.id);
  await a.post('friends', { name: c.me.name });
  // Taking it back again and again is no way around the longer wait.
  await a.post(`friends/${c.me.id}/remove`);
  await server.query("UPDATE notices SET at = at - 301000 WHERE sender = ? AND receiver = ? AND kind = 'wait'", a.me.id, c.me.id);
  assert.equal((await a.try('friends', { name: c.me.name })).status, 409);
});

test('a no counts also when the request was taken back a moment earlier, and unfriending is no no', async () => {
  const [a, b] = [await player(), await player()];
  await a.post('friends', { name: b.me.name });
  await a.post(`friends/${b.me.id}/remove`);
  await b.post(`friends/${a.me.id}/remove`);
  const later = "UPDATE notices SET at = at - 301000 WHERE sender = ? AND receiver = ? AND kind = 'wait'";
  await server.query(later, a.me.id, b.me.id);
  assert.equal((await a.try('friends', { name: b.me.name })).status, 409);
  const c = await player();
  await befriend(a, c);
  await c.post(`friends/${a.me.id}/remove`);
  assert.equal((await a.post<{ status: string }>('friends', { name: c.me.name })).status, 'requested');
});

test('a request from a match goes to that player or to nobody', async () => {
  const [a, b] = [await player(), await player()];
  assert.equal((await a.try('friends', { name: b.me.name, id: 'someone-else' })).status, 404);
  assert.deepEqual((await b.home()).requests, []);
  await a.post('friends', { name: b.me.name, id: b.me.id });
  assert.equal((await b.home()).requests.length, 1);
});

test('rematch: whoever keeps being refused by somebody who is no friend has to stop', async () => {
  const { code, w, b } = await finished();
  for (let i = 0; i < 3; i++) await b.post(`matches/${(await w.post(`matches/${code}/rematch`)).code}/decline`);
  assert.equal((await w.try(`matches/${code}/rematch`, {})).status, 403);
  // Another match between the two starts the count again, once and not for each match they have ever played.
  const more = await started(untimed(), w, b);
  await more.w.post(`matches/${more.code}/act`, { version: more.view.version, action: { type: 'resign', scope: 'match' } });
  for (let i = 0; i < 3; i++) await b.post(`matches/${(await w.post(`matches/${more.code}/rematch`)).code}/decline`);
  for (const old of [code, more.code]) assert.equal((await w.try(`matches/${old}/rematch`, {})).status, 403);
  await b.post(`matches/${code}/rematch`);
  assert.equal((await w.post(`matches/${code}/rematch`)).status, 'active');
});

test('a device signed out at that moment gets no passkey and no sign-in code any more', async () => {
  const a = await player();
  const { code } = await a.post<{ code: string }>('signin-code');
  const copied = as((await request<Session>(server.base, 'signin', undefined, { code })).data.token, a.me);
  const key = await authenticator(server.base);
  const late = [copied.race('passkeys', await key.create(await copied.post<{ challenge: string }>('passkeys/options'))), copied.race('signin-code')];
  await allHaveRead(); // both were let in, and wait to write
  await a.post('signout/others');
  assert.deepEqual((await Promise.all(late)).map((r) => r.status), [401, 401]);
  assert.deepEqual(await a.get('passkeys'), []);
  assert.equal((await request(server.base, 'signin', undefined, { code })).status, 200, 'the code is still the one its owner knows');
});

test('passkey: of two answers with the same counter only one signs in', async () => {
  const { key, challenge, signIn } = await withPasskey();
  const answers = await Promise.all([1, 2].map(async () => key.get(await challenge(), { counter: 5 })));
  assert.deepEqual((await Promise.all(answers.map((a) => signIn(a, true)))).map((r) => r.status).sort(), [200, 409]);
});

test('passkey: deleting the account at that moment leaves none behind', async () => {
  const { a, key, challenge, signIn } = await withPasskey();
  const second = await authenticator(server.base);
  const adding = a.race('passkeys', await second.create(await a.post<{ challenge: string }>('passkeys/options')));
  const entering = signIn(await key.get(await challenge()), true);
  await allHaveRead(); // both have been checked by now, and wait to write
  await a.post('me/delete');
  assert.deepEqual([(await adding).status, (await entering).status], [401, 409]);
  assert.deepEqual(await server.query('SELECT id FROM passkeys WHERE user_id = ?', a.me.id), []);
  assert.deepEqual(await server.query('SELECT user_id FROM sessions WHERE user_id = ?', a.me.id), []);
});

/** Lets a player receive notifications, and reads them. */
async function reachable(p: Player) {
  const phone = await device();
  await p.post('push', phone.subscription);
  const mine = () => server.pushes.filter((m) => m.path === phone.path);
  return {
    phone, mine,
    news: () => Promise.all(mine().map(async (m) => JSON.parse(await phone.open(m.body)) as News)),
    /** Waits for the `n`th one. */
    nth: async (n: number) => { await until(`notification ${n}`, () => mine().length >= n); return JSON.parse(await phone.open(mine()[n - 1].body)) as News; },
  };
}
const quiet = () => new Promise((r) => setTimeout(r, 400));

test('notifications: joining, your turn, a challenge, a friend request, the end; signed and encrypted for one device', async () => {
  const [a, b] = [await player(), await player()];
  const phone = await reachable(a);
  const { code } = await a.post('matches', { settings: untimed() });
  let view = await b.post(`matches/${code}/join`);
  assert.deepEqual(await phone.nth(1), { title: b.me.name, body: 'Joined your match.', path: `/match/${code}` });

  const { headers } = phone.mine()[0];
  const [, jwt, k] = String(headers.authorization).match(/^vapid t=([\w.-]+), k=([\w-]+)$/)!;
  assert.equal(k, (await a.home()).pushKey);
  const [head, claims, signature] = jwt.split('.');
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, server.vapid, Buffer.from(signature, 'base64url'), Buffer.from(`${head}.${claims}`)));
  const { aud, exp } = JSON.parse(Buffer.from(claims, 'base64url').toString());
  assert.equal(aud, 'https://fcm.googleapis.com');
  assert.ok(exp > Date.now() / 1000 && exp < Date.now() / 1000 + 86_400);

  // Until it is a's turn after a move of b.
  const you = view.white.id === a.me.id ? 'w' : 'b';
  const play = async (p: Player) => { view = await p.post(`matches/${code}/act`, { version: view.version, action: nextAction(view.match!) }); };
  while (actor(view.match!) === you) await play(a);
  while (actor(view.match!) !== you) await play(b);
  assert.deepEqual(await phone.nth(2), { title: b.me.name, body: 'It’s your turn.', path: `/match/${code}` });
  await b.post(`matches/${code}/act`, { version: view.version, action: { type: 'resign', scope: 'match' } });
  assert.equal((await phone.nth(3)).body, 'The match is over. You won.');

  await b.post('friends', { name: a.me.name });
  assert.deepEqual(await phone.nth(4), { title: b.me.name, body: 'Wants to be your friend.', path: '/friends' });
  await b.post('friends', { name: a.me.name });
  await quiet();
  assert.equal(phone.mine().length, 4, 'asking twice tells once');
  await a.post(`friends/${b.me.id}/accept`);
  const next = await b.post('matches', { settings: untimed(), friendId: a.me.id });
  assert.deepEqual(await phone.nth(5), { title: b.me.name, body: 'Challenges you to a match.', path: `/j/${next.code}` });
});

test('notifications: asking, taking it back and asking again rings once, also at the same moment', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const phone = await reachable(a);
  for (let i = 0; i < 3; i++) {
    await b.post('friends', { name: a.me.name });
    await phone.nth(1);
    await b.post(`friends/${a.me.id}/remove`);
    await server.query("UPDATE notices SET at = 0 WHERE sender = ? AND kind = 'wait'", b.me.id);
  }
  await c.post('friends', { name: a.me.name });
  await phone.nth(2); // somebody else still does
  await befriend(a, b);
  await Promise.all([1, 2, 3].map(() => b.race('matches', { settings: untimed(), friendId: a.me.id })));
  await phone.nth(3);
  await quiet();
  assert.equal(phone.mine().length, 3);
  // A day later the same request rings again.
  await a.post(`friends/${b.me.id}/remove`);
  await server.query("UPDATE notices SET at = at - 86400000 WHERE sender = ? AND kind = 'friend'", b.me.id);
  await b.post('friends', { name: a.me.name });
  await phone.nth(4);
});

test('notifications: none while the app is in front, again once it is in the background', async () => {
  const [a, b] = [await player(), await player()];
  await befriend(a, b);
  const phone = await reachable(a);
  const live = listen(a.token);
  await live.opened;
  await b.post('matches', { settings: untimed(), friendId: a.me.id });
  await quiet();
  assert.equal(phone.mine().length, 0);
  live.ws.send('away');
  await until('away', async () => !(await b.home()).friends[0].online);
  await b.post('matches', { settings: untimed(), friendId: a.me.id });
  await phone.nth(1);
  live.ws.send('here');
  await until('here', async () => (await b.home()).friends[0].online);
  await b.post('matches', { settings: untimed(), friendId: a.me.id });
  await quiet();
  assert.equal(phone.mine().length, 1);
  live.ws.close();
});

const HOUR = 3_600_000;
const waitingSince = async (code: string) => (await server.query('SELECT updated_at FROM matches WHERE code = ?', code))[0].updated_at as number;
/** The hourly run in which a wait that began at `since` is a day old. */
const dueAt = (since: number) => (Math.floor(since / HOUR) + 25) * HOUR;
async function hourlyRun(at: number) {
  const res = await fetch(`${server.base}/cdn-cgi/local/scheduled?time=${at}`);
  assert.equal(await res.text(), 'ok');
}

test('reminders: 1, 3 and 7 days after the wait began, once each, to the player it waits for', async () => {
  const { code, view, w, b } = await started(untimed());
  const [mover, other] = view.match!.turn === 'w' ? [w, b] : [b, w];
  const [phone, quietPhone] = [await reachable(mover), await reachable(other)];
  const due = dueAt(await waitingSince(code));
  await hourlyRun(due - HOUR);
  await quiet();
  assert.equal(phone.mine().length, 0, 'not before');
  await hourlyRun(due + 2000); // a run that starts late is still the run of its hour
  assert.deepEqual(await phone.nth(1), { title: other.me.name, body: 'Is still waiting for your move.', path: `/match/${code}` });
  const claims = String(phone.mine()[0].headers.authorization).split('.')[1];
  assert.equal(JSON.parse(Buffer.from(claims, 'base64url').toString()).sub, 'http://localhost:8799');
  await hourlyRun(due + HOUR);
  await quiet();
  assert.equal(phone.mine().length, 1, 'only once');
  for (const [n, days] of [[2, 3], [3, 7]]) {
    const then = due + (days - 1) * 24 * HOUR;
    await hourlyRun(then - HOUR);
    await quiet();
    assert.equal(phone.mine().length, n - 1, `not before ${days} days`);
    await hourlyRun(then);
    assert.equal((await phone.nth(n)).body, `Has been waiting ${days} days for your move.`);
    await hourlyRun(then + HOUR);
  }
  await hourlyRun(due + 13 * 24 * HOUR);
  await quiet();
  assert.equal(phone.mine().length, 3, 'and then no more');
  assert.equal(quietPhone.mine().length, 0, 'not to who is waiting');
});

test('reminders: none for a timed or finished match, or while the app is in front', async () => {
  const timed = await started({ length: 1, clock: { perMove: 300, bank: 3600 } });
  const finished = await started(untimed());
  const watched = await started(untimed());
  const control = await started(untimed());
  await finished.w.post(`matches/${finished.code}/act`, { version: finished.view.version, action: { type: 'resign', scope: 'match' } });
  const turnOf = (m: typeof watched) => m[m.view.match!.turn];
  const phones = await Promise.all([timed.w, timed.b, finished.w, finished.b, turnOf(watched)].map(reachable));
  const reached = await reachable(turnOf(control));
  const live = listen(turnOf(watched).token);
  await live.opened;
  const runs = new Set((await Promise.all([timed, finished, watched, control].map((m) => waitingSince(m.code)))).map(dueAt));
  for (const at of runs) await hourlyRun(at);
  await reached.nth(1);
  await quiet();
  assert.deepEqual(phones.map((p) => p.mine().length), [0, 0, 0, 0, 0]);
  live.ws.close();
});

test('reminders: rolling the dice does not restart the wait, moving does', async () => {
  const { code, view, w, b } = await started(untimed(3));
  const play = (v: MatchView) => (actor(v.match!) === 'w' ? w : b).post(`matches/${code}/act`, { version: v.version, action: nextAction(v.match!) });
  const start = await waitingSince(code);
  const moved = await play(view);
  assert.equal(moved.match!.phase, 'roll');
  const since = await waitingSince(code);
  assert.ok(since > start);
  const rolled = await play(moved);
  assert.equal(rolled.match!.phase, 'move');
  assert.equal(await waitingSince(code), since);
  assert.equal(rolled.updatedAt, since);
});

test('notifications: signing out, switching off, a new account on the device and a dead address end them', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const rows = (p: Player) => server.query('SELECT endpoint FROM push_subscriptions WHERE user_id = ?', p.me.id);
  const phone = await reachable(a);
  await a.post('push', phone.phone.subscription);
  assert.equal((await rows(a)).length, 1);
  await b.post('push', phone.phone.subscription);
  assert.deepEqual([(await rows(a)).length, (await rows(b)).length], [0, 1], 'the device now belongs to b');
  await b.post('push/off');
  assert.equal((await rows(b)).length, 0);
  await b.post('push', phone.phone.subscription);
  await b.post('signout');
  assert.equal((await rows(b)).length, 0);

  await befriend(a, c);
  const gone = await reachable(a);
  server.sink.status = 410;
  await c.post('matches', { settings: untimed(), friendId: a.me.id });
  await until('the dead address to go', async () => (await rows(a)).length === 0);
  server.sink.status = 201;
  assert.equal(gone.mine().length, 1);

  const { subscription } = await device();
  for (const bad of [{}, { ...subscription, endpoint: 'https://evil.example/fcm.googleapis.com/' }, { ...subscription, endpoint: 'http://fcm.googleapis.com/x' }, { ...subscription, p256dh: 'x' }]) {
    assert.equal((await a.try('push', bad)).status, 400);
  }
});

test('notifications: signing out at the moment of subscribing leaves no address behind', async () => {
  const a = await player();
  const subscribing = a.race('push', (await device()).subscription);
  await allHaveRead();
  await a.post('signout');
  await subscribing;
  assert.deepEqual(await server.query('SELECT 1 FROM push_subscriptions WHERE user_id = ?', a.me.id), []);
});

test('presence reaches friends and opponents live, and nobody else', async () => {
  const [a, friend, stranger] = [await player(), await player(), await player()];
  await befriend(a, friend);
  const { w, b } = await started(untimed(), a);
  const opponent = w === a ? b : w;
  const ears = [friend, opponent, stranger].map((p) => listen(p.token));
  await Promise.all(ears.map((e) => e.opened));
  const heard = (e: typeof ears[number]) => e.got.flatMap((p) => (p.type === 'presence' && p.id === a.me.id ? [p.online] : []));
  const live = listen(a.token);
  await live.opened;
  live.ws.send('away');
  for (const e of ears.slice(0, 2)) await until('coming and going', () => heard(e).length === 2 && heard(e));
  assert.deepEqual(ears.map(heard), [[true, false], [true, false], []]);
  const them = (await opponent.home()).matches[0].opponent!;
  assert.equal(them.online, false);
  assert.ok(Date.now() - them.lastSeen! < 5000);
  for (const e of [live, ...ears]) e.ws.close();
});

test('one address gets only so many tries a minute', async () => {
  const tries = await Promise.all(Array.from({ length: 30 }, () => fetch(`${server.base}/api/signin`, { method: 'POST', headers: { 'x-limited': '1' }, body: '{"code":"WRONG"}' })));
  const count = (status: number) => tries.filter((r) => r.status === status).length;
  assert.deepEqual([count(401), count(429)], [20, 10]);
});

test('one address can make only a few accounts a minute, and can still sign in', async () => {
  const from = { 'x-limited': '1', 'cf-connecting-ip': '203.0.113.77' };
  const post = (path: string, body: object) => fetch(`${server.base}/api/${path}`, { method: 'POST', headers: from, body: JSON.stringify(body) }).then((r) => r.status);
  const name = (i: number) => `Many${Date.now().toString(36).slice(-6)}${i}`;
  const taken = name(0);
  const tries = [await post('signup', { name: taken })];
  for (let i = 0; i < 6; i++) tries.push(await post('signup', { name: taken }));
  for (let i = 1; i < 7; i++) tries.push(await post('signup', { name: name(i) }));
  assert.deepEqual(tries, [200, 409, 409, 409, 409, 409, 409, 200, 200, 200, 200, 429, 429], 'a name that is taken costs nothing');
  assert.equal(await post('signin', { code: 'WRONG' }), 401);
});

test('a form that some site sends to a link page does not use up the tries for signing in', async () => {
  const headers = { 'x-limited': '1', 'cf-connecting-ip': '203.0.113.78' };
  await Promise.all(Array.from({ length: 25 }, () => fetch(`${server.base}/j/NOSUCH`, { method: 'POST', headers, body: 'x' }).then((r) => r.text())));
  assert.equal((await fetch(`${server.base}/api/signin`, { method: 'POST', headers, body: '{"code":"WRONG"}' })).status, 401);
});

test('a page of another site cannot use up the tries for signing in, nor ask for anything', async () => {
  const headers = { 'x-limited': '1', 'cf-connecting-ip': '203.0.113.79' };
  const post = (more: object = {}) => fetch(`${server.base}/api/signin`, { method: 'POST', headers: { ...headers, ...more }, body: '{"code":"WRONG"}' }).then((r) => r.status);
  assert.deepEqual([...new Set(await Promise.all(Array.from({ length: 25 }, () => post({ 'sec-fetch-site': 'cross-site' }))))], [403]);
  assert.equal(await post({ 'sec-fetch-site': 'same-origin' }), 401);
  assert.equal(await post(), 401);
});

test('a whole IPv6 network can make only so many accounts', async () => {
  const name = `Net${Date.now().toString(36).slice(-6)}`;
  const tries = await Promise.all(Array.from({ length: 19 }, (_, i) => fetch(`${server.base}/api/signup`, {
    method: 'POST', headers: { 'x-limited': '1', 'cf-connecting-ip': `2001:db8:77:${i + 1}::1` }, body: JSON.stringify({ name: `${name}${i}` }),
  }).then((r) => r.status)));
  assert.ok(tries.every((s) => s === 200), tries.join());
  await new Promise((r) => { setTimeout(r, 10_000 - (Date.now() % 10_000) + 50); }); // past the limit on requests, which is for ten seconds
  const more = await Promise.all(Array.from({ length: 4 }, (_, i) => fetch(`${server.base}/api/signup`, {
    method: 'POST', headers: { 'x-limited': '1', 'cf-connecting-ip': `2001:db8:77:${i + 90}::1` }, body: JSON.stringify({ name: `${name}x${i}` }),
  }).then((r) => r.status)));
  assert.ok(more.includes(429), more.join());
});

test('match codes cannot be tried out by somebody signed in either, while their own matches stay free', async () => {
  const { code, w } = await started(untimed());
  const get = (path: string) => fetch(`${server.base}/api/${path}`, { headers: { 'x-limited': '1', authorization: `Bearer ${w.token}` } }).then((r) => r.status);
  const tries = await Promise.all(Array.from({ length: 30 }, (_, i) => get(i % 2 ? 'matches/NOSUCH' : 'matches/NOSUCH/games')));
  assert.deepEqual([404, 429].map((s) => tries.filter((t) => t === s).length), [20, 10]);
  assert.equal(await get(`matches/${code}`), 200);
});

test('a connection that talks without end, or nonsense, is closed', async () => {
  const [a, b] = [await player(), await player()];
  const [loud, odd] = [listen(a.token), listen(b.token)];
  await Promise.all([loud.opened, odd.opened]);
  odd.ws.send('anything');
  await until('the odd one to be closed', () => odd.ending());
  for (let i = 0; i < 110; i++) loud.ws.send('here');
  await until('the loud one to be closed', () => loud.ending());
});

test('a connection that outlived its session goes the next time others are signed out', async () => {
  const a = await player();
  const { code } = await a.post<{ code: string }>('signin-code');
  const lost = as((await request<Session>(server.base, 'signin', undefined, { code })).data.token, a.me);
  const [ear, own] = [listen(lost.token), listen(a.token)];
  await Promise.all([ear.opened, own.opened]);
  // As if the Hub had not been reached when the session ended.
  await server.query('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', a.me.id, Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(a.token))).toString('hex'));
  await a.post('signout/others');
  await until('the lost one to be closed', () => ear.ending());
  assert.ok(!own.ending());
  own.ws.close();
});

test('one address can look up only so many codes', async () => {
  const look = await Promise.all(Array.from({ length: 30 }, (_, i) => fetch(`${server.base}/api/${i % 2 ? 'invites/NOSUCH' : 'people/NOSUCHXX'}`, { headers: { 'x-limited': '1' } }).then((r) => r.status)));
  assert.deepEqual([404, 429].map((s) => look.filter((t) => t === s).length), [20, 10]);
});

test('one player can write only so much, and playing has a limit of its own', async () => {
  const [a, b] = [await player(), await player()];
  const post = (p: Player, path: string) => fetch(`${server.base}/api/${path}`, { method: 'POST', headers: { 'x-limited': '1', authorization: `Bearer ${p.token}` }, body: '{}' }).then((r) => r.status);
  const tries = await Promise.all(Array.from({ length: 30 }, () => post(a, 'push/off')));
  assert.deepEqual([200, 429].map((s) => tries.filter((t) => t === s).length), [20, 10]);
  assert.equal(await post(a, 'matches/NOSUCH/act'), 400, 'still free to play');
  assert.equal(await post(b, 'push/off'), 200, 'nobody else is held up');
  assert.equal(await post(a, 'signout/others'), 200, 'nor is taking the account back');
  assert.equal(await post(a, 'signout'), 200, 'signing out always works');
  // More than two windows of ten seconds allow, so some are refused wherever the windows fall.
  const acts = await Promise.all(Array.from({ length: 45 }, () => post(b, 'matches/NOSUCH/act')));
  assert.ok(acts.filter((t) => t === 429).length >= 5);
});

test('presence: switching to and fro without end reaches friends only so often, and closing still counts', async () => {
  const [a, friend] = [await player(), await player()];
  await befriend(a, friend);
  const [ear, live] = [listen(friend.token), listen(a.token)];
  await Promise.all([ear.opened, live.opened]);
  for (let i = 0; i < 60; i++) {
    live.ws.send(i % 2 ? 'here' : 'away');
    await new Promise((r) => setTimeout(r, 15)); // or the Hub sees only the last of them
  }
  live.ws.close();
  await until('offline', async () => !(await friend.home()).friends[0].online);
  await quiet();
  const heard = ear.got.filter((p) => p.type === 'presence' && p.id === a.me.id).length;
  assert.ok(heard > 2 && heard <= 22, String(heard));
  ear.ws.close();
});

test('link previews name who sent the link while it works, and every link still opens the app', async () => {
  const [a, b] = [await player(), await player()];
  const { code } = await a.post('matches', { settings: untimed(5) });
  const preview = async (path: string) => {
    const res = await fetch(`${server.base}${path}`);
    const page = await res.text();
    assert.equal(res.status, 200);
    assert.match(page, /<div id="root">/);
    const tag = (name: string) => page.match(new RegExp(`property="og:${name}" content="([^"]*)"`))?.[1];
    return [tag('title'), tag('description')];
  };
  const plain = await preview('/');
  assert.equal(plain[0], 'Backgammon');
  assert.deepEqual(await preview(`/j/${code.toLowerCase()}`), [`${a.me.name} invites you to play backgammon`, 'Match to 5, no time limit']);
  assert.equal((await preview(`/add/${a.me.friendCode}`))[0], `${a.me.name} wants to play backgammon with you`);
  await b.post(`matches/${code}/join`);
  for (const path of [`/j/${code}`, '/j/NOSUCH', '/j/%E0', '/add/NOSUCH']) assert.deepEqual(await preview(path), plain, path);
});

const newList = () => randomBytes(32).toString('hex');

async function fairInvite(settings: MatchSettings) {
  const [a, b] = [await player(), await player()];
  const lists = { w: newList(), b: newList() };
  const created = await a.post('matches', { settings, seal: anchorOf(lists.w) });
  const code = created.code;
  return { a, b, lists, created, code };
}

/** What a phone does: check the server's story, attach its number if due, send. */
function phones({ a, b, lists, code }: Awaited<ReturnType<typeof fairInvite>>) {
  const players = { w: a, b };
  const pins: Partial<Record<Color, Pin>> = {};
  const claimOf = (v: MatchView): Claim => ({ settings: v.settings, anchors: { w: v.fair!.creator, b: v.fair!.joiner! }, events: v.fair!.events });
  const body = (view: MatchView, by: Color, action: Action) => {
    const claim = claimOf(view);
    const { match, pin } = verify(pins[by] ?? firstPin(claim), claim, by);
    const next = prepare(pin, match, by, lists[by], action, Date.now());
    pins[by] = next.pin;
    return { version: view.version, action: next.action };
  };
  const send = (view: MatchView, by: Color, action: Action) => players[by].post(`matches/${code}/act`, body(view, by, action));
  const settle = async (view: MatchView) => {
    while (view.status === 'active' && view.match!.phase === 'dice') view = await send(view, actor(view.match!)!, { type: 'link' });
    return view;
  };
  return { pins, claimOf, body, send, settle };
}

test('fair dice: no secret on the server, every roll needs both phones, and the whole match checks out', async () => {
  const match = await fairInvite({ length: 3, clock: null, fair: true });
  const { a, b, lists, code, created } = match;
  const t = phones(match);
  assert.equal((await b.get<InvitePreview>(`invites/${code}`)).seal, created.fair!.creator);
  assert.equal((await b.try(`matches/${code}/join`, {})).status, 400);
  assert.equal((await b.try(`matches/${code}/join`, { seal: anchorOf(lists.w) })).status, 400);
  let view = await b.post(`matches/${code}/join`, { seal: anchorOf(lists.b) });
  assert.equal(view.match!.phase, 'dice');
  assert.equal(view.white.id, a.me.id);
  assert.deepEqual(view.fair!.events, []);

  const wrong = { version: view.version, action: { type: 'link', link: newList() } };
  assert.equal((await b.try(`matches/${code}/act`, wrong)).status, 400);
  assert.equal((await a.try(`matches/${code}/act`, { version: view.version, action: { type: 'link', link: linkAt(lists.w, 0) } })).status, 400);

  view = await t.settle(view);
  assert.equal(view.match!.phase, 'move');
  for (let i = 0; i < 4; i++) {
    const m = view.match!;
    view = await t.settle(await t.send(view, actor(m)!, nextAction(m)));
  }
  // With fair dice a game is given up only on one's own turn.
  const turn = actor(view.match!)!;
  assert.equal((await (turn === 'w' ? b : a).try(`matches/${code}/act`, { version: view.version, action: { type: 'resign', scope: 'game' } })).status, 400);
  view = await t.send(view, turn, { type: 'resign', scope: 'game' });
  view = await t.settle(await t.send(view, 'w', { type: 'ready' }));
  if (view.status === 'active') view = await t.send(view, 'w', { type: 'resign', scope: 'match' });

  const stored = JSON.stringify(await server.query('SELECT * FROM matches WHERE code = ?', code));
  assert.ok(!stored.includes(lists.w) && !stored.includes(lists.b));
  for (const c of ['w', 'b'] as const) assert.equal(verify(t.pins[c]!, t.claimOf(view), c).match.phase, 'over');
  assert.match(checkPrompt(code, t.claimOf(view)), /seal_w = /);
});

test('fair dice: the other player can turn them on; a timed match starts when both are ready', async () => {
  const match = await fairInvite({ length: 1, clock: { perMove: 60, bank: 60 } });
  const t = phones(match);
  let view = await match.b.post(`matches/${match.code}/join`, { seal: anchorOf(match.lists.b), fair: true });
  assert.equal(view.settings.fair, true);
  assert.equal(view.match!.phase, 'ready');
  view = await t.send(view, 'w', { type: 'ready' });
  view = await t.settle(await t.send(view, 'b', { type: 'ready' }));
  assert.equal(view.match!.phase, 'move');
});

test('fair dice: nothing but the action itself gets into the record, and switching without end does not fill it', async () => {
  const match = await fairInvite({ length: 1, clock: null, fair: true });
  const { a, b, code, lists } = match;
  const view = await phones(match).settle(await b.post(`matches/${code}/join`, { seal: anchorOf(lists.b) }));
  const mover = view.match!.turn === 'w' ? a : b;
  const moves = wholeTurn(view.match!);
  const junk = 'x'.repeat(1000);
  const { version } = await mover.post(`matches/${code}/act`, {
    version: view.version, action: { type: 'move', moves: moves.map((m) => ({ ...m, junk })), scope: junk, on: junk, more: junk },
  });
  const [{ events }] = await server.query('SELECT events FROM matches WHERE code = ?', code);
  assert.deepEqual((JSON.parse(String(events)) as { action: Action }[]).at(-1)!.action, { type: 'move', moves });

  await server.query("UPDATE matches SET state = json_set(state, '$.switched', json(?)) WHERE code = ?", '{"w":20,"b":20}', code);
  const act = (action: Action) => mover.try(`matches/${code}/act`, { version, action });
  assert.equal((await act({ type: 'takeOff', on: true })).status, 409);
  // It would stand in the record and stop the other phone.
  assert.equal((await act({ type: 'takeOff', on: false })).status, 200, 'off always works');
  await mover.post(`matches/${code}/act`, { version, action: { type: 'offerDraw' } });
  const { version: now, fair } = await mover.get(`matches/${code}`);
  assert.equal((await mover.try(`matches/${code}/act`, { version: now, action: { type: 'link' } })).status, 400);
  assert.equal((await mover.get(`matches/${code}`)).fair!.events.length, fair!.events.length);
  assert.equal((await mover.try(`matches/${code}/act`, { version: now, action: { type: 'resign', scope: 'match' } })).status, 200, 'it can still end');
});

test('fair dice: calling off while the last number is on its way, exactly one happens', async () => {
  for (let i = 0; i < 3; i++) {
    const match = await fairInvite({ length: 1, clock: null, fair: true });
    const { a, b, code, lists } = match;
    const t = phones(match);
    let view = await b.post(`matches/${code}/join`, { seal: anchorOf(lists.b) });
    view = await t.send(view, 'b', { type: 'link' });
    // The one who owes the second number can work the roll out already, and may not call it off.
    assert.equal((await a.try(`matches/${code}/cancel`, {})).status, 409);
    const [link, off] = await Promise.all([a.race(`matches/${code}/act`, t.body(view, 'w', { type: 'link' })), b.race(`matches/${code}/cancel`)]);
    assert.deepEqual([link.status === 200, off.status === 200].sort(), [false, true]);
    const after = await a.get(`matches/${code}`);
    assert.equal(after.status, link.status === 200 ? 'active' : 'closed');
    assert.equal(after.match!.phase, link.status === 200 ? 'move' : 'dice');
  }
});

test('fair dice: waiting for a number, however long, neither wins the match nor calls it off', async () => {
  const match = await fairInvite({ length: 3, clock: null, fair: true });
  const { a, b, code, lists } = match;
  const t = phones(match);
  let view = await t.settle(await b.post(`matches/${code}/join`, { seal: anchorOf(lists.b) }));
  const mover = actor(view.match!)!;
  view = await t.send(view, mover, nextAction(view.match!));
  view = await t.settle(view);
  const [roller, waiter] = view.match!.turn === 'w' ? [a, b] : [b, a];
  // The roller asks, and their opponent never answers.
  view = await t.send(view, view.match!.turn, { type: 'roll' });
  assert.equal((await roller.try(`matches/${code}/cancel`, {})).status, 409);
  await server.query('UPDATE matches SET updated_at = updated_at - ? WHERE code = ?', 8 * 24 * 3600_000, code);
  assert.equal((await waiter.try(`matches/${code}/cancel`, {})).status, 409);
  assert.equal((await roller.try(`matches/${code}/cancel`, {})).status, 409);
  assert.equal((await roller.get(`matches/${code}`)).status, 'active');
});

/** The end the server shows is the one a phone works out from the record. */
function assertFollows(v: MatchView) {
  const worked = replay(v.settings, { w: v.fair!.creator, b: v.fair!.joiner! }, v.fair!.events);
  assert.ok(sameEnd(worked, v.match!), JSON.stringify([worked.phase, worked.winner, v.match!.phase, v.match!.winner]));
}

test('fair dice: resigning, a deleted account and a draw all end the match in the record too', async () => {
  for (const end of ['resign', 'delete', 'draw'] as const) {
    for (const rolled of [false, true]) {
      const match = await fairInvite({ length: 3, clock: null, fair: true });
      const { a, b, code, lists } = match;
      const t = phones(match);
      let view = await b.post(`matches/${code}/join`, { seal: anchorOf(lists.b) });
      if (rolled) view = await t.settle(view);
      // Nobody can take a win by posting it as an ordinary action.
      assert.equal((await a.try(`matches/${code}/act`, { version: view.version, action: { type: 'claim' as never } })).status, 400);
      const act = (who: typeof a, version: number, action: Action) => who.post(`matches/${code}/act`, { version, action });
      if (end === 'resign') await act(a, view.version, { type: 'resign', scope: 'match' });
      else if (end === 'delete') await a.post('me/delete');
      else await act(b, (await act(a, view.version, { type: 'offerDraw' })).version, { type: 'acceptDraw' });
      const after = await b.get(`matches/${code}`);
      assert.equal(after.status, 'finished');
      assertFollows(after);
    }
  }
});

test('fair dice: a draw both agree on ends the match and counts for nobody', async () => {
  for (const accept of [false, true]) {
    const match = await fairInvite({ length: 3, clock: null, fair: true });
    const { a, b, code, lists } = match;
    const t = phones(match);
    const view = await t.settle(await b.post(`matches/${code}/join`, { seal: anchorOf(lists.b) }));
    const act = (who: typeof a, version: number, type: string) => who.try(`matches/${code}/act`, { version, action: { type } });
    assert.equal((await act(a, view.version, 'acceptDraw')).status, 400);
    const offered = (await act(a, view.version, 'offerDraw')).data as MatchView;
    assert.equal(offered.status, 'active');
    assert.equal((await act(a, offered.version, 'acceptDraw')).status, 400);
    const answered = (await act(b, offered.version, accept ? 'acceptDraw' : 'declineDraw')).data as MatchView;
    assert.deepEqual([answered.status, answered.winner], accept ? ['finished', null] : ['active', null]);
    // Once per player; and nothing moves in a match that has ended.
    assert.equal((await act(a, answered.version, 'offerDraw')).status, accept ? 409 : 400);
    for (const p of [a, b]) {
      const home = await p.home();
      assert.deepEqual([home.me.stats.played, home.me.stats.won], [0, 0]);
      if (accept) assert.equal(home.matches.find((m) => m.code === code)!.won, null);
    }
  }
});

test('fair dice: a draw offer waits for an answer, so the list of matches says so', async () => {
  const match = await fairInvite({ length: 3, clock: null, fair: true });
  const { a, b, code, lists } = match;
  const t = phones(match);
  let view = await t.settle(await b.post(`matches/${code}/join`, { seal: anchorOf(lists.b) }));
  const mover = actor(view.match!)!;
  view = await t.settle(await t.send(view, mover, nextAction(view.match!)));
  const [roller, waiter] = view.match!.turn === 'w' ? [a, b] : [b, a];
  view = await t.send(view, view.match!.turn, { type: 'roll' });
  await waiter.post(`matches/${code}/act`, { version: view.version, action: { type: 'offerDraw' } });
  assert.equal((await roller.home()).matches.find((m) => m.code === code)!.yourMove, true);
});

test('fair dice: an offer of a draw does not make a move too late that was sent before it, and phones agree', async () => {
  const match = await fairInvite({ length: 3, clock: { perMove: 30, bank: 0 }, fair: true });
  const { a, b, code, lists } = match;
  const t = phones(match);
  let view = await b.post(`matches/${code}/join`, { seal: anchorOf(lists.b) });
  for (const by of ['w', 'b'] as const) if (view.match!.phase === 'ready') view = await t.send(view, by, { type: 'ready' });
  view = await t.settle(view);
  const by = actor(view.match!)!;
  const [mover, waiter] = by === 'w' ? [a, b] : [b, a];
  const late = t.body(view, by, nextAction(view.match!));
  await waiter.post(`matches/${code}/act`, { version: view.version, action: { type: 'offerDraw' } });
  const after = await mover.post(`matches/${code}/act`, late);
  assert.equal(after.match!.log.length, view.match!.log.length + 1);
  verify(t.pins[by]!, t.claimOf(after), by);
});

test('fair dice: accepting a draw while its maker plays on, exactly one happens', async () => {
  for (let i = 0; i < 3; i++) {
    const match = await fairInvite({ length: 3, clock: null, fair: true });
    const { a, b, code, lists } = match;
    const t = phones(match);
    let view = await t.settle(await b.post(`matches/${code}/join`, { seal: anchorOf(lists.b) }));
    const by = view.match!.turn;
    const [maker, other] = by === 'w' ? [a, b] : [b, a];
    // The move is made ready first: the helper's phone does not know an offer it did not send itself.
    const next = t.body(view, by, nextAction(view.match!));
    view = await maker.post(`matches/${code}/act`, { version: view.version, action: { type: 'offerDraw' } });
    const [move, accept] = await Promise.all([
      maker.race(`matches/${code}/act`, { ...next, version: view.version }),
      other.race(`matches/${code}/act`, { version: view.version, action: { type: 'acceptDraw' } }),
    ]);
    assert.deepEqual([move.status === 200, accept.status === 200].sort(), [false, true]);
    const after = await a.get(`matches/${code}`);
    assert.deepEqual([after.status, after.winner], accept.status === 200 ? ['finished', null] : ['active', null]);
    assert.equal(after.match!.draw![by], accept.status === 200 ? 'offered' : 'declined');
  }
});

test('notifications: a draw is offered, declined, and accepted, also to the one who is not on turn', async () => {
  for (const accept of [false, true]) {
    const match = await fairInvite({ length: 3, clock: null, fair: true });
    const { a, b, code, lists } = match;
    const t = phones(match);
    const view = await t.settle(await b.post(`matches/${code}/join`, { seal: anchorOf(lists.b) }));
    // The one who is not on turn is asked.
    const [mover, waiter] = view.match!.turn === 'w' ? [a, b] : [b, a];
    const [asked, asker] = [await reachable(waiter), await reachable(mover)];
    const offered = await mover.post(`matches/${code}/act`, { version: view.version, action: { type: 'offerDraw' } });
    assert.equal((await asked.nth(1)).body, 'Offers a draw.');
    await waiter.post(`matches/${code}/act`, { version: offered.version, action: { type: accept ? 'acceptDraw' : 'declineDraw' } });
    assert.equal((await asker.nth(1)).body, accept ? 'The match is over. It’s a draw.' : 'Declined your draw.');
  }
});

test('reminders: with fair dice, whoever the number is awaited from', async () => {
  const { b, lists, code } = await fairInvite({ length: 3, clock: null, fair: true });
  await b.post(`matches/${code}/join`, { seal: anchorOf(lists.b) });
  const phone = await reachable(b);
  await hourlyRun(dueAt(await waitingSince(code)));
  assert.equal((await phone.nth(1)).body, 'Is still waiting for you to open the app so they can roll.');
});

test('reminders: somebody with many waiting matches gets a few an hour, so that others get theirs', async () => {
  const [a, b, other] = [await player(), await player(), await started(untimed())];
  const phones = [await reachable(a), await reachable(b)];
  const theirs = await reachable(other[other.view.match!.turn]);
  const matches = await Promise.all(Array.from({ length: 12 }, () => started(untimed(), a, b)));
  // Which of the two has to move is drawn, so make it the same one in most of them, and the hour the same for all.
  const since = await waitingSince(other.code);
  for (const { code } of matches) await server.query('UPDATE matches SET updated_at = ? WHERE code = ?', since, code);
  const before = phones.map((p) => p.mine().length);
  await hourlyRun(dueAt(since));
  await theirs.nth(1);
  await quiet();
  const waiting = [a, b].map((p) => matches.filter((m) => m[m.view.match!.turn].me.id === p.me.id).length);
  assert.deepEqual(phones.map((p, i) => p.mine().length - before[i]), waiting.map((n) => Math.min(n, 3)));
  assert.ok(Math.max(...waiting) > 3);
});

test('reminders: everybody hears one thing before anybody hears more, and a run stays within its 50 messages', async () => {
  const other = await started(untimed());
  const theirs = await reachable(other[other.view.match!.turn]);
  const greedy = await Promise.all(Array.from({ length: 4 }, () => player()));
  const signIn = await Promise.all(greedy.map(async (p) => (await p.post<{ code: string }>('signin-code')).code));
  const devices = await Promise.all(greedy.map(async (p, i) => [await reachable(p), ...await Promise.all(Array.from({ length: 4 }, async () =>
    reachable(as((await request<Session>(server.base, 'signin', undefined, { code: signIn[i] })).data.token, p.me))))]));
  // An hour in which no match of another test began to wait.
  const since = await waitingSince(other.code) - 100 * 24 * HOUR;
  await server.query('UPDATE matches SET updated_at = ? WHERE code = ?', since, other.code);
  for (const pair of [[0, 1], [2, 3]]) {
    const matches = await Promise.all(Array.from({ length: 16 }, () => started(untimed(), greedy[pair[0]], greedy[pair[1]])));
    for (const { code } of matches) await server.query('UPDATE matches SET updated_at = ? WHERE code = ?', since, code);
  }
  await quiet();
  const count = () => [theirs, ...devices.flat()].reduce((n, d) => n + d.mine().length, 0);
  const before = count();
  const heard = theirs.mine().length;
  await hourlyRun(dueAt(since));
  await until('the reminders', () => count() - before >= 50);
  await quiet();
  assert.equal(count() - before, 50);
  assert.equal(theirs.mine().length - heard, 1);
});

test('notifications: an account keeps its five newest devices, also when more are added at once', async () => {
  const a = await player();
  const { code } = await a.post<{ code: string }>('signin-code');
  const sessions = await Promise.all(Array.from({ length: 8 }, async () => as((await request<Session>(server.base, 'signin', undefined, { code })).data.token, a.me)));
  const held = async () => (await server.query('SELECT endpoint FROM push_subscriptions WHERE user_id = ? ORDER BY created_at, rowid', a.me.id)).map((r) => r.endpoint);
  await Promise.all(sessions.slice(0, 7).map(async (s) => s.race('push', (await device()).subscription)));
  const five = await held();
  assert.equal(five.length, 5);
  const { subscription } = await device();
  await sessions[7].post('push', subscription);
  assert.deepEqual(await held(), [...five.slice(1), subscription.endpoint], 'the oldest makes room');
});

test('challenges nobody answered are removed by the hourly run', async () => {
  const { data } = await request<{ challenge: string }>(server.base, 'signin/options', undefined, {});
  const { data: fresh } = await request<{ challenge: string }>(server.base, 'signin/options', undefined, {});
  await server.query('UPDATE challenges SET expires_at = 1 WHERE challenge = ?', data.challenge);
  const kept = async (challenge: string) => (await server.query('SELECT 1 FROM challenges WHERE challenge = ?', challenge)).length;
  await request(server.base, 'signin/options', undefined, {});
  assert.equal(await kept(data.challenge), 1, 'not with every request');
  await hourlyRun(Math.floor(Date.now() / HOUR) * HOUR);
  await until('the old one to go', async () => !(await kept(data.challenge)));
  assert.equal(await kept(fresh.challenge), 1);
});

test('the lists that read every finished match can be asked for only so often', async () => {
  const [a, b] = [await player(), await player()];
  const get = (p: Player, path: string) => fetch(`${server.base}/api/${path}`, { headers: { 'x-limited': '1', authorization: `Bearer ${p.token}` } }).then((r) => r.status);
  const tries = await Promise.all(Array.from({ length: 50 }, (_, i) => get(a, i % 2 ? 'home' : `people/${b.me.id}/matches`)));
  assert.ok(tries.filter((s) => s === 429).length >= 10 && tries.filter((s) => s === 200).length >= 20, String(tries));
  assert.equal(await get(b, 'home'), 200, 'nobody else is held up');
  assert.equal(await get(a, 'matches/NOSUCH'), 404, 'a match itself still loads');
});

test('a body that does not say how long it is ends at the limit too', async () => {
  const send = (parts: string[]) => fetch(`${server.base}/api/signin`, {
    method: 'POST', duplex: 'half', body: new ReadableStream({ start(to) { for (const p of parts) to.enqueue(new TextEncoder().encode(p)); to.close(); } }),
  } as RequestInit).then((r) => r.status);
  assert.equal(await send(['{"code":', '"WR\u00d6NG"}']), 401);
  assert.equal(await send(['{"code":"', 'x'.repeat(6000), 'x'.repeat(6000), '"}']), 413);
});

test('no other site may show the app inside its own page', async () => {
  for (const path of ['', 'profile', 'j/ABCDEF', 'add/ABCDEFGH']) {
    const { headers } = await fetch(`${server.base}/${path}`);
    assert.equal(headers.get('content-security-policy'), "frame-ancestors 'none'", path);
    assert.equal(headers.get('x-content-type-options'), 'nosniff', path);
  }
});

test('nothing failed inside the Worker', () => {
  assert.doesNotMatch(server.output.join(''), /✘|Uncaught|presence|push Error|notify/);
});

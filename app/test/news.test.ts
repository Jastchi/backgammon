import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Home, MatchSummary } from '../src/contract.ts';
import { createMatch, sameWait, startGame, type Match } from '../src/match.ts';
import { homeNews, matchNews, reminder } from '../src/news.ts';

const row = (code: string, patch: Partial<MatchSummary> = {}) => ({ code, status: 'active', yourMove: false, incoming: false, won: null, opponent: { id: 'm', name: 'Mara' }, ...patch }) as MatchSummary;
const home = (matches: MatchSummary[], requests: Home['requests'] = []) => ({ matches, requests }) as Home;
const bodies = (old: Home, next: Home) => homeNews(old, next).map((n) => `${n.path} ${n.body}`);
/** White has just opened. */
const m = startGame(createMatch({ length: 5, clock: null }), 0, (() => { const dice = [0.9, 0.1]; return () => dice.shift()!; })());

test('home: only what changed towards you is news', () => {
  assert.deepEqual(bodies(home([row('A')]), home([row('A', { yourMove: true })])), ['/match/A It’s your turn.']);
  assert.deepEqual(bodies(home([row('A', { yourMove: true })]), home([row('A')])), [], 'you moved');
  assert.deepEqual(bodies(home([]), home([row('B', { status: 'open', incoming: true })])), ['/j/B Challenges you to a match.']);
  assert.deepEqual(bodies(home([row('C', { status: 'open' })]), home([row('C', { yourMove: true })])), ['/match/C Joined your match.']);
  assert.deepEqual(bodies(home([row('C', { status: 'open', incoming: true })]), home([row('C', { yourMove: true })])), [], 'you accepted');
  assert.deepEqual(bodies(home([row('D')]), home([row('D', { status: 'finished', won: true })])), ['/match/D The match is over. You won.']);
  assert.deepEqual(bodies(home([]), home([row('E', { status: 'finished', won: true })])), [], 'an old result');
  assert.deepEqual(bodies(home([]), home([], [{ id: 'x', name: 'Tom' }])), ['/friends Wants to be your friend.']);
});

test('a match: your turn, a double, the next game, the end; nothing for whoever is still waiting or waiting already', () => {
  const say = (before: Match, after: Match, you: 'w' | 'b') => matchNews(before, after, you, 'Mara', 'A')?.body ?? null;
  const blacks: Match = { ...m, turn: 'b', phase: 'roll' };
  assert.equal(say({ ...m, turn: 'w' }, blacks, 'b'), 'It’s your turn.');
  assert.equal(say({ ...m, turn: 'w' }, blacks, 'w'), null);
  assert.equal(say({ ...m, turn: 'w', draw: { w: 'offered' } }, { ...blacks, draw: { w: 'declined' } }, 'b'), 'It’s your turn.', 'they offered a draw, then moved');
  assert.equal(say(blacks, { ...blacks, phase: 'move' }, 'b'), null, 'still your turn');
  assert.equal(say(blacks, { ...blacks, phase: 'double' }, 'w'), 'Wants to double.');
  assert.equal(say({ ...m, turn: 'w' }, { ...m, phase: 'ready', ready: { w: false, b: false } }, 'b'), 'The next game is ready.');
  assert.equal(say(m, { ...m, phase: 'over', winner: 'b' }, 'b'), 'The match is over. You won.');
});

test('a reminder goes to whoever the match waits for', () => {
  const say = (now: Match, days = 1) => (['w', 'b'] as const).map((c) => reminder(now, c, 'Mara', 'A', days)?.body ?? null);
  assert.deepEqual(say(m), ['Is still waiting for your move.', null]);
  assert.deepEqual(say({ ...m, phase: 'double' }), [null, 'Is still waiting for your answer to the double.']);
  assert.deepEqual(say({ ...m, phase: 'ready' }), ['The next game is still waiting for you.', 'The next game is still waiting for you.']);
  assert.deepEqual(say({ ...m, phase: 'over', winner: 'w' }), [null, null]);
  assert.deepEqual(say(m, 3), ['Has been waiting 3 days for your move.', null]);
  assert.deepEqual(say({ ...m, phase: 'double' }, 3), [null, 'Has been waiting 3 days for your answer to the double.']);
  assert.equal(say({ ...m, phase: 'ready' }, 7)[0], 'The next game has been waiting 7 days for you.');
  assert.deepEqual(say({ ...m, draw: { w: 'offered' } }), ['Is still waiting for your move.', 'Is still waiting for your answer to the draw offer.']);
});

test('only a roll with dice to play goes on with the same wait', () => {
  const toRoll: Match = { ...m, phase: 'roll', dice: null };
  assert.equal(sameWait(toRoll, m), true);
  const danced: Match = { ...m, turn: 'b', log: [{ by: 'w', type: 'turn', dice: [6, 6], moves: [] }] };
  assert.equal(sameWait(toRoll, danced), false, 'nothing could be played, so it is the next turn');
  assert.equal(sameWait({ ...m, phase: 'double' }, m), false, 'a double was taken');
  assert.equal(sameWait(m, { ...m, draw: { w: 'offered' } }), false, 'the other has a draw to answer');
  assert.equal(sameWait({ ...m, draw: { b: 'offered' } }, { ...m, draw: { b: 'declined' } }), true, 'still the same turn');
  assert.equal(sameWait(m, { ...m, phase: 'over' }), false);
  const between: Match = { ...m, phase: 'ready' };
  assert.equal(sameWait(m, between), false, 'the game ended');
  assert.equal(sameWait(between, m), false, 'the next one began');
  assert.equal(sameWait(between, { ...between, draw: { w: 'offered' } }), true, 'both were waited for already');
});

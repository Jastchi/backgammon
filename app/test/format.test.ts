import assert from 'node:assert/strict';
import test from 'node:test';
import { ago, clockSentence, clockText, invitePath, isName, recordText, resultText, settingsText, standingText } from '../src/format.ts';

test('clock settings read as people say them', () => {
  assert.equal(clockText(null), 'No time limit');
  assert.equal(clockText({ perMove: 60, bank: 0 }), '1 min per move');
  assert.equal(clockText({ perMove: 60, bank: 600 }), '10 min + 1 min per move');
  assert.equal(clockText({ perMove: 0, bank: 600 }), '10 min per game');
  assert.equal(clockText({ perMove: 90, bank: 0 }), '90 s per move');
  assert.equal(settingsText({ length: 5, clock: null }), 'Match to 5, no time limit');
  assert.equal(settingsText({ length: 1, clock: { perMove: 15, bank: 0 } }), 'Single game, 15 s per move');
});

test('the clock sentence covers every combination', () => {
  assert.equal(clockSentence({ perMove: 60, bank: 600 }), 'Every move starts with 1 free minute. After that, your 10 minutes run. If they run out, you lose the match.');
  assert.equal(clockSentence({ perMove: 90, bank: 60 }), 'Every move starts with 90 free seconds. After that, your 1 minute runs. If it runs out, you lose the match.');
  assert.match(clockSentence({ perMove: 30, bank: 0 }), /30 seconds for every move/);
  assert.match(clockSentence({ perMove: 0, bank: 300 }), /5 minutes per game/);
  assert.match(clockSentence(null), /as long as you like/);
});

test('standings, results and records', () => {
  assert.equal(standingText({ settings: { length: 5, clock: null }, score: { you: 2, them: 1 } }), '2–1 in a match to 5');
  assert.equal(standingText({ settings: { length: 1, clock: null }, score: { you: 0, them: 0 } }), 'Single game');
  assert.equal(resultText({ won: true }), 'You won');
  assert.equal(recordText({ won: 4, lost: 2 }, 'mara'), 'You lead 4–2');
  assert.equal(recordText({ won: 1, lost: 3 }, 'mara'), 'mara leads 3–1');
  assert.equal(recordText({ won: 2, lost: 2 }, 'mara'), 'Level at 2–2');
  assert.equal(recordText({ won: 0, lost: 0 }, 'mara'), 'No wins or losses yet');
});

test('times are relative to calendar days', () => {
  const now = new Date(2026, 11, 22, 9, 0).getTime();
  const at = (...a: [number, number, number, number, number]) => ago(new Date(...a).getTime(), now);
  assert.equal(ago(now + 5000, now), 'just now');
  assert.equal(at(2026, 11, 22, 8, 55), '5 min ago');
  assert.equal(at(2026, 11, 22, 6, 0), '3 h ago');
  assert.equal(at(2026, 11, 21, 23, 0), 'yesterday');
  assert.equal(at(2026, 11, 18, 23, 0), '4 days ago');
  assert.equal(at(2026, 10, 3, 12, 0), '3 Nov');
  assert.equal(at(2025, 10, 3, 12, 0), '3 Nov 2025');
});

test('invite codes and links are recognised however they are pasted', () => {
  assert.equal(invitePath('k7 m2-pq'), '/j/K7M2PQ');
  assert.equal(invitePath('https://example.com/j/K7M2PQ'), '/j/K7M2PQ');
  assert.equal(invitePath('Play me: https://example.com/add/abC-9_x'), '/add/abC-9_x');
  assert.equal(invitePath('hello'), null);
  assert.equal(invitePath(''), null);
});

test('names', () => {
  assert.ok(isName('mara_2'));
  assert.ok(!isName('m'));
  assert.ok(!isName('two words'));
});

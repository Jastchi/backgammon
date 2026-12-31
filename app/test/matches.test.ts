import assert from 'node:assert/strict';
import test from 'node:test';
import { between } from '../src/matches.ts';

const row = (code: string, updatedAt: number, more: object = {}) => ({ code, updatedAt, status: 'finished', won: true, opponent: { id: 'anna', name: 'Anna' }, ...more }) as never;

test('a match that is in both lists counts once, and as the live list has it', () => {
  const live = [row('B', 2, { won: null }), row('C', 3), row('D', 4, { status: 'active', won: null }), row('X', 9, { opponent: { id: 'ben', name: 'Ben' } })];
  const { active, finished, record, opponent } = between('anna', live, [row('C', 3), row('B', 2), row('A', 1, { won: false })]);
  assert.deepEqual(active.map((m) => m.code), ['D']);
  assert.deepEqual(finished.map((m) => m.code), ['C', 'B', 'A']);
  assert.deepEqual(record, { won: 1, lost: 1 });
  assert.equal(opponent?.name, 'Anna');
});

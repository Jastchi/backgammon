import assert from 'node:assert/strict';
import test from 'node:test';
import type { Decision } from '../src/analysis/analyse.ts';
import { costText, decisionTitle, didText, gameScore, gradeName } from '../src/match-ui/verdict.ts';

const names = { you: 'w', them: 'Anna' } as const;
const played = { type: 'turn', by: 'w', dice: [6, 1], moves: [] } as never;
const decision = (more: Partial<Decision>) => ({ by: 'w', kind: 'move', grade: 'best', lost: 0, better: null, idea: null, ...more }) as Decision;

test('a decision about the cube is right, not a best move', () => {
  assert.equal(gradeName(decision({})), 'Best move');
  assert.equal(gradeName(decision({ kind: 'take' })), 'Right decision');
  assert.equal(gradeName(decision({ kind: 'take', grade: 'blunder' })), 'Blunder');
  assert.deepEqual(didText(decision({ kind: 'double', grade: 'mistake', by: 'b' }), played, names), { did: 'Anna doubled.', better: 'Better: roll without doubling.' });
  assert.equal(decisionTitle(decision({ kind: 'roll' }), played, names), 'You, missed double');
  assert.equal(decisionTitle(decision({}), played, names), 'You, 6 and 1');
});

test('what a mistake cost, in whole percent', () => {
  assert.equal(costText(decision({ lost: 0 }), names, 1), null);
  assert.equal(costText(decision({ lost: 0.001 }), names, 1), 'That cost you less than 1% of your chance to win the game.');
  assert.equal(costText(decision({ lost: 0.12, by: 'b' }), names, 5), 'That cost Anna 12% of their chance to win the match.');
});

test('how a player did counts only their own decisions', () => {
  const all = [decision({}), decision({ grade: 'slip' }), decision({ grade: 'blunder' }), decision({ grade: 'slip' }), decision({ by: 'b' })];
  assert.deepEqual(gameScore(all, 'w', names, true), { title: 'You: 1 of 4 good', detail: '1 blunder, 2 small slips.' });
  assert.deepEqual(gameScore(all, 'b', names, false), { title: 'Anna decided everything well', detail: 'No mistakes in this game.' });
  assert.deepEqual(gameScore([], 'b', names, false), { title: 'Anna had nothing to decide', detail: null });
});

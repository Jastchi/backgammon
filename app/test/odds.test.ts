import assert from 'node:assert/strict';
import test from 'node:test';
import type { LogEntry } from '../src/match.ts';
import { countDice, rollTable, usualDoubles, usualPips } from '../src/match-ui/odds.ts';
import type { Color } from '../src/rules.ts';

const turn = (by: Color, a: number, b: number): LogEntry => ({ by, type: 'turn', dice: [a, b], moves: [] });

test('dice are counted for each player over all games, without the opening rolls', () => {
  const count = countDice([
    [turn('w', 6, 1), turn('b', 3, 3), { by: 'w', type: 'double', value: 2 }, { by: 'b', type: 'take', value: 2 }, turn('w', 5, 2)],
    [turn('b', 1, 2), turn('w', 6, 6)],
    [],
  ]);
  const { pairs, ...white } = count.w;
  assert.deepEqual(white, { rolls: 2, pips: 31, doubles: 1, faces: [0, 1, 0, 0, 1, 2] });
  assert.deepEqual([pairs[4][1], pairs[1][4], pairs[5][5], pairs.flat().reduce((a, b) => a + b)], [1, 0, 1, 2], 'first die first');
  const { pairs: theirs, ...black } = count.b;
  assert.deepEqual(black, { rolls: 1, pips: 12, doubles: 1, faces: [0, 0, 2, 0, 0, 0] });
  assert.equal(theirs[2][2], 1);
});

test('what is usual matches the chances of fair dice', () => {
  assert.deepEqual(usualDoubles(1), [0, 1]);
  assert.deepEqual(usualDoubles(36), [2, 11]);
  const all = Array.from({ length: 36 }, (_, i) => turn('w', 1 + Math.floor(i / 6), 1 + (i % 6)));
  const { w } = countDice([[turn('w', 2, 1), ...all]]);
  assert.equal(w.doubles, 6);
  const [low, high] = usualPips(36);
  assert.ok(Math.abs((low + high) / 2 - w.pips / 36) < 1e-9, 'centred on the average of all 36 rolls');
  const [few, many] = [usualPips(10), usualPips(1000)];
  assert.ok(few[1] - few[0] > many[1] - many[0], 'narrower with more rolls');
});

test('the table of rolls has every roll, numbers the games and marks the openings', () => {
  const table = rollTable([[turn('w', 6, 1), { by: 'b', type: 'double', value: 2 }, turn('b', 3, 3)], null, [turn('b', 1, 2)]], { w: 'jan', b: 'mara' });
  assert.deepEqual(table.split('\n').map((row) => row.split('\t')), [
    ['Game', 'Player', 'Die 1', 'Die 2', 'Note'],
    ['1', 'jan', '6', '1', 'opening'],
    ['1', 'mara', '3', '3', ''],
    ['3', 'mara', '1', '2', 'opening'],
  ]);
});

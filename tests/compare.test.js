import test from 'node:test';
import assert from 'node:assert/strict';
import { compareStat } from '../site/compare.js';

const match = (...values) => ({ stats: values.map((value, i) => ({ steam64_id: String(i), value })) });
const read = (player) => player.value;

test('compares the player with the others of the same matches', () => {
  const matches = [match(3, 1, 2), match(5, 4, 9)];
  assert.deepEqual(compareStat(matches, '0', read), { own: 4, others: 4, beaten: 0.75 });
  assert.equal(compareStat(matches, '0', read, true).beaten, 0.25);
});
test('skips matches without a value', () => {
  assert.deepEqual(compareStat([match(null, 1), match(2, null, 1)], '0', read), { own: 2, others: 1, beaten: 1 });
  assert.equal(compareStat([match(null, 1)], '0', read), null);
  assert.equal(compareStat([match(1, 2)], 'absent', read), null);
});

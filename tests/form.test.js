import test from 'node:test';
import assert from 'node:assert/strict';
import { ticks } from '../site/form.js';

test('the scale has a few round values inside the range', () => {
  assert.deepEqual(ticks(430, 720), [500, 600, 700]);
  assert.deepEqual(ticks(5.2, 16.1), [10, 15]);
  assert.deepEqual(ticks(6, 91), [25, 50, 75]);
  assert.deepEqual(ticks(0, 20), [0, 5, 10, 15, 20]);
  for (const [low, high] of [[-0.12, 0.31], [12, 58], [3, 4]]) {
    const found = ticks(low, high);
    assert.ok(found.length >= 2 && found.length <= 5, `${low} to ${high}: ${found}`);
    assert.ok(found.every((value) => value >= low && value <= high));
  }
});

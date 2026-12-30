import test from 'node:test';
import assert from 'node:assert/strict';
import { overall } from '../site/form.js';

test('two metrics have to agree on the form', () => {
  assert.equal(overall(['same', 'same', 'same', 'better']), 'same');
  assert.equal(overall(['better', 'better', 'same', 'same']), 'better');
  assert.equal(overall(['better', 'jump', 'same', 'same']), 'better');
  assert.equal(overall(['better', 'better', 'worse', 'same']), 'same');
  assert.equal(overall(['worse', 'worse', 'same', 'same']), 'worse');
  assert.equal(overall(['jump', 'jump', 'worse', 'same']), 'jump');
});

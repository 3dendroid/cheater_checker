import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateCreated } from '../site/created.js';

const at = (millions) => estimateCreated(String(76561197960265728n + BigInt(millions * 1000000)), Date.UTC(2027, 0, 5));
const day = (text) => Date.parse(text);

test('estimates when an account was made', () => {
  assert.equal(new Date(at(0.022202)).getUTCFullYear(), 2003);
  assert.equal(at(100), day('2012-03-14'));
  assert.ok(at(1025) > day('2019-04-28') && at(1025) < day('2019-12-15'));
  assert.ok(at(1990) >= day('2025-08-06'));
});
test('knows that the skipped range is used for the newest accounts', () => {
  assert.equal(at(700), day('2026-08-04'));
  assert.ok(at(710) < at(700));
  assert.equal(at(600), Date.UTC(2027, 0, 5));
});

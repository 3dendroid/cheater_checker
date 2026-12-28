import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePlayers } from '../site/parse.js';

const ID = '76561197960287930';
const cases = {
  [ID]: ID,
  [`  ${ID}\n`]: ID,
  'STEAM_1:0:11101': ID,
  'STEAM_0:0:11101': ID,
  '[U:1:22202]': ID,
  'U:1:22202': ID,
  [`https://steamcommunity.com/profiles/${ID}/`]: ID,
  [`steamcommunity.com/profiles/${ID}?l=russian`]: ID,
  'https://steamcommunity.com/profiles/[U:1:22202]': ID,
  'https://steamcommunity.com/id/GabeLoganNewell/games': 'GabeLoganNewell',
  gabelogannewell: 'gabelogannewell',
  '': null,
  'two words': null,
  'https://example.com/': null,
};
for (const [text, expected] of Object.entries(cases)) {
  test(`parses ${JSON.stringify(text)}`, () => assert.deepEqual(parsePlayers(text), expected ? [expected] : []));
}

const OTHER = '76561198190537973';
test('finds several players in one text, each once', () => {
  assert.deepEqual(parsePlayers(`https://steamcommunity.com/profiles/${ID}/ https://steamcommunity.com/id/gabe/ ${OTHER} STEAM_1:0:11101`), [ID, 'gabe', OTHER]);
  assert.deepEqual(parsePlayers(`# 2 1 "one" [U:1:22202] 12:01 35 0 active\n# 3 2 "two" STEAM_1:0:11101 BOT`), [ID]);
  assert.deepEqual(parsePlayers(`${ID},gabe`), [ID]);
  assert.deepEqual(parsePlayers('gabe, foo_1'), ['gabe', 'foo_1']);
});
test('takes at most 10 players', () =>
  assert.equal(parsePlayers(Array.from({ length: 12 }, (_, i) => `765611981905379${10 + i}`).join(' ')).length, 10));

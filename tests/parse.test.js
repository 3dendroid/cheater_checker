import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePlayer } from '../site/parse.js';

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
  test(`parses ${JSON.stringify(text)}`, () => assert.equal(parsePlayer(text), expected));
}

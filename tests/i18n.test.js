import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { RU } from '../site/ru.js';

const folder = new URL('../site/', import.meta.url);
const texts = readdirSync(folder).filter((name) => name.endsWith('.js') && name !== 'ru.js')
  .flatMap((name) => [...readFileSync(new URL(name, folder), 'utf8').matchAll(/\bt\('([^']+)'/g)].map(([, text]) => text));

test('every text of the page has a Russian translation', () => {
  assert.ok(texts.length > 100);
  assert.deepEqual([...new Set(texts)].filter((text) => !Object.hasOwn(RU, text)), []);
});
test('a translation uses only the values that the text has', () => {
  const values = (text) => new Set(text.match(/\{\w+\}/g));
  const given = { '{players} banned after your check': ['{count}'],
    'Averages of the last {matches}. Others are the players of the same matches. A few matches vary a lot.': ['{count}'] };
  for (const [text, translated] of Object.entries(RU)) {
    const result = typeof translated === 'function' ? translated({ count: 5 }) : translated;
    const known = new Set([...values(text), ...(given[text] ?? [])]);
    assert.deepEqual([...values(result)].filter((value) => !known.has(value)), [], text);
  }
});
test('counts take the right Russian form', () => {
  const forms = [1, 2, 5, 11, 21].map((count) => RU['{count} match']({ count }).split(' ')[1]);
  assert.deepEqual(forms, ['матч', 'матча', 'матчей', 'матчей', 'матч']);
});

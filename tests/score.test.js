import test from 'node:test';
import assert from 'node:assert/strict';
import { assess } from '../site/score.js';

const NOW = Date.UTC(2026, 11, 27);
const ago = (days) => NOW - days * 86400000;
const player = (steam = {}, faceit = {}) => ({
  steam: steam && { created: ago(1000), hours: 1000, vacBans: 0, gameBans: 0, daysSinceLastBan: 0, ...steam },
  faceit: faceit && { created: ago(1000), level: 5, elo: 1000, matches: 300, kd: 1.0, hs: 45, winrate: 50, bans: [], ...faceit },
});
const strong = { level: 10, elo: 2300, matches: 60, kd: 1.9, hs: 68, winrate: 74 };
const verdict = (steam, faceit) => assess(player(steam, faceit), NOW).verdict;

test('new account with few hours and strong play is suspicious', () => {
  const result = assess(player({ created: ago(60), hours: 85 }, strong), NOW);
  assert.equal(result.score, 70);
  assert.equal(result.verdict, 'bad');
  assert.equal(result.reasons.reduce((sum, r) => sum + r.points, 0), 70);
});
test('average player is fine', () => assert.equal(verdict(), 'ok'));
test('new account alone is not suspicious', () => assert.equal(verdict({ created: ago(30), hours: 60 }), 'ok'));
test('good K/D alone is not suspicious', () => assert.equal(verdict({}, { kd: 1.9 }), 'ok'));
test('old experienced pro is fine', () => {
  const result = assess(player({ created: ago(4000), hours: 5000 }, strong), NOW);
  assert.equal(result.score, 0);
  assert.equal(result.verdict, 'ok');
});
test('fewer than 20 matches do not count', () =>
  assert.equal(verdict({ created: ago(60), hours: 85 }, { ...strong, matches: 19 }), 'unknown'));
test('recent VAC ban is not outweighed by an old account', () =>
  assert.equal(verdict({ created: ago(4000), hours: 5000, vacBans: 1, daysSinceLastBan: 100 }), 'warn'));
test('recent VAC ban counts without Faceit', () =>
  assert.equal(verdict({ vacBans: 1, daysSinceLastBan: 100 }, null), 'warn'));
test('Faceit ban for cheating counts, for toxicity does not', () => {
  assert.equal(verdict({}, { bans: [{ reason: 'Cheating' }] }), 'warn');
  assert.equal(verdict({}, { bans: [{ reason: 'Toxic behaviour' }] }), 'ok');
});
test('hidden Steam data gives no Steam points', () => {
  const { reasons } = assess(player({ created: null, hours: null }, strong), NOW);
  assert.ok(reasons.every((r) => !/Steam|hour/.test(r.text)), JSON.stringify(reasons));
});
test('hidden Steam data with ordinary play is unknown', () =>
  assert.equal(verdict({ created: null, hours: null }), 'unknown'));
test('no Faceit is unknown for a new account', () =>
  assert.equal(verdict({ created: ago(60), hours: 85 }, null), 'unknown'));
test('works when Steam failed', () => assert.equal(verdict(null, {}), 'unknown'));
test('works without Faceit bans data', () => assert.equal(verdict({}, { bans: null }), 'ok'));

test('any VAC or game ban is at least questionable, however old', () => {
  for (const ban of [{ vacBans: 1 }, { gameBans: 1 }]) {
    const result = assess(player({ created: ago(4000), hours: 5000, daysSinceLastBan: 3499, ...ban }), NOW);
    assert.equal(result.score, 30);
    assert.equal(result.verdict, 'warn');
  }
});
test('ten people writing about cheats are a strong sign, a few are not', () => {
  const score = (authors, steam) => assess({ ...player(steam), comments: { authors } }, NOW).score;
  assert.equal(score(10, { created: ago(4000), hours: 5000 }), 30);
  assert.equal(score(9, { created: ago(4000), hours: 5000 }), 0);
  assert.equal(score(9), 15);
  assert.equal(score(4), 0);
  assert.equal(score(10, { vacBans: 1 }), 60);
});
test('closed comments change nothing', () => assert.equal(assess({ ...player(), comments: null }, NOW).score, 0));

const leetify = (more = {}) => ({ total_matches: 100, ranks: { premier: 22000 }, rating: { aim: 88 }, stats: { reaction_time_ms: 520 }, ...more });
const judge = (steam, more) => assess({ ...player(steam, null), ...more }, NOW);
test('a strong Premier player on a new account is suspicious without Faceit', () => {
  const result = judge({ created: ago(60), hours: 85 }, { leetify: leetify() });
  assert.equal(result.score, 50);
  assert.equal(result.verdict, 'warn');
  assert.equal(judge({ created: ago(4000), hours: 5000 }, { leetify: leetify() }).score, 0);
  assert.equal(judge({ created: ago(60), hours: 85 }, { leetify: leetify({ total_matches: 19 }) }).verdict, 'unknown');
});
test('Leetify alone is enough to call an average player fine', () =>
  assert.equal(judge({}, { leetify: leetify({ ranks: { premier: null }, rating: { aim: 50 } }) }).verdict, 'ok'));
test('extreme aim adds points, a missing reaction time does not', () => {
  assert.equal(judge({}, { leetify: leetify({ rating: { aim: 96 } }) }).score, 10);
  assert.equal(judge({}, { leetify: leetify({ stats: { reaction_time_ms: 380 } }) }).score, 10);
  for (const reaction of [0, null]) assert.equal(judge({}, { leetify: leetify({ stats: { reaction_time_ms: reaction } }) }).score, 0);
});
const series = (last, older) => Array.from({ length: 60 }, (_, i) => {
  const wave = (i % 5) - 2;
  const from = i < 10 ? last : older;
  return { leetify_rating: 0, preaim: 10 + wave, accuracy_head: from.head + wave, reaction_time_ms: from.time + wave * 20 };
});
test('a sudden improvement in two metrics counts even on an old account', () => {
  const at = (last, older) => judge({ created: ago(4000), hours: 5000 }, { leetify: leetify({ recent_matches: series(last, older) }) }).score;
  assert.equal(at({ head: 30, time: 430 }, { head: 20, time: 560 }), 15);
  assert.equal(at({ head: 30, time: 560 }, { head: 20, time: 560 }), 0);
  assert.equal(at({ head: 20, time: 560 }, { head: 30, time: 430 }), 0);
});
test('banned friends and teammates weigh little', () => {
  const people = (clean, bans) => [...Array(clean).fill({ vacBans: 0, gameBans: 0, daysSinceLastBan: 0 }), ...bans.map((days) => ({ vacBans: 1, gameBans: 0, daysSinceLastBan: days }))];
  const score = (more) => judge({}, more).score;
  assert.equal(score({ mates: people(3, [100]) }), 5);
  assert.equal(score({ mates: people(3, [100, 5]) }), 10);
  assert.equal(score({ mates: people(3, [2000]) }), 0);
  assert.equal(score({ friends: people(7, [2000, 2000, 2000]) }), 5);
  assert.equal(score({ friends: people(30, [10, 20, 30]) }), 5);
  assert.equal(score({ friends: people(200, [10, 20, 30]) }), 0);
  assert.equal(score({ friends: null, mates: null }), 0);
});

const NEW_ID = '76561198660765728'; // number 700.5 million, August 2026
const OLD_ID = '76561198161265728'; // number 201 million, 2014
test('strong play on a private new account is suspicious, its age comes from the SteamID', () => {
  const hidden = { created: null, hours: null, private: true };
  const assessed = (steamid, stats) => assess({ steamid, ...player(hidden, stats) }, NOW);
  assert.equal(assessed(NEW_ID, { kd: 1.5 }).verdict, 'warn');
  assert.equal(assessed(NEW_ID, strong).verdict, 'bad');
  assert.equal(assessed(NEW_ID, {}).verdict, 'ok'); // ordinary play
  assert.equal(assessed(OLD_ID, { kd: 1.5 }).verdict, 'ok');
  assert.ok(assessed(OLD_ID, {}).reasons.every((r) => r.points > 0)); // a private old account earns no trust
});
test('hidden hours count like a private profile, an unanswered Steam does not', () => {
  assert.equal(verdict({ created: ago(500), hours: null }, { kd: 1.5 }), 'warn');
  assert.equal(verdict({ created: ago(500), hours: 900 }, { kd: 1.5 }), 'ok');
  assert.equal(assess({ steamid: NEW_ID, ...player(null, {}) }, NOW).score, 0);
});
test('a long break in service medals counts only with strong play', () => {
  const withMedals = (years, stats) => assess({ ...player({}, stats), medals: { total: 9, years } }, NOW).reasons;
  const paused = (reasons) => reasons.some((r) => /break/.test(r.text));
  assert.ok(paused(withMedals([2022, 2023], strong)));
  assert.ok(paused(withMedals([2018, 2022, 2026], strong)));
  assert.ok(!paused(withMedals([2022, 2023], {})));
  assert.ok(!paused(withMedals([2021, 2024, 2025, 2026], strong))); // came back long ago
  assert.ok(!paused(withMedals([2024], strong)));
  assert.ok(!paused(withMedals([], strong)));
  assert.equal(withMedals([2021, 2022, 2023, 2024, 2025], {}).at(-1).points, -10);
});
test('an outstanding match counts only on a new account that hides its data', () => {
  const hidden = { created: null, hours: null, private: true };
  const assessed = (steamid, steam, match) => assess({ steamid, ...player(steam, null), match }, NOW).verdict;
  assert.equal(assessed(NEW_ID, hidden, { kd: 2.4, adr: 121 }), 'warn');
  assert.equal(assessed(NEW_ID, hidden, { kd: 1.4, adr: 90 }), 'unknown');
  assert.equal(assessed(OLD_ID, hidden, { kd: 2.4, adr: 121 }), 'unknown');
  assert.notEqual(assessed(NEW_ID, { created: ago(200), hours: 700 }, { kd: 2.4, adr: 121 }), 'warn');
});

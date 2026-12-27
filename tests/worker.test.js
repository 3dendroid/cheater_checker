import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const ID = '76561197960287930';
const ORIGIN = 'https://3dendroid.github.io';
const env = { STEAM_KEY: 'steam-secret', FACEIT_KEY: 'faceit-secret' };

const replies = () => ({
  ResolveVanityURL: { response: { success: 1, steamid: ID } },
  GetPlayerSummaries: { response: { players: [{
    personaname: 'Rabscuttle', avatarfull: 'https://avatars.steamstatic.com/a.jpg',
    profileurl: 'https://steamcommunity.com/id/GabeLoganNewell/', communityvisibilitystate: 3, timecreated: 1063407589 }] } },
  GetPlayerBans: { players: [{ NumberOfVACBans: 1, NumberOfGameBans: 0, DaysSinceLastBan: 40 }] },
  GetOwnedGames: { response: { games: [{ appid: 10, playtime_forever: 5 }, { appid: 730, playtime_forever: 5130, playtime_2weeks: 600 }] } },
  '/players?': { player_id: 'p1', nickname: 'gabe', faceit_url: 'https://www.faceit.com/{lang}/players/gabe',
    activated_at: '2026-11-01T00:00:00Z', games: { cs2: { skill_level: 10, faceit_elo: 2300 } } },
  '/stats/cs2': { lifetime: { Matches: '60', 'Average K/D Ratio': '1.9', 'Average Headshots %': '68', 'Win Rate %': '74' } },
  '/bans': { items: [{ reason: 'smurfing', starts_at: '2026-12-01T00:00:00Z' }] },
});

async function call(id, table = replies(), origin = ORIGIN) {
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    const body = table[Object.keys(table).find((key) => String(url).includes(key))];
    return typeof body === 'number' ? new Response('steam-secret', { status: body }) : Response.json(body);
  };
  const response = await worker.fetch(
    new Request(`https://w.dev/?id=${encodeURIComponent(id)}`, { headers: origin ? { Origin: origin } : {} }), env);
  const text = await response.text();
  assert.ok(!text.includes('secret'), 'keys must not leak');
  return { response, urls, data: JSON.parse(text) };
}

test('collects Steam and Faceit data', async () => {
  const { response, data } = await call(ID);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.deepEqual(data, {
    steamid: ID,
    steam: { name: 'Rabscuttle', avatar: 'https://avatars.steamstatic.com/a.jpg',
      url: 'https://steamcommunity.com/id/GabeLoganNewell/', private: false, created: 1063407589000,
      hours: 86, hours2w: 10, vacBans: 1, gameBans: 0, daysSinceLastBan: 40 },
    faceit: { nickname: 'gabe', url: 'https://www.faceit.com/ru/players/gabe', created: Date.UTC(2026, 10, 1),
      level: 10, elo: 2300, matches: 60, kd: 1.9, hs: 68, winrate: 74,
      bans: [{ reason: 'smurfing', start: Date.UTC(2026, 11, 1) }] },
    errors: [],
  });
});
test('resolves a custom URL name', async () => assert.equal((await call('gabelogannewell')).data.steamid, ID));
test('unknown custom name is 404', async () =>
  assert.equal((await call('nobody', { ResolveVanityURL: { response: { success: 42 } } })).response.status, 404));
test('unknown SteamID is 404', async () =>
  assert.equal((await call(ID, { ...replies(), GetPlayerSummaries: { response: { players: [] } } })).response.status, 404));
test('private profile has no date and hours', async () => {
  const { data } = await call(ID, { ...replies(), GetOwnedGames: { response: {} },
    GetPlayerSummaries: { response: { players: [{ personaname: 'x', communityvisibilitystate: 1 }] } } });
  assert.equal(data.steam.private, true);
  assert.equal(data.steam.created, null);
  assert.equal(data.steam.hours, null);
});
test('zero playtime means it is hidden', async () => {
  const { data } = await call(ID, { ...replies(), GetOwnedGames: { response: { games: [{ appid: 730, playtime_forever: 0 }] } } });
  assert.equal(data.steam.hours, null);
});
test('no Faceit account is not an error', async () => {
  const { data } = await call(ID, { ...replies(), '/players?': 404 });
  assert.equal(data.faceit, null);
  assert.deepEqual(data.errors, []);
});
test('Faceit account without stats keeps the level', async () => {
  const { data } = await call(ID, { ...replies(), '/stats/cs2': 404 });
  assert.equal(data.faceit.level, 10);
  assert.equal(data.faceit.matches, 0);
  assert.equal(data.faceit.kd, null);
});
test('Faceit failure keeps Steam data', async () => {
  const { data } = await call(ID, { ...replies(), '/players?': 503 });
  assert.equal(data.steam.name, 'Rabscuttle');
  assert.deepEqual(data.errors, ['Faceit: ошибка 503']);
});
test('Steam failure keeps Faceit data', async () => {
  const { data } = await call(ID, { ...replies(), GetPlayerSummaries: 403 });
  assert.equal(data.steam, null);
  assert.equal(data.faceit.nickname, 'gabe');
  assert.deepEqual(data.errors, ['Steam: ключ не подошёл']);
});
test('rejects bad ids and other sites without calling the APIs', async () => {
  for (const [id, origin, status] of [['a b&key=1', ORIGIN, 400], ['', ORIGIN, 400], [ID, 'https://evil.example', 403], [ID, null, 403]]) {
    const { response, urls } = await call(id, replies(), origin);
    assert.equal(response.status, status);
    assert.equal(urls.length, 0);
  }
});

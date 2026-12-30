import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const ID = '76561197960287930';
const ORIGIN = 'https://3dendroid.github.io';
const env = { STEAM_KEY: 'steam-secret', FACEIT_KEY: 'faceit-secret', LEETIFY_KEY: 'leetify-secret' };

const replies = () => ({
  ResolveVanityURL: { response: { success: 1, steamid: ID } },
  '/comment/Profile/': { success: false, error: 'This profile is private.' },
  GetPlayerSummaries: { response: { players: [{
    personaname: 'Rabscuttle', avatarfull: 'https://avatars.steamstatic.com/a.jpg',
    profileurl: 'https://steamcommunity.com/id/GabeLoganNewell/', communityvisibilitystate: 3, timecreated: 1063407589 }] } },
  GetPlayerBans: { players: [{ NumberOfVACBans: 1, NumberOfGameBans: 0, DaysSinceLastBan: 40 }] },
  GetSteamLevel: { response: { player_level: 23 } },
  GetOwnedGames: { response: { games: [{ appid: 10, playtime_forever: 5 }, { appid: 730, playtime_forever: 5130, playtime_2weeks: 600 }] } },
  '/players?': { player_id: 'p1', nickname: 'gabe', faceit_url: 'https://www.faceit.com/{lang}/players/gabe',
    activated_at: '2026-11-01T00:00:00Z', games: { cs2: { skill_level: 10, faceit_elo: 2300 } } },
  '/stats/cs2': { lifetime: { Matches: '60', 'Average K/D Ratio': '1.9', 'Average Headshots %': '68', 'Win Rate %': '74', Wins: '44', ADR: '91.5',
    'Total 1v1 Wins': '6', 'Total 1v1 Count': '10', 'Total 1v2 Wins': '2', 'Total 1v2 Count': '9',
    'Total Entry Wins': '30', 'Total Entry Count': '50', 'Total Rounds with extended stats': '400' },
    segments: [
      { type: 'Map', mode: '5v5', label: 'Mirage', stats: { Matches: '40', 'Win Rate %': '70', 'Average K/D Ratio': '1.8' } },
      { type: 'Map', mode: '2v2', label: 'Vertigo', stats: { Matches: '3', 'Win Rate %': '33', 'Average K/D Ratio': '1' } }] },
  '/bans': { items: [{ reason: 'smurfing', starts_at: '2026-12-01T00:00:00Z' }] },
});

async function call(id, table = replies(), origin = ORIGIN, view = '') {
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    const body = table[Object.keys(table).find((key) => String(url).includes(key))];
    return typeof body === 'number' ? new Response('steam-secret', { status: body }) : Response.json(body);
  };
  const response = await worker.fetch(
    new Request(`https://w.dev/?id=${encodeURIComponent(id)}&view=${view}`, { headers: origin ? { Origin: origin } : {} }), env);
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
      url: 'https://steamcommunity.com/id/GabeLoganNewell/', private: false, created: 1063407589000, level: 23,
      hours: 86, hours2w: 10, vacBans: 1, gameBans: 0, daysSinceLastBan: 40 },
    faceit: { nickname: 'gabe', url: 'https://www.faceit.com/en/players/gabe', created: Date.UTC(2026, 10, 1),
      level: 10, elo: 2300, matches: 60, kd: 1.9, hs: 68, winrate: 74,
      wins: 44, adr: 91.5, clutches: [{ wins: 6, count: 10 }, { wins: 2, count: 9 }], entry: { wins: 30, count: 50, rounds: 400 },
      bans: [{ reason: 'smurfing', start: Date.UTC(2026, 11, 1) }],
      maps: [{ name: 'Mirage', matches: 40, winrate: 70, kd: 1.8 }] },
    comments: null,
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
  assert.deepEqual(data.errors, ['Faceit: error 503']);
});
test('Steam failure keeps Faceit data', async () => {
  const { data } = await call(ID, { ...replies(), GetPlayerSummaries: 403 });
  assert.equal(data.steam, null);
  assert.equal(data.faceit.nickname, 'gabe');
  assert.deepEqual(data.errors, ['Steam: key rejected']);
});
test('rejects bad ids and other sites without calling the APIs', async () => {
  for (const [id, origin, status] of [['a b&key=1', ORIGIN, 400], ['', ORIGIN, 400], [ID, 'https://evil.example', 403], [ID, null, 403]]) {
    const { response, urls } = await call(id, replies(), origin);
    assert.equal(response.status, status);
    assert.equal(urls.length, 0);
  }
});

const view = (name, table) => call(ID, { ...replies(), ...table }, ORIGIN, name);

test('matches view lists Faceit matches', async () => {
  const { data } = await view('matches', { '/games/cs2/stats': { items: [{ stats: {
    'Match Id': '1-abc', Map: 'de_mirage', Result: '0', Score: '13 / 8', Kills: '20', Deaths: '16', Assists: '4',
    'K/D Ratio': '1.25', 'Headshots %': '55', ADR: '88.4', 'Match Finished At': 1790000000000 } }] } });
  assert.deepEqual(data, { matches: [{ id: '1-abc', map: 'de_mirage', win: false, score: '13 / 8', kills: 20, deaths: 16,
    assists: 4, kd: 1.25, hs: 55, adr: 88.4, date: 1790000000000 }] });
});
test('matches view without Faceit is null', async () =>
  assert.deepEqual((await view('matches', { '/players?': 404 })).data, { matches: null }));
test('friends view asks for bans in hundreds and puts banned friends first', async () => {
  const ids = Array.from({ length: 150 }, (_, i) => String(76561197960265729n + BigInt(i)));
  const { data, urls } = await view('friends', {
    GetFriendList: { friendslist: { friends: ids.map((steamid) => ({ steamid })) } },
    GetPlayerSummaries: { response: { players: [{ steamid: ids[0], personaname: 'Clean', avatarmedium: 'a', profileurl: 'u' },
      { steamid: ids[1], personaname: 'Banned', avatarmedium: 'b', profileurl: 'v' }] } },
    GetPlayerBans: { players: [{ SteamId: ids[1], NumberOfVACBans: 1, NumberOfGameBans: 0, DaysSinceLastBan: 9 }] } });
  assert.equal(urls.filter((url) => url.includes('GetPlayerBans')).length, 2);
  assert.deepEqual(data.friends[0], { name: 'Banned', avatar: 'b', url: 'v', vacBans: 1, gameBans: 0, daysSinceLastBan: 9 });
  assert.equal(data.friends.at(-1).name, 'Clean');
});
test('hidden friends are null', async () =>
  assert.deepEqual((await view('friends', { GetFriendList: 401 })).data, { friends: null }));
test('stats view groups weapons and maps', async () => {
  const stat = (name, value) => ({ name, value });
  const { data } = await view('stats', { GetUserStatsForGame: { playerstats: { stats: [
    stat('total_kills', 999), stat('total_kills_headshot', 400), stat('total_kills_ak47', 50), stat('total_shots_ak47', 1000),
    stat('total_hits_ak47', 160), stat('total_rounds_map_de_dust2', 30), stat('total_wins_map_de_dust2', 18)] } } });
  assert.deepEqual(data.stats.weapons.ak47, { kills: 50, shots: 1000, hits: 160 });
  assert.deepEqual(data.stats.maps, { de_dust2: { rounds: 30, wins: 18 } });
  assert.equal(data.stats.totals.kills, 999);
  assert.equal(data.stats.totals.headshots, 400);
});
test('hidden stats are null', async () =>
  assert.deepEqual((await view('stats', { GetUserStatsForGame: 403 })).data, { stats: null }));
test('a failed view reports the reason', async () => {
  const { response, data } = await view('friends', { GetFriendList: 500 });
  assert.equal(response.status, 502);
  assert.equal(data.error, 'Steam: error 500');
});
test('unknown view is rejected', async () => assert.equal((await view('nope')).response.status, 400));

test('a failed Faceit part keeps the rest of the profile', async () => {
  const { data } = await call(ID, { ...replies(), '/bans': 500 });
  assert.equal(data.faceit.level, 10);
  assert.equal(data.faceit.kd, 1.9);
  assert.equal(data.faceit.bans, null);
  assert.deepEqual(data.errors, ['Faceit: error 500']);
  const noStats = (await call(ID, { ...replies(), '/stats/cs2': 500 })).data;
  assert.equal(noStats.faceit.matches, null);
  assert.equal(noStats.faceit.bans.length, 1);
});
test('Faceit is asked again after too many requests', async () => {
  const { data, urls } = await call(ID, { ...replies(), '/bans': 429 });
  assert.equal(urls.filter((url) => url.includes('/bans')).length, 5);
  assert.deepEqual(data.errors, ['Faceit: too many requests']);
});
test('Leetify data is passed on as it is', async () => {
  const profile = await view('leetify', { '/v3/profile?': { name: 'gabe', stats: { preaim: 9.1 } } });
  assert.deepEqual(profile.data, { leetify: { name: 'gabe', stats: { preaim: 9.1 } } });
  assert.equal(profile.response.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.match(profile.urls[0], new RegExp(`leetify.com/v3/profile\\?steam64_id=${ID}$`));
  assert.deepEqual((await view('cs2matches', { '/v3/profile/matches?': [{ id: 'm' }] })).data, { cs2matches: [{ id: 'm' }] });
});
test('a player unknown to Leetify is null', async () =>
  assert.deepEqual((await view('leetify', { '/v3/profile?': 404 })).data, { leetify: null }));

test('a missing Leetify key is named', async () => {
  const key = env.LEETIFY_KEY;
  delete env.LEETIFY_KEY;
  const { data, urls } = await view('leetify', {});
  env.LEETIFY_KEY = key;
  assert.equal(data.error, 'Leetify: LEETIFY_KEY is not set in the worker');
  assert.equal(urls.length, 0);
});

test('teammates come with bans and ranks', async () => {
  const mate = '76561197960265729';
  const { data } = await view('teammates', {
    [`steam64_id=${ID}`]: { recent_teammates: [{ steam64_id: mate, recent_matches_count: 7 }] },
    [`steam64_id=${mate}`]: { ranks: { premier: 9093, leetify: -1.2 }, rating: { aim: 40 } },
    GetPlayerSummaries: { response: { players: [{ steamid: mate, personaname: 'Mate', avatarmedium: 'a', timecreated: 1063407589 }] } },
    GetPlayerBans: { players: [{ SteamId: mate, NumberOfVACBans: 1, NumberOfGameBans: 0 }] } });
  assert.deepEqual(data, { teammates: [{ steamid: mate, name: 'Mate', avatar: 'a', vacBans: 1, gameBans: 0, matches: 7,
    created: 1063407589000, hours: 86, level: 10, elo: 2300, premier: 9093, rating: -1.2, aim: 40 }] });
});
test('teammates are shown when Faceit, Leetify and the games of a mate fail', async () => {
  const mate = '76561197960265729';
  const { data } = await view('teammates', {
    [`steam64_id=${ID}`]: { recent_teammates: [{ steam64_id: mate, recent_matches_count: 7 }] },
    [`steam64_id=${mate}`]: 404, GetOwnedGames: 500, '/players?': 503,
    GetPlayerSummaries: { response: { players: [{ steamid: mate, personaname: 'Mate' }] } }, GetPlayerBans: { players: [] } });
  const { name, matches, created, hours, level, elo, premier } = data.teammates[0];
  assert.deepEqual([name, matches, created, hours, level, elo, premier], ['Mate', 7, null, null, null, null, null]);
});
test('lobby returns the players of the last matches and skips missing matches', async () => {
  const { data, urls } = await view('lobby', {
    '/v3/profile?': { recent_matches: Array.from({ length: 20 }, (_, i) => ({ id: `m${i}` })) },
    '/v2/matches/m0': 404, '/v2/matches/': { id: 'x', stats: [{ name: 'a' }] } });
  assert.equal(urls.filter((url) => url.includes('/v2/matches/')).length, 8);
  assert.deepEqual(data.lobby, Array(7).fill({ stats: [{ name: 'a' }] }));
});
test('headshots come from each match, 20 at a time', async () => {
  const answers = {
    '/v3/profile?': { recent_matches: [{ id: 'faceit', data_source: 'faceit' },
      ...Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, data_source: 'matchmaking' }))] },
    '/v2/matches/m21': 404,
    '/v2/matches/': { stats: [{ steam64_id: '1', total_kills: 9, total_hs_kills: 9 }, { steam64_id: ID, total_kills: 26, total_hs_kills: 12 }] } };
  const first = Object.keys((await view('headshots', answers)).data.headshots);
  assert.deepEqual([first.length, first[0], first[19]], [20, 'm0', 'm19']);
  const { headshots } = (await view('headshots&from=20', answers)).data;
  assert.deepEqual(Object.keys(headshots), ['m20', ...Array.from({ length: 8 }, (_, i) => `m${i + 22}`)]);
  assert.deepEqual(headshots.m20, { kills: 26, headshots: 12 });
});
test('teammates and lobby of a player unknown to Leetify are null', async () => {
  for (const name of ['teammates', 'lobby']) assert.deepEqual((await view(name, { '/v3/profile?': 404 })).data, { [name]: null });
});

const WRITTEN = Math.floor(Date.now() / 1000) - 86400;
const comment = (author, text) => `<div data-panel="{}" class="commentthread_comment responsive_body_text   " id="comment_1" style="">
  <a href="https://steamcommunity.com/profiles/1" data-miniprofile="${author}"><img src="a.jpg"></a>
  <a class="commentthread_author_link" data-miniprofile="${author}"><bdi>cheater</bdi></a>
  <div class="commentthread_comment_timestamp" data-timestamp="${WRITTEN}">Dec 14</div>
  <div class="commentthread_comment_text" id="comment_content_1">
    ${text}   </div></div>`;
const comments = async (...list) => (await call(ID, { ...replies(), '/comment/Profile/': {
  success: true, total_count: 150, comments_html: list.map(([author, text]) => comment(author, text)).join('') } })).data.comments;

test('counts the people who write about cheats, not their comments', async () => {
  const owner = String(BigInt(ID) - 76561197960265728n);
  assert.deepEqual(await comments([5, '-rep cheater &amp; <b>wh</b><br>'], [5, 'CHEATER'], [6, 'hi'], [owner, 'i am a cheater']), {
    total: 150, checked: 4, authors: 1,
    quotes: [{ text: '-rep cheater & wh', time: WRITTEN * 1000 }, { text: 'CHEATER', time: WRITTEN * 1000 }] });
});
test('finds comments about cheats in real wording', async () => {
  const yes = ['-rep cheats', 'cheather', '-rep cheeetiiiii', '-rep wh aimlock', 'nice wh', 'walling on cs2', '-REP walhack', '-rep wallhacker',
    'orospu hileci', 'читр лох', 'Петух с читами', 'хуеплет с читом', 'с читаком в тиме', 'ты же с софтом бегаешь', 'использующий вх', 'валлхак'];
  const no = ['+rep not a cheater', 'he is not cheating', 'не читер', 'играет без читов', '+Rep Crazy aim!', '-rep aim noob', 'читать умеешь?',
    'почитай правила', 'what a player', 'сдохни от передоза', 'while true', 'считаю нормальный'];
  for (const text of yes) assert.equal((await comments([5, text])).authors, 1, text);
  for (const text of no) assert.equal((await comments([5, text])).authors, 0, text);
});
test('failed comments keep the rest', async () => {
  const { data } = await call(ID, { ...replies(), '/comment/Profile/': 429 });
  assert.equal(data.steam.name, 'Rabscuttle');
  assert.deepEqual(data.errors, ['Steam comments: too many requests']);
});
const banList = async (ids, table = {}) => {
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return typeof table === 'number' ? new Response('steam-secret', { status: table }) : Response.json(table);
  };
  const response = await worker.fetch(new Request(`https://w.dev/?bans=${ids}`, { headers: { Origin: ORIGIN } }), env);
  return { status: response.status, data: await response.json(), urls };
};
test('bans of several players', async () => {
  const { data, urls } = await banList(`${ID},76561198190537973`, { players: [{ SteamId: ID, NumberOfVACBans: 1, NumberOfGameBans: 2, DaysSinceLastBan: 3 }] });
  assert.deepEqual(data, { bans: { [ID]: { vacBans: 1, gameBans: 2, daysSinceLastBan: 3 } } });
  assert.equal(urls.length, 1);
});
test('bans rejects other text and too many players', async () => {
  for (const ids of ['', 'abc', `${ID},x`, Array(101).fill(ID).join(',')]) {
    const { status, urls } = await banList(ids);
    assert.deepEqual([status, urls.length], [400, 0]);
  }
  assert.deepEqual((await banList(ID, 429)).data, { error: 'Steam: too many requests' });
});

test('finds medals in the inventory', async () => {
  const names = ['2023 Service Medal', '2021 Service Medal', 'Paris 2023 Gold Coin', 'Loyalty Badge', 'Bravo Pin', 'Sticker | Lucky Coin', 'AK-47 | Slate (Field-Tested)'];
  const inventory = (body) => call(ID, { '/inventory/': body }, ORIGIN, 'medals');
  const { data } = await inventory({ descriptions: names.map((name) => ({ name, market_hash_name: name })) });
  assert.deepEqual(data, { medals: { total: 4, years: [2021, 2023] } });
  assert.deepEqual((await inventory(403)).data, { medals: null });
  assert.match((await inventory(429)).data.error, /^Steam inventory: too many requests/);
});

test('gives a match with all players', async () => {
  const id = 'a847a034-b3e7-4e41-9f3c-367202aa83c0';
  const ask = async (match, body) => {
    globalThis.fetch = async (url) => {
      assert.ok(String(url).endsWith(`/v2/matches/${id}`));
      return typeof body === 'number' ? new Response('', { status: body }) : Response.json(body);
    };
    return (await worker.fetch(new Request(`https://w.dev/?match=${encodeURIComponent(match)}`, { headers: { Origin: ORIGIN } }), env)).json();
  };
  assert.deepEqual(await ask(id, { stats: [] }), { match: { stats: [] } });
  assert.deepEqual(await ask(id, 404), { match: null });
  assert.deepEqual(await ask('../profile', {}), { error: 'This is not a match' });
});

// Cloudflare Worker: keeps the Steam and Faceit keys and returns one player's data.
// ?id= gives the summary, &view= with a name from VIEWS or LEETIFY_VIEWS gives the data of a tab.
// ?match= gives a Leetify match with all ten players, ?bans= the bans of many players.
// Secrets: STEAM_KEY, FACEIT_KEY, LEETIFY_KEY.

const ORIGINS = ['https://3dendroid.github.io', 'http://localhost:8000'];
const STEAM = 'https://api.steampowered.com';
const FACEIT = 'https://open.faceit.com/data/v4';
const LEETIFY = 'https://api-public.cs-prod.leetify.com';
const FACEIT_PAUSES = [300, 700, 1500, 2500]; // before each new try, Faceit often answers 429
const LOBBY_MATCHES = 8;
const HEADSHOT_MATCHES = 20; // Leetify allows 60 requests a minute, HEADSHOT_BATCH in the page is the same
const CS2 = 730;
const STEAMID = /^7656119\d{10}$/;

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function get(site, url, headers = {}, cf = {}) {
  // Messages never include the URL: it holds the Steam key.
  let response;
  try {
    response = await fetch(url, { headers, cf, signal: AbortSignal.timeout(10000) });
  } catch {
    throw new ApiError(`${site}: no connection`);
  }
  if (response.status === 401 || response.status === 403) throw new ApiError(`${site}: key rejected`, response.status);
  if (response.status === 429) throw new ApiError(`${site}: too many requests`, 429);
  if (!response.ok) throw new ApiError(`${site}: error ${response.status}`, response.status);
  return response;
}

async function getJson(site, url, headers) {
  const response = await get(site, url, headers);
  try {
    return await response.json();
  } catch {
    throw new ApiError(`${site}: unexpected response`);
  }
}

const steam = (env, method, params) =>
  getJson('Steam', `${STEAM}/${method}/?${new URLSearchParams({ key: env.STEAM_KEY, ...params })}`);

async function faceit(env, path) {
  const load = () => getJson('Faceit', `${FACEIT}${path}`, { Authorization: `Bearer ${env.FACEIT_KEY}` });
  for (const pause of FACEIT_PAUSES) {
    try {
      return await load();
    } catch (error) {
      if (error.status !== 429) throw error;
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  }
  return load();
}

/** Text, not an object: the match list is large and a free worker has little processor time to parse it. */
async function leetify(env, path) {
  if (!env.LEETIFY_KEY) throw new ApiError('Leetify: LEETIFY_KEY is not set in the worker');
  const headers = { Authorization: `Bearer ${env.LEETIFY_KEY}`, _leetify_key: env.LEETIFY_KEY };
  return (await get('Leetify', `${LEETIFY}${path}`, headers)).text();
}

const orIf = (statuses, promise, fallback) =>
  promise.catch((error) => {
    if (statuses.includes(error.status)) return fallback;
    throw error;
  });
const orIfMissing = (promise, fallback) => orIf([404], promise, fallback);

const number = (value) => (Number.isFinite(parseFloat(value)) ? parseFloat(value) : null);
const hours = (minutes) => (minutes ? Math.round(minutes / 60) : null); // Steam sends 0 when playtime is hidden

async function steamData(env, steamid) {
  const [summaries, bans, owned, level] = await Promise.all([
    steam(env, 'ISteamUser/GetPlayerSummaries/v2', { steamids: steamid }),
    steam(env, 'ISteamUser/GetPlayerBans/v1', { steamids: steamid }),
    steam(env, 'IPlayerService/GetOwnedGames/v1', { steamid, include_played_free_games: 1 }),
    steam(env, 'IPlayerService/GetSteamLevel/v1', { steamid }).catch(() => null), // not worth losing the rest
  ]);
  const player = summaries.response.players[0];
  if (!player) return null;
  const ban = bans.players[0];
  const cs2 = owned.response.games?.find((game) => game.appid === CS2);
  return {
    name: player.personaname,
    avatar: player.avatarfull,
    url: player.profileurl,
    private: player.communityvisibilitystate !== 3,
    created: player.timecreated ? player.timecreated * 1000 : null,
    level: level?.response?.player_level ?? null,
    hours: hours(cs2?.playtime_forever),
    hours2w: hours(cs2?.playtime_2weeks),
    vacBans: ban?.NumberOfVACBans ?? 0,
    gameBans: ban?.NumberOfGameBans ?? 0,
    daysSinceLastBan: ban?.DaysSinceLastBan ?? 0,
  };
}

const ACCOUNT_BASE = 76561197960265728n;
// Tested on lower case text with every repeated letter reduced to one: "Wallhack" is "walhack", "cheeeter" is "cheter".
const WORD_START = '(?<![\\p{L}\\d])';
const WORD_END = '(?![\\p{L}\\d])';
const CHEAT_WORDS = [
  `${WORD_START}chea?t`, 'hack', `${WORD_START}(wh|wals|waling)${WORD_END}`, '(aim|triger|spin) ?(bot|lock|lok)',
  `${WORD_START}hile(ci|li|yi|ler)?${WORD_END}`, // Turkish
  `${WORD_START}чит(?!а(?![кмх]))`, `${WORD_START}(софт(а|ом|е|ер|ера)?|вх)${WORD_END}`, 'хак(?!ас)', '(аим|спин|тригер) ?(бот|лок)',
].join('|');
const CHEATING = new RegExp(CHEAT_WORDS, 'u');
const NOT_CHEATING = new RegExp(`${WORD_START}(not|no|isnt|isn't|never|without|не|без|нет) (a |the )?(${CHEAT_WORDS})`, 'gu');
const PRAISE = /^\W*\+ ?(rep|реп)/u;

function plainText(html) {
  const symbols = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
  return html.replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Math.min(code, 0x10ffff)))
    .replace(/&(amp|lt|gt|quot|nbsp);/g, (_, name) => symbols[name])
    .replace(/\s+/g, ' ').trim();
}

function accusesOfCheating(text) {
  const simple = text.toLowerCase().replace(/(\p{L})\1+/gu, '$1');
  return !PRAISE.test(simple) && CHEATING.test(simple.replace(NOT_CHEATING, ' '));
}

/** Comments about cheating among the last 100 of the profile page, null when the comments are closed. The Steam API has no comments. */
async function cheatingComments(steamid) {
  const page = await getJson('Steam comments', `https://steamcommunity.com/comment/Profile/render/${steamid}/-1/?start=0&count=100`);
  if (!page.success) return null;
  const owner = String(BigInt(steamid) - ACCOUNT_BASE);
  const comments = (page.comments_html ?? '').split('class="commentthread_comment responsive_body_text').slice(1).map((html) => ({
    author: html.match(/data-miniprofile="(\d+)"/)?.[1],
    time: Number(html.match(/data-timestamp="(\d+)"/)?.[1]) * 1000 || null,
    text: plainText(html.match(/id="comment_content_\d+">([\s\S]*?)<\/div>/)?.[1] ?? ''),
  }));
  const found = comments.filter(({ author, text }) => author !== owner && accusesOfCheating(text));
  return {
    total: page.total_count ?? comments.length,
    checked: comments.length,
    authors: new Set(found.map((comment) => comment.author)).size, // one person may write many times
    quotes: found.slice(0, 5).map(({ text, time }) => ({ text: text.slice(0, 200), time })),
  };
}

const faceitPlayer = (env, steamid) => orIfMissing(faceit(env, `/players?game=cs2&game_player_id=${steamid}`), null);

async function faceitData(env, steamid, errors) {
  const player = await faceitPlayer(env, steamid);
  if (!player) return null;
  // Without stats or bans the level is still worth showing.
  const orNote = (promise) => promise.catch((error) => {
    if (!errors.includes(error.message)) errors.push(error.message);
    return null;
  });
  const [stats, bans] = await Promise.all([
    orNote(orIfMissing(faceit(env, `/players/${player.player_id}/stats/cs2`), {})),
    orNote(orIfMissing(faceit(env, `/players/${player.player_id}/bans`), {})),
  ]);
  const lifetime = stats?.lifetime ?? {};
  return {
    nickname: player.nickname,
    url: player.faceit_url.replace('{lang}', 'en'),
    created: Date.parse(player.activated_at) || null,
    level: player.games?.cs2?.skill_level ?? null,
    elo: player.games?.cs2?.faceit_elo ?? null,
    matches: number(lifetime.Matches) ?? (stats ? 0 : null),
    kd: number(lifetime['Average K/D Ratio']),
    hs: number(lifetime['Average Headshots %']),
    winrate: number(lifetime['Win Rate %']),
    wins: number(lifetime.Wins),
    adr: number(lifetime.ADR),
    clutches: ['1v1', '1v2'].map((kind) => ({ wins: number(lifetime[`Total ${kind} Wins`]), count: number(lifetime[`Total ${kind} Count`]) })),
    entry: { wins: number(lifetime['Total Entry Wins']), count: number(lifetime['Total Entry Count']),
      rounds: number(lifetime['Total Rounds with extended stats']) },
    bans: bans && (bans.items ?? []).map((ban) => ({ reason: ban.reason ?? '', start: Date.parse(ban.starts_at) || null })),
    maps: (stats?.segments ?? []).filter((segment) => segment.type === 'Map' && segment.mode === '5v5').map((segment) => ({
      name: segment.label,
      matches: number(segment.stats.Matches) ?? 0,
      winrate: number(segment.stats['Win Rate %']),
      kd: number(segment.stats['Average K/D Ratio']),
    })),
  };
}

async function matches(env, steamid) {
  const player = await faceitPlayer(env, steamid);
  if (!player) return null;
  const { items = [] } = await orIfMissing(faceit(env, `/players/${player.player_id}/games/cs2/stats?limit=30`), {});
  return items.map(({ stats }) => ({
    id: stats['Match Id'],
    map: stats.Map,
    win: stats.Result === '1',
    score: stats.Score,
    kills: number(stats.Kills),
    deaths: number(stats.Deaths),
    assists: number(stats.Assists),
    kd: number(stats['K/D Ratio']),
    hs: number(stats['Headshots %']),
    adr: number(stats.ADR),
    date: number(stats['Match Finished At']),
  }));
}

/** Null when the friend list is hidden. Steam describes up to 100 players at once. */
async function friends(env, steamid) {
  const list = await orIf([401, 403], steam(env, 'ISteamUser/GetFriendList/v1', { steamid, relationship: 'friend' }), null);
  if (!list) return null;
  const ids = (list.friendslist?.friends ?? []).map((friend) => friend.steamid);
  const groups = [];
  for (let i = 0; i < ids.length; i += 100) groups.push(ids.slice(i, i + 100).join(','));
  const [summaries, bans] = await Promise.all([
    Promise.all(groups.map((steamids) => steam(env, 'ISteamUser/GetPlayerSummaries/v2', { steamids }))),
    Promise.all(groups.map((steamids) => steam(env, 'ISteamUser/GetPlayerBans/v1', { steamids }))),
  ]);
  const banOf = new Map(bans.flatMap((reply) => reply.players).map((ban) => [ban.SteamId, ban]));
  const isBanned = (friend) => friend.vacBans + friend.gameBans > 0;
  return summaries.flatMap((reply) => reply.response.players)
    .map((friend) => ({
      name: friend.personaname,
      avatar: friend.avatarmedium,
      url: friend.profileurl,
      vacBans: banOf.get(friend.steamid)?.NumberOfVACBans ?? 0,
      gameBans: banOf.get(friend.steamid)?.NumberOfGameBans ?? 0,
      daysSinceLastBan: banOf.get(friend.steamid)?.DaysSinceLastBan ?? 0,
    }))
    .sort((a, b) => isBanned(b) - isBanned(a) || a.name.localeCompare(b.name));
}

/** Lifetime counters by weapon and map, null when the player hides them. */
async function stats(env, steamid) {
  const reply = await orIf([400, 403], steam(env, 'ISteamUserStats/GetUserStatsForGame/v2', { appid: CS2, steamid }), null);
  if (!reply?.playerstats?.stats) return null;
  const weapons = {};
  const maps = {};
  for (const { name, value } of reply.playerstats.stats) {
    const map = name.match(/^total_(wins|rounds)_map_(.+)$/);
    const weapon = name.match(/^total_(kills|shots|hits)_(.+)$/);
    if (map) (maps[map[2]] ??= { rounds: 0, wins: 0 })[map[1]] = value;
    else if (weapon) (weapons[weapon[2]] ??= { kills: 0, shots: 0, hits: 0 })[weapon[1]] = value;
  }
  const all = Object.fromEntries(reply.playerstats.stats.map(({ name, value }) => [name, value]));
  const totals = { kills: all.total_kills, deaths: all.total_deaths, headshots: all.total_kills_headshot,
    matches: all.total_matches_played, won: all.total_matches_won };
  return { weapons, maps, totals };
}

const leetifyProfile = async (env, steamid) =>
  JSON.parse(await orIfMissing(leetify(env, `/v3/profile?steam64_id=${steamid}`), 'null'));

/** People the player often plays with, null when Leetify does not know the player. */
async function teammates(env, steamid) {
  const profile = await leetifyProfile(env, steamid);
  if (!profile) return null;
  const mates = profile.recent_teammates ?? [];
  if (!mates.length) return [];
  const steamids = mates.map((mate) => mate.steam64_id).join(',');
  // Many teammates are not on Leetify, so Steam and Faceit are asked too. One failure must not hide the others.
  const each = (ask) => Promise.all(mates.map((mate) => ask(mate.steam64_id).catch(() => null)));
  const [summaries, bans, profiles, owned, onFaceit] = await Promise.all([
    steam(env, 'ISteamUser/GetPlayerSummaries/v2', { steamids }),
    steam(env, 'ISteamUser/GetPlayerBans/v1', { steamids }),
    each((id) => leetifyProfile(env, id)),
    each((id) => steam(env, 'IPlayerService/GetOwnedGames/v1', { steamid: id, include_played_free_games: 1 })),
    each((id) => faceitPlayer(env, id)),
  ]);
  return mates.map(({ steam64_id: id, recent_matches_count: matches }, i) => {
    const player = summaries.response.players.find((entry) => entry.steamid === id);
    const ban = bans.players.find((entry) => entry.SteamId === id);
    return {
      steamid: id,
      name: player?.personaname ?? id,
      avatar: player?.avatarmedium,
      vacBans: ban?.NumberOfVACBans ?? 0,
      gameBans: ban?.NumberOfGameBans ?? 0,
      matches,
      created: player?.timecreated ? player.timecreated * 1000 : null,
      hours: hours(owned[i]?.response.games?.find((game) => game.appid === CS2)?.playtime_forever),
      level: onFaceit[i]?.games?.cs2?.skill_level ?? null,
      elo: onFaceit[i]?.games?.cs2?.faceit_elo ?? null,
      premier: profiles[i]?.ranks?.premier ?? null,
      rating: profiles[i]?.ranks?.leetify ?? null,
      aim: profiles[i]?.rating?.aim ?? null,
    };
  }).sort((a, b) => b.matches - a.matches);
}

/** The last matches with all ten players, null when Leetify does not know the player. */
async function lobby(env, steamid) {
  const profile = await leetifyProfile(env, steamid);
  if (!profile) return null;
  const ids = (profile.recent_matches ?? []).slice(0, LOBBY_MATCHES).map((match) => match.id);
  const found = await Promise.all(ids.map((id) => orIfMissing(leetify(env, `/v2/matches/${encodeURIComponent(id)}`), null)));
  return found.filter(Boolean).map((text) => ({ stats: JSON.parse(text).stats }));
}

/** Kills and headshot kills by match. The profile lists the matches without them, so each match is asked for. */
async function headshots(env, steamid, from) {
  const profile = await leetifyProfile(env, steamid);
  const own = (profile?.recent_matches ?? []).filter((match) => match.data_source !== 'faceit');
  const found = await Promise.all(own.slice(from, from + HEADSHOT_MATCHES).map(async ({ id }) => {
    const text = await orIfMissing(leetify(env, `/v2/matches/${encodeURIComponent(id)}`), null);
    const player = text && JSON.parse(text).stats.find((one) => one.steam64_id === steamid);
    return player ? [[id, { kills: player.total_kills, headshots: player.total_hs_kills }]] : [];
  }));
  return Object.fromEntries(found.flat());
}

/**
 * Medals, coins and badges in the CS2 inventory, null when it is hidden. A service medal cannot be sold, so it stays with its account.
 * The text is searched, not parsed: an inventory is large and a free worker has little processor time.
 */
async function medals(env, steamid) {
  const url = `https://steamcommunity.com/inventory/${steamid}/${CS2}/2?l=english&count=2000`;
  // Steam soon refuses to answer more inventories, and medals change once a year: Cloudflare keeps the answers.
  const cache = { cacheEverything: true, cacheTtlByStatus: { '200-299': 7 * 86400, '400-599': 0 } };
  const text = await orIf([401, 403], get('Steam inventory', url, {}, cache).then((response) => response.text()), null);
  if (text === null) return null;
  const names = new Set([...text.matchAll(/"market_hash_name":"([^"|]+ (?:Medal|Coin|Badge|Trophy))"/g)].map(([, name]) => name));
  return { total: names.size, years: [...names].flatMap((name) => name.match(/^(\d{4}) Service Medal$/)?.[1] ?? []).map(Number).sort() };
}

/** Bans of up to 100 players by SteamID. */
async function bans(env, steamids) {
  const { players } = await steam(env, 'ISteamUser/GetPlayerBans/v1', { steamids: steamids.join(',') });
  return Object.fromEntries(players.map((ban) => [ban.SteamId,
    { vacBans: ban.NumberOfVACBans, gameBans: ban.NumberOfGameBans, daysSinceLastBan: ban.DaysSinceLastBan }]));
}

const VIEWS = { matches, friends, stats, teammates, lobby, headshots, medals };
const LEETIFY_VIEWS = { leetify: '/v3/profile', cs2matches: '/v3/profile/matches' };

async function lookUp(env, id) {
  let steamid = id;
  if (!STEAMID.test(id)) {
    const { response } = await steam(env, 'ISteamUser/ResolveVanityURL/v1', { vanityurl: id });
    if (response.success !== 1) return null;
    steamid = response.steamid;
  }
  const errors = [];
  const [fromSteam, fromFaceit, fromComments] = await Promise.allSettled([
    steamData(env, steamid), faceitData(env, steamid, errors), cheatingComments(steamid)]);
  if (fromSteam.status === 'fulfilled' && fromSteam.value === null) return null;
  return {
    steamid,
    steam: fromSteam.value ?? null,
    faceit: fromFaceit.value ?? null,
    comments: fromComments.value ?? null,
    errors: [...errors, ...[[fromSteam, 'Steam'], [fromFaceit, 'Faceit'], [fromComments, 'Steam comments']]
      .filter(([result]) => result.status === 'rejected')
      .map(([result, site]) => (result.reason instanceof ApiError ? result.reason.message : `${site}: unexpected response`))],
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (!ORIGINS.includes(origin)) return Response.json({ error: 'Only the check page can use this' }, { status: 403 });
    const headers = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
    const reply = (body, status = 200) => Response.json(body, { status, headers });

    const params = new URL(request.url).searchParams;
    const id = params.get('id') ?? '';
    const view = params.get('view');
    const steamids = params.get('bans')?.split(',');
    if (steamids) {
      if (steamids.length > 100 || !steamids.every((one) => STEAMID.test(one))) return reply({ error: 'These are not SteamIDs' }, 400);
      try {
        return reply({ bans: await bans(env, steamids) });
      } catch (error) {
        return reply({ error: error instanceof ApiError ? error.message : 'Internal error' }, 502);
      }
    }
    const match = params.get('match');
    if (match) {
      if (!/^[\da-f-]{36}$/i.test(match)) return reply({ error: 'This is not a match' }, 400);
      try {
        const text = await orIfMissing(leetify(env, `/v2/matches/${match}`), 'null');
        return new Response(`{"match":${text}}`, { headers: { ...headers, 'Content-Type': 'application/json' } });
      } catch (error) {
        return reply({ error: error instanceof ApiError ? error.message : 'Internal error' }, 502);
      }
    }
    if (!/^[\w-]{2,32}$/.test(id)) return reply({ error: 'This is not a SteamID' }, 400);
    const known = Object.hasOwn(VIEWS, view) || Object.hasOwn(LEETIFY_VIEWS, view);
    if (view && (!known || !STEAMID.test(id))) return reply({ error: 'Unknown request' }, 400);
    try {
      if (Object.hasOwn(LEETIFY_VIEWS, view)) {
        const text = await orIfMissing(leetify(env, `${LEETIFY_VIEWS[view]}?steam64_id=${id}`), 'null');
        return new Response(`{"${view}":${text}}`, { headers: { ...headers, 'Content-Type': 'application/json' } });
      }
      if (view) return reply({ [view]: await VIEWS[view](env, id, Number(params.get('from')) || 0) });
      const player = await lookUp(env, id);
      return player ? reply(player) : reply({ error: 'Player not found on Steam' }, 404);
    } catch (error) {
      return reply({ error: error instanceof ApiError ? error.message : 'Internal error' }, 502);
    }
  },
};

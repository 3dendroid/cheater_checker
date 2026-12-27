// Cloudflare Worker: keeps the Steam and Faceit keys and returns one player's data.
// ?id= gives the summary, &view=matches, friends or stats gives the data of a tab.
// Secrets: STEAM_KEY, FACEIT_KEY.

const ORIGINS = ['https://3dendroid.github.io', 'http://localhost:8000'];
const STEAM = 'https://api.steampowered.com';
const FACEIT = 'https://open.faceit.com/data/v4';
const CS2 = 730;
const STEAMID = /^7656119\d{10}$/;

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function getJson(site, url, headers = {}) {
  // Messages never include the URL: it holds the Steam key.
  let response;
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  } catch {
    throw new ApiError(`${site}: no connection`);
  }
  if (response.status === 401 || response.status === 403) throw new ApiError(`${site}: key rejected`, response.status);
  if (response.status === 429) throw new ApiError(`${site}: too many requests`, 429);
  if (!response.ok) throw new ApiError(`${site}: error ${response.status}`, response.status);
  try {
    return await response.json();
  } catch {
    throw new ApiError(`${site}: unexpected response`);
  }
}

const steam = (env, method, params) =>
  getJson('Steam', `${STEAM}/${method}/?${new URLSearchParams({ key: env.STEAM_KEY, ...params })}`);

const faceit = (env, path) => getJson('Faceit', `${FACEIT}${path}`, { Authorization: `Bearer ${env.FACEIT_KEY}` });

const orIf = (statuses, promise, fallback) =>
  promise.catch((error) => {
    if (statuses.includes(error.status)) return fallback;
    throw error;
  });
const orIfMissing = (promise, fallback) => orIf([404], promise, fallback);

const number = (value) => (Number.isFinite(parseFloat(value)) ? parseFloat(value) : null);
const hours = (minutes) => (minutes ? Math.round(minutes / 60) : null); // Steam sends 0 when playtime is hidden

async function steamData(env, steamid) {
  const [summaries, bans, owned] = await Promise.all([
    steam(env, 'ISteamUser/GetPlayerSummaries/v2', { steamids: steamid }),
    steam(env, 'ISteamUser/GetPlayerBans/v1', { steamids: steamid }),
    steam(env, 'IPlayerService/GetOwnedGames/v1', { steamid, include_played_free_games: 1 }),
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
    hours: hours(cs2?.playtime_forever),
    hours2w: hours(cs2?.playtime_2weeks),
    vacBans: ban?.NumberOfVACBans ?? 0,
    gameBans: ban?.NumberOfGameBans ?? 0,
    daysSinceLastBan: ban?.DaysSinceLastBan ?? 0,
  };
}

const faceitPlayer = (env, steamid) => orIfMissing(faceit(env, `/players?game=cs2&game_player_id=${steamid}`), null);

async function faceitData(env, steamid) {
  const player = await faceitPlayer(env, steamid);
  if (!player) return null;
  const [stats, bans] = await Promise.all([
    orIfMissing(faceit(env, `/players/${player.player_id}/stats/cs2`), {}),
    orIfMissing(faceit(env, `/players/${player.player_id}/bans`), {}),
  ]);
  const lifetime = stats.lifetime ?? {};
  return {
    nickname: player.nickname,
    url: player.faceit_url.replace('{lang}', 'en'),
    created: Date.parse(player.activated_at) || null,
    level: player.games?.cs2?.skill_level ?? null,
    elo: player.games?.cs2?.faceit_elo ?? null,
    matches: number(lifetime.Matches) ?? 0,
    kd: number(lifetime['Average K/D Ratio']),
    hs: number(lifetime['Average Headshots %']),
    winrate: number(lifetime['Win Rate %']),
    bans: (bans.items ?? []).map((ban) => ({ reason: ban.reason ?? '', start: Date.parse(ban.starts_at) || null })),
    maps: (stats.segments ?? []).filter((segment) => segment.type === 'Map' && segment.mode === '5v5').map((segment) => ({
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
  return { weapons, maps };
}

const VIEWS = { matches, friends, stats };

async function lookUp(env, id) {
  let steamid = id;
  if (!STEAMID.test(id)) {
    const { response } = await steam(env, 'ISteamUser/ResolveVanityURL/v1', { vanityurl: id });
    if (response.success !== 1) return null;
    steamid = response.steamid;
  }
  const [fromSteam, fromFaceit] = await Promise.allSettled([steamData(env, steamid), faceitData(env, steamid)]);
  if (fromSteam.status === 'fulfilled' && fromSteam.value === null) return null;
  return {
    steamid,
    steam: fromSteam.value ?? null,
    faceit: fromFaceit.value ?? null,
    errors: [[fromSteam, 'Steam'], [fromFaceit, 'Faceit']]
      .filter(([result]) => result.status === 'rejected')
      .map(([result, site]) => (result.reason instanceof ApiError ? result.reason.message : `${site}: unexpected response`)),
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (!ORIGINS.includes(origin)) return Response.json({ error: 'Only the check page can use this' }, { status: 403 });
    const reply = (body, status = 200) =>
      Response.json(body, { status, headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } });

    const params = new URL(request.url).searchParams;
    const id = params.get('id') ?? '';
    const view = params.get('view');
    if (!/^[\w-]{2,32}$/.test(id)) return reply({ error: 'This is not a SteamID' }, 400);
    if (view && (!Object.hasOwn(VIEWS, view) || !STEAMID.test(id))) return reply({ error: 'Unknown request' }, 400);
    try {
      if (view) return reply({ [view]: await VIEWS[view](env, id) });
      const player = await lookUp(env, id);
      return player ? reply(player) : reply({ error: 'Player not found on Steam' }, 404);
    } catch (error) {
      return reply({ error: error instanceof ApiError ? error.message : 'Internal error' }, 502);
    }
  },
};

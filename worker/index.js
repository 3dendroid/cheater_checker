// Cloudflare Worker: keeps the Steam and Faceit keys and returns one player's data.
// Secrets: STEAM_KEY, FACEIT_KEY.

const ORIGINS = ['https://3dendroid.github.io', 'http://localhost:8000'];
const STEAM = 'https://api.steampowered.com';
const FACEIT = 'https://open.faceit.com/data/v4';
const CS2 = 730;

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
    throw new ApiError(`${site}: нет связи`);
  }
  if (response.status === 401 || response.status === 403) throw new ApiError(`${site}: ключ не подошёл`, response.status);
  if (response.status === 429) throw new ApiError(`${site}: слишком много запросов`, 429);
  if (!response.ok) throw new ApiError(`${site}: ошибка ${response.status}`, response.status);
  try {
    return await response.json();
  } catch {
    throw new ApiError(`${site}: непонятный ответ`);
  }
}

const steam = (env, method, params) =>
  getJson('Steam', `${STEAM}/${method}/?${new URLSearchParams({ key: env.STEAM_KEY, ...params })}`);

const faceit = (env, path) => getJson('Faceit', `${FACEIT}${path}`, { Authorization: `Bearer ${env.FACEIT_KEY}` });

const orIfMissing = (promise, fallback) =>
  promise.catch((error) => {
    if (error.status === 404) return fallback;
    throw error;
  });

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

async function faceitData(env, steamid) {
  const player = await orIfMissing(faceit(env, `/players?game=cs2&game_player_id=${steamid}`), null);
  if (!player) return null;
  const [stats, bans] = await Promise.all([
    orIfMissing(faceit(env, `/players/${player.player_id}/stats/cs2`), {}),
    orIfMissing(faceit(env, `/players/${player.player_id}/bans`), {}),
  ]);
  const lifetime = stats.lifetime ?? {};
  return {
    nickname: player.nickname,
    url: player.faceit_url.replace('{lang}', 'ru'),
    created: Date.parse(player.activated_at) || null,
    level: player.games?.cs2?.skill_level ?? null,
    elo: player.games?.cs2?.faceit_elo ?? null,
    matches: number(lifetime.Matches) ?? 0,
    kd: number(lifetime['Average K/D Ratio']),
    hs: number(lifetime['Average Headshots %']),
    winrate: number(lifetime['Win Rate %']),
    bans: (bans.items ?? []).map((ban) => ({ reason: ban.reason ?? '', start: Date.parse(ban.starts_at) || null })),
  };
}

async function lookUp(env, id) {
  let steamid = id;
  if (!/^7656119\d{10}$/.test(id)) {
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
      .map(([result, site]) => (result.reason instanceof ApiError ? result.reason.message : `${site}: непонятный ответ`)),
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (!ORIGINS.includes(origin)) return Response.json({ error: 'Доступ только со страницы проверки' }, { status: 403 });
    const reply = (body, status = 200) =>
      Response.json(body, { status, headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } });

    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!/^[\w-]{2,32}$/.test(id)) return reply({ error: 'Это не похоже на SteamID' }, 400);
    try {
      const player = await lookUp(env, id);
      return player ? reply(player) : reply({ error: 'Игрок не найден в Steam' }, 404);
    } catch (error) {
      return reply({ error: error instanceof ApiError ? error.message : 'Внутренняя ошибка' }, 502);
    }
  },
};

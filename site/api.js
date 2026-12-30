import { WORKER_URL } from './config.js';
import { OLD_SERVER } from './ui.js';

async function ask(query) {
  let data;
  try {
    data = await (await fetch(`${WORKER_URL}?${query}`)).json();
  } catch {
    throw new Error('The check server is not responding.');
  }
  if (data.error) throw new Error(data.error === 'Unknown request' ? OLD_SERVER : data.error);
  return data;
}

/** Steam, Faceit and comments of a player by SteamID64 or custom URL name. */
export const loadPlayer = (id) => ask(`id=${encodeURIComponent(id)}`);

export async function load(steamid, view, from = 0) {
  return (await ask(`id=${steamid}&view=${view}${from ? `&from=${from}` : ''}`))[view];
}

/** A Leetify match with the stats of all players, null when Leetify does not know it. */
export const loadMatch = async (id) => (await ask(`match=${encodeURIComponent(id)}`)).match;

/** Bans by SteamID, for up to 100 players. */
export const loadBans = async (steamids) => (steamids.length ? (await ask(`bans=${steamids.join(',')}`)).bans : {});

/** Loads each view of the player once. A failed one is forgotten, so that the next call tries again. */
export function loader(steamid) {
  const loaded = {};
  const get = (view) => (loaded[view] ??= (view === 'mates' ? mates() : load(steamid, view)).catch((error) => {
    delete loaded[view];
    throw error;
  }));
  const mates = async () => Object.values(await loadBans(((await get('leetify'))?.recent_teammates ?? []).map((mate) => mate.steam64_id)));
  return get;
}

/** What the score uses besides the player itself. */
export const EVIDENCE = ['leetify', 'friends', 'mates', 'medals'];

/** Fills `answers` with what is still missing or failed: null when there is none, an Error when it failed. */
export function gather(get, answers, needs, changed) {
  return Promise.all(needs.filter((need) => answers[need] === undefined || answers[need] instanceof Error).map(async (need) => {
    answers[need] = await get(need).catch((error) => error);
    changed();
  }));
}

/** The answers without the failed ones. */
export const known = (answers) => Object.fromEntries(Object.entries(answers).filter(([, answer]) => !(answer instanceof Error)));

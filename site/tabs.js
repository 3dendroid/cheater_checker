import { compareView } from './compare.js';
import { WORKER_URL } from './config.js';
import { dashboard, ranksCard } from './dashboard.js';
import { competitiveRanks, credit, signed } from './leetify.js';
import { date, el, mapImage, mapName, note, OLD_SERVER, panel, picture, plural } from './ui.js';
import { WEAPONS, WEAPON_IMAGES } from './weapon-images.js';

const count = (value) => (value === null || value === undefined ? '–' : value.toLocaleString('en', { maximumFractionDigits: 2 }));
const percent = (part, whole) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : '–');

/** Faceit gives the winner's rounds first, the player's side goes first here. */
function faceitScore({ score, win }) {
  const rounds = (score?.match(/\d+/g) ?? []).map(Number).sort((a, b) => (win ? b - a : a - b));
  return rounds.length === 2 ? rounds.join(' – ') : '–';
}

/** `rows` are matches as { result, score, map, url, cells, date }, `names` are the headings of the cells. */
function matchTable(source, title, names, rows) {
  const heading = (name) => el('th', { scope: 'col' }, name);
  const body = rows.map(({ result, score, map, url, banned, cells, time }) => el('tr', { className: result.toLowerCase() },
    el('td', {}, el('b', { className: 'result' }, result)),
    el('td', {}, score),
    el('td', {}, url ? el('a', { href: url, target: '_blank', rel: 'noopener' }, mapName(map ?? '–')) : mapName(map ?? '–'),
      ...(banned ? [el('b', { className: 'banned', title: 'A player from this match was banned later' }, 'Ban')] : [])),
    ...cells.map((cell) => el('td', {}, cell)),
    el('td', {}, time ? date(time) : '–')));
  return el('section', { className: 'panel' }, el('p', { className: 'eyebrow' }, source), el('h3', {}, title),
    el('div', { className: 'scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, ...['Result', 'Score', 'Map', ...names, 'Date'].map(heading))), el('tbody', {}, ...body))));
}

function faceitMatchesView({ matches }) {
  if (matches === null) return [note('No Faceit account with CS2 found.')];
  if (!matches.length) return [note('No recent Faceit matches.')];
  return [matchTable('Faceit', 'Recent matches', ['K/D', 'K / D / A', 'HS accuracy', 'ADR'], matches.map((match) => ({
    result: match.win ? 'Win' : 'Loss',
    score: faceitScore(match),
    map: match.map,
    url: match.id && `https://www.faceit.com/en/cs2/room/${encodeURIComponent(match.id)}`,
    cells: [count(match.kd), [match.kills, match.deaths, match.assists].map(count).join(' / '),
      match.hs === null ? '–' : `${match.hs}%`, count(match.adr)],
    time: match.date,
  })))];
}

const MODES = { matchmaking: 'Premier', matchmaking_competitive: 'Competitive', matchmaking_wingman: 'Wingman', renown: 'Renown' };

const RANK_TYPES = { 7: 'Wingman', 11: 'Premier', 12: 'Competitive' };

const HEADSHOT_BATCH = 20; // the same as HEADSHOT_MATCHES in the worker
const headshots = new Map(); // by player and match, so that opening the tab again asks nothing twice

/** Share of kills that were headshots, for the first 20 matches and then for 20 more with each click. Fills `cells`. */
function loadHeadshots(steamid, matches, cells) {
  const key = (match) => `${steamid} ${match.id}`;
  const text = el('span');
  const more = el('button', { type: 'button' }, 'Load more');
  let next = 0;
  const draw = () => {
    while (next < matches.length && headshots.has(key(matches[next]))) {
      const { kills, headshots: heads } = headshots.get(key(matches[next])) ?? {};
      cells[next].textContent = percent(heads, kills);
      next += 1;
    }
    text.textContent = `HS accuracy is the share of kills with a headshot, loaded for ${next} of ${matches.length} matches.`;
    more.hidden = next >= matches.length;
  };
  const ask = async () => {
    more.disabled = true;
    const batch = matches.slice(next, next + HEADSHOT_BATCH);
    const waiting = cells.slice(next, next + HEADSHOT_BATCH);
    for (const cell of waiting) cell.textContent = '…';
    try {
      const found = await load(steamid, 'headshots', next);
      for (const match of batch) headshots.set(key(match), found[match.id] ?? null);
      draw();
    } catch (error) {
      for (const cell of waiting) cell.textContent = '–';
      text.textContent = `HS accuracy: ${error.message}`;
    }
    more.disabled = false;
  };
  more.addEventListener('click', ask);
  draw();
  if (!next) ask();
  return el('div', { className: 'panel note more' }, text, more);
}

/** The profile lists the same matches, with aim stats but without kills. */
function profileMatchesView(profile, steamid) {
  const matches = (profile.recent_matches ?? []).filter((match) => match.data_source !== 'faceit');
  const cells = matches.map(() => el('span', {}, '–'));
  const rows = matches.map((match, i) => ({
    result: { win: 'Win', loss: 'Loss' }[match.outcome] ?? 'Tie',
    score: match.score.join(' – '),
    map: match.map_name,
    url: `https://leetify.com/app/match-details/${encodeURIComponent(match.id)}`,
    cells: [RANK_TYPES[match.rank_type] ?? MODES[match.data_source] ?? match.data_source, signed(match.leetify_rating ?? 0),
      `${count(match.preaim)}°`, `${count(match.reaction_time_ms)} ms`, cells[i]],
    time: match.finished_at,
  }));
  if (!rows.length) return [note('Leetify has no recent CS2 matches of this player.'), credit(steamid)];
  return [matchTable('CS2', `Recent matches (${rows.length})`,
    ['Mode', 'Leetify Rating', 'Preaim', 'Time to damage', 'HS accuracy'], rows),
  loadHeadshots(steamid, matches, cells), credit(steamid)];
}

function cs2MatchesView({ cs2matches, leetify }, steamid) {
  if (cs2matches === null && leetify === null) return [note('This player is not on Leetify. Steam itself does not share CS2 matches.')];
  if (cs2matches === null) return profileMatchesView(leetify, steamid);
  const rows = cs2matches.filter((match) => match.data_source !== 'faceit').flatMap((match) => {
    const me = match.stats.find((player) => player.steam64_id === steamid);
    if (!me) return [];
    const { rounds_won: won, rounds_lost: lost } = me;
    return [{
      result: won > lost ? 'Win' : won < lost ? 'Loss' : 'Tie',
      score: `${won} – ${lost}`,
      map: match.map_name,
      url: `https://leetify.com/app/match-details/${encodeURIComponent(match.id)}`,
      banned: match.has_banned_player,
      cells: [MODES[match.data_source] ?? match.data_source, count(me.kd_ratio),
        [me.total_kills, me.total_deaths, me.total_assists].map(count).join(' / '),
        percent(me.total_hs_kills, me.total_kills), count(me.dpr), signed(me.leetify_rating ?? 0)],
      time: match.finished_at,
    }];
  });
  if (!rows.length) return [note('Leetify has no recent CS2 matches of this player.'), credit(steamid)];
  return [matchTable('CS2', `Recent matches (${rows.length})`, ['Mode', 'K/D', 'K / D / A', 'HS accuracy', 'ADR', 'Leetify Rating'], rows), credit(steamid)];
}

function friendsView({ friends }) {
  if (friends === null) return [note('The friend list is hidden.')];
  if (!friends.length) return [note('No friends on Steam.')];
  const banned = friends.filter((friend) => friend.vacBans || friend.gameBans).length;
  const cards = friends.map((friend) => {
    const bad = friend.vacBans || friend.gameBans;
    const card = el(friend.url?.startsWith('https://') ? 'a' : 'div', { className: `friend ${bad ? 'bad' : ''}` });
    if (card.tagName === 'A') Object.assign(card, { href: friend.url, target: '_blank', rel: 'noopener' });
    if (friend.avatar?.startsWith('https://')) card.append(el('img', { src: friend.avatar, alt: '', width: 64, height: 64, loading: 'lazy' }));
    card.append(el('span', {}, friend.name));
    if (bad) card.append(el('b', {}, friend.vacBans ? 'VAC ban' : 'Game ban'), el('small', {}, `${plural(friend.daysSinceLastBan, 'day')} ago`));
    return card;
  });
  return [el('section', { className: 'panel' }, el('p', { className: 'eyebrow' }, 'Steam'),
    el('h3', {}, `${plural(friends.length, 'friend')}, ${banned} banned`), el('div', { className: 'friends' }, ...cards))];
}

function teammatesView({ teammates }, steamid) {
  if (teammates === null) return [note('This player is not on Leetify, so the teammates are unknown.')];
  if (!teammates.length) return [note('Leetify knows no regular teammates of this player.'), credit(steamid)];
  const rows = teammates.map((mate) => {
    const link = el('a', { href: `https://steamcommunity.com/profiles/${mate.steamid}`, target: '_blank', rel: 'noopener', className: 'mate' });
    if (mate.avatar?.startsWith('https://')) link.append(el('img', { src: mate.avatar, alt: '', width: 32, height: 32, loading: 'lazy' }));
    link.append(mate.name);
    const ban = mate.vacBans ? 'VAC ban' : mate.gameBans ? 'Game ban' : '';
    return el('tr', {}, el('td', {}, link, ...(ban ? [el('b', { className: 'banned' }, ban)] : [])),
      ...[count(mate.matches), count(mate.premier), mate.rating === null ? '–' : `${mate.rating < 0 ? '−' : '+'}${Math.abs(mate.rating).toFixed(2)}`,
        count(mate.aim)].map((cell) => el('td', {}, cell)));
  });
  return [el('section', { className: 'panel' }, el('p', { className: 'eyebrow' }, 'Leetify'), el('h3', {}, 'Recent teammates'),
    el('div', { className: 'scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, ...['Player', 'Recent matches together', 'Premier', 'Leetify Rating', 'Aim'].map((name) => el('th', { scope: 'col' }, name)))),
      el('tbody', {}, ...rows)))), credit(steamid)];
}

function statCard(name, image, values, share) {
  const card = el('div', { className: 'tile stat' }, image, el('h4', {}, name),
    el('dl', {}, ...values.map(([label, value]) => el('div', {}, el('dd', {}, value), el('dt', {}, label)))));
  if (share !== undefined) {
    const bar = el('div', { className: 'bar' }, el('i'));
    bar.firstChild.style.width = `${share * 100}%`;
    card.append(bar);
  }
  return card;
}

const HIDDEN_STATS = 'The player hides CS2 stats on Steam.';

function weaponsView({ stats }) {
  if (stats === null) return [note(HIDDEN_STATS)];
  const groups = Object.entries(WEAPONS).map(([group, names]) => [group, Object.entries(names)
    .map(([id, name]) => ({ id, name, ...stats.weapons[id] }))
    .filter((weapon) => weapon.kills)
    .sort((a, b) => b.kills - a.kills)]).filter(([, weapons]) => weapons.length);
  if (!groups.length) return [note('No weapon stats on Steam.')];
  const most = Math.max(...groups.flatMap(([, weapons]) => weapons.map((weapon) => weapon.kills)));
  return [...groups.map(([group, weapons]) => panel('Steam', group, ...weapons.map(({ id, name, kills, shots, hits }) =>
    statCard(name, picture(WEAPON_IMAGES[id], 'weapon'), [['Kills', count(kills)], ['Accuracy', percent(hits, shots)]], kills / most)))),
  note('Lifetime totals from Steam, CS:GO included.')];
}

function faceitMapsView(faceit) {
  const played = (faceit?.maps ?? []).filter((map) => map.matches).sort((a, b) => b.matches - a.matches);
  if (!played.length) return [note('No Faceit map stats.')];
  return [panel('Faceit', 'CS2 maps', ...played.map((map) => statCard(mapName(map.name), mapImage(map.name), [
    ['Matches', count(map.matches)], ['Win rate', map.winrate === null ? '–' : `${map.winrate}%`], ['K/D', count(map.kd)]])))];
}

function cs2MapsView({ stats, ranks }, steamid) {
  const views = competitiveRanks(ranks);
  if (views.length) views.push(credit(steamid));
  const maps = Object.entries(stats?.maps ?? {}).filter(([, map]) => map.rounds).sort(([, a], [, b]) => b.rounds - a.rounds);
  if (maps.length) {
    views.push(panel('Steam', 'Rounds by map', ...maps.map(([id, map]) => statCard(mapName(id), mapImage(id), [
      ['Rounds', count(map.rounds)], ['Won', count(map.wins)], ['Win rate', percent(map.wins, map.rounds)]]))),
    note('Steam rounds are lifetime totals, CS:GO included.'));
  }
  if (stats === null) views.push(note(HIDDEN_STATS));
  return views.length ? views : [note('No map stats.')];
}

async function load(steamid, view, from = 0) {
  let data;
  try {
    data = await (await fetch(`${WORKER_URL}?id=${steamid}&view=${view}${from ? `&from=${from}` : ''}`)).json();
  } catch {
    throw new Error('The check server is not responding.');
  }
  if (data.error && data.error !== 'Unknown request') throw new Error(data.error);
  if (!(view in data)) throw new Error(OLD_SERVER);
  return data[view];
}

function tabBar(names, label, open) {
  return el('nav', { className: 'tabs', ariaLabel: label }, ...names.map((name) => {
    const button = el('button', { type: 'button' }, name);
    button.addEventListener('click', () => open(name));
    return button;
  }));
}

function mark(bar, name) {
  for (const button of bar.children) button.setAttribute('aria-current', button.textContent === name);
}

/** Tab bar with the summary open. Other tabs load when they are first opened. `ranks` is the place for the ranks in the side card. */
export function tabs(player, ranks) {
  const { steamid, faceit } = player;
  const views = {
    Matches: { CS2: [['cs2matches', 'leetify'], (data) => cs2MatchesView(data, steamid)], Faceit: [['matches'], faceitMatchesView] },
    Compare: [['lobby'], (data) => compareView(data, steamid)],
    Teammates: [['teammates'], (data) => teammatesView(data, steamid)],
    Friends: [['friends'], friendsView],
    Weapons: [['stats'], weaponsView],
    Maps: { CS2: [['stats', 'ranks'], (data) => cs2MapsView(data, steamid)], Faceit: [[], () => faceitMapsView(faceit)] },
  };
  const loaded = {};
  const content = el('div', { className: 'panels' });
  let current;
  let tab;
  let source = 'CS2'; // the tab inside Matches and Maps

  /** A failed request is forgotten, so that opening the tab again retries it. */
  const get = (view) => (loaded[view] ??= load(steamid, view).catch((error) => {
    delete loaded[view];
    throw error;
  }));

  // The other maps are worth showing when Leetify fails.
  const getRanks = () => get('leetify').catch(() => null);

  /** Shows what is known at once and adds each answer when it comes. */
  function openSummary() {
    const answers = {};
    current = 'Summary';
    mark(bar, current);
    const draw = () => {
      if (current === 'Summary') content.replaceChildren(...dashboard(player, answers));
    };
    for (const need of ['leetify', 'stats']) {
      get(need).catch((error) => error).then((answer) => {
        answers[need] = answer;
        if (need === 'leetify' && !(answer instanceof Error)) ranks.replaceChildren(...ranksCard(faceit, answer));
        draw();
      });
    }
    draw();
  }

  async function open(name) {
    if (name === 'Summary') {
      openSummary();
      return;
    }
    tab = name;
    const split = !Array.isArray(views[name]);
    const view = split ? views[name][source] : views[name];
    const [needs, draw] = view;
    current = view;
    mark(bar, name);
    const before = split ? [sources] : [];
    if (split) mark(sources, source);
    content.replaceChildren(...before, note('Loading…'));
    let nodes;
    try {
      const data = await Promise.all(needs.map(async (need) => [need, await (need === 'ranks' ? getRanks() : get(need))]));
      nodes = draw(Object.fromEntries(data));
    } catch (error) {
      nodes = [note(error.message)];
    }
    if (current === view) content.replaceChildren(...before, ...nodes);
  }

  const bar = tabBar(['Summary', ...Object.keys(views)], 'Player data', open);
  const sources = tabBar(['CS2', 'Faceit'], 'Data source', (name) => {
    source = name;
    open(tab);
  });
  sources.classList.add('inner');
  ranks.replaceChildren(...ranksCard(faceit, null));
  open('Summary');
  return el('div', { className: 'panels' }, bar, content);
}

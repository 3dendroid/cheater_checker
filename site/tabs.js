import { WORKER_URL } from './config.js';
import { date, el, panel, plural } from './ui.js';

// Names of the Steam counters. Steam counts some pairs of weapons together.
const WEAPONS = {
  Rifles: { ak47: 'AK-47', m4a1: 'M4A4 / M4A1-S', galilar: 'Galil AR', famas: 'FAMAS', aug: 'AUG', sg556: 'SG 553' },
  'Sniper rifles': { awp: 'AWP', ssg08: 'SSG 08', g3sg1: 'G3SG1', scar20: 'SCAR-20' },
  Pistols: { deagle: 'Desert Eagle / R8', hkp2000: 'USP-S / P2000', glock: 'Glock-18', p250: 'P250', elite: 'Dual Berettas',
    fiveseven: 'Five-SeveN', tec9: 'Tec-9' },
  SMGs: { mp9: 'MP9', mac10: 'MAC-10', p90: 'P90', mp7: 'MP7', ump45: 'UMP-45', bizon: 'PP-Bizon' },
  Shotguns: { xm1014: 'XM1014', mag7: 'MAG-7', nova: 'Nova', sawedoff: 'Sawed-Off' },
  'Machine guns': { m249: 'M249', negev: 'Negev' },
};

const count = (value) => (value === null ? '–' : value.toLocaleString('en'));
const percent = (part, whole) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : '–');
const note = (text) => el('p', { className: 'panel note' }, text);

/** de_dust2 -> Dust II, cs_office -> Office */
function mapName(id) {
  const name = id.replace(/^[a-z]+_/, '');
  if (name === 'dust2') return 'Dust II';
  return name.charAt(0).toUpperCase() + name.slice(1).replaceAll('_', ' ');
}

/** The API gives the winner's rounds first, the player's side goes first here. */
function matchScore({ score, win }) {
  const rounds = (score?.match(/\d+/g) ?? []).map(Number).sort((a, b) => (win ? b - a : a - b));
  return rounds.length === 2 ? rounds.join(' – ') : '–';
}

function matchesView(matches) {
  if (matches === null) return [note('No Faceit account with CS2 found.')];
  if (!matches.length) return [note('No recent Faceit matches.')];
  const head = el('tr', {}, ...['Result', 'Score', 'Map', 'K/D', 'K / D / A', 'HS', 'ADR', 'Date'].map((name) => el('th', { scope: 'col' }, name)));
  const body = matches.map((match) => {
    const map = match.map ? mapName(match.map) : '–';
    return el('tr', { className: match.win ? 'win' : 'loss' },
      el('td', {}, el('b', { className: 'result' }, match.win ? 'Win' : 'Loss')),
      el('td', {}, matchScore(match)),
      el('td', {}, match.id
        ? el('a', { href: `https://www.faceit.com/en/cs2/room/${encodeURIComponent(match.id)}`, target: '_blank', rel: 'noopener' }, map) : map),
      el('td', {}, count(match.kd)),
      el('td', {}, [match.kills, match.deaths, match.assists].map(count).join(' / ')),
      el('td', {}, match.hs === null ? '–' : `${match.hs}%`),
      el('td', {}, count(match.adr)),
      el('td', {}, match.date ? date(match.date) : '–'));
  });
  return [el('section', { className: 'panel' }, el('p', { className: 'eyebrow' }, 'Faceit'), el('h3', {}, 'Recent matches'),
    el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, head), el('tbody', {}, ...body))))];
}

function friendsView(friends) {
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

function statCard(name, values, share) {
  const card = el('div', { className: 'tile stat' }, el('h4', {}, name),
    el('dl', {}, ...values.map(([label, value]) => el('div', {}, el('dd', {}, value), el('dt', {}, label)))));
  if (share !== undefined) {
    const bar = el('div', { className: 'bar' }, el('i'));
    bar.firstChild.style.width = `${share * 100}%`;
    card.append(bar);
  }
  return card;
}

const HIDDEN_STATS = 'The player hides CS2 stats on Steam.';

function weaponsView(stats) {
  if (stats === null) return [note(HIDDEN_STATS)];
  const groups = Object.entries(WEAPONS).map(([group, names]) => [group, Object.entries(names)
    .map(([id, name]) => ({ name, ...stats.weapons[id] }))
    .filter((weapon) => weapon.kills)
    .sort((a, b) => b.kills - a.kills)]).filter(([, weapons]) => weapons.length);
  if (!groups.length) return [note('No weapon stats on Steam.')];
  const most = Math.max(...groups.flatMap(([, weapons]) => weapons.map((weapon) => weapon.kills)));
  return [...groups.map(([group, weapons]) => panel('Steam', group, ...weapons.map(({ name, kills, shots, hits }) =>
    statCard(name, [['Kills', count(kills)], ['Accuracy', percent(hits, shots)]], kills / most)))),
  note('Lifetime totals from Steam, CS:GO included.')];
}

function mapsView(stats, faceit) {
  const views = [];
  const played = (faceit?.maps ?? []).filter((map) => map.matches).sort((a, b) => b.matches - a.matches);
  if (played.length) {
    views.push(panel('Faceit', 'CS2 maps', ...played.map((map) => statCard(map.name, [
      ['Matches', count(map.matches)], ['Win rate', map.winrate === null ? '–' : `${map.winrate}%`], ['K/D', count(map.kd)]]))));
  }
  const maps = Object.entries(stats?.maps ?? {}).filter(([, map]) => map.rounds).sort(([, a], [, b]) => b.rounds - a.rounds);
  if (maps.length) {
    views.push(panel('Steam', 'Rounds by map', ...maps.map(([id, map]) => statCard(mapName(id), [
      ['Rounds', count(map.rounds)], ['Won', count(map.wins)], ['Win rate', percent(map.wins, map.rounds)]]))),
    note('Steam rounds are lifetime totals, CS:GO included.'));
  }
  if (stats === null) views.push(note(HIDDEN_STATS));
  return views.length ? views : [note('No map stats.')];
}

async function load(steamid, view) {
  let data;
  try {
    data = await (await fetch(`${WORKER_URL}?id=${steamid}&view=${view}`)).json();
  } catch {
    throw new Error('The check server is not responding.');
  }
  if (data.error) throw new Error(data.error);
  if (!(view in data)) throw new Error('The check server runs an old version. Paste worker/index.js into Cloudflare again.');
  return data[view];
}

/** Tab bar with the summary open. Other tabs load when they are first opened. */
export function tabs({ steamid, faceit }, summary) {
  const views = {
    Summary: null,
    Matches: ['matches', matchesView],
    Friends: ['friends', friendsView],
    Weapons: ['stats', weaponsView],
    Maps: ['stats', (stats) => mapsView(stats, faceit)],
  };
  const loaded = {};
  const content = el('div', { className: 'panels' }, ...summary);
  let current = 'Summary';

  async function open(name) {
    current = name;
    for (const button of bar.children) button.setAttribute('aria-current', button.textContent === name);
    if (!views[name]) {
      content.replaceChildren(...summary);
      return;
    }
    const [view, draw] = views[name];
    let nodes;
    try {
      if (!loaded[view]) content.replaceChildren(note('Loading…'));
      loaded[view] ??= load(steamid, view);
      nodes = draw(await loaded[view]);
    } catch (error) {
      delete loaded[view]; // opening the tab again retries
      nodes = [note(error.message)];
    }
    if (current === name) content.replaceChildren(...nodes);
  }

  const bar = el('nav', { className: 'tabs', ariaLabel: 'Player data' }, ...Object.keys(views).map((name) => {
    const button = el('button', { type: 'button' }, name);
    button.setAttribute('aria-current', name === current);
    button.addEventListener('click', () => open(name));
    return button;
  }));
  return el('div', { className: 'panels' }, bar, content);
}

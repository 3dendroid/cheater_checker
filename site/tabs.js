import { load } from './api.js';
import { compareView } from './compare.js';
import { dashboard } from './dashboard.js';
import { date, number, t, tError } from './i18n.js';
import { competitiveRanks, credit, signed } from './leetify.js';
import { matchLink } from './match.js';
import { accountAge, avatar, el, mapImage, mapName, markTab, note, panel, picture, plural, row, tabBar, table } from './ui.js';
import { WEAPONS, WEAPON_IMAGES } from './weapon-images.js';

const count = (value) => (value === null || value === undefined ? '–' : number(value));
const percent = (part, whole) => (whole ? `${number((part / whole) * 100, 1, 1)}%` : '–');

/** Faceit gives the winner's rounds first, the player's side goes first here. */
function faceitScore({ score, win }) {
  const rounds = (score?.match(/\d+/g) ?? []).map(Number).sort((a, b) => (win ? b - a : a - b));
  return rounds.length === 2 ? rounds.join(' – ') : '–';
}

const PAGE = 20; // the same as HEADSHOT_MATCHES in the worker

/**
 * `rows` are matches as { result, score, map, url, check, cells, date }, `names` are the headings of the cells.
 * The first 20 are shown, `fill` loads more about the matches just shown and returns a text about them.
 */
function matchTable(source, title, names, rows, fill = () => '') {
  const all = ['Result', 'Score', 'Map', ...names, 'Date', ...(rows[0].check ? ['All players'] : [])].map((name) => t(name));
  const draw = ({ result, score, map, url, check, banned, cells, time }) => row(all, [
    el('td', {}, el('b', { className: 'result' }, t(result))),
    el('td', {}, score),
    el('td', {}, url ? el('a', { href: url, target: '_blank', rel: 'noopener' }, mapName(map ?? '–')) : mapName(map ?? '–'),
      ...(banned ? [el('b', { className: 'banned', title: t('A player from this match was banned later') }, t('Ban'))] : [])),
    ...cells.map((cell) => el('td', {}, cell)),
    el('td', {}, time ? date(time) : '–'),
    ...(check ? [el('td', {}, el('a', { href: check, target: '_blank' }, t('Check')))] : [])], result.toLowerCase());
  const matches = table(title, all, [], 'cards matches');
  const text = el('span');
  const more = el('button', { type: 'button' }, t('Load more'));
  let shown = 0;
  const next = async () => {
    const from = shown;
    shown = Math.min(rows.length, from + PAGE);
    matches.querySelector('tbody').append(...rows.slice(from, shown).map(draw));
    more.disabled = true;
    const count = t('Shown {shown} of {total} matches.', { shown, total: rows.length });
    text.textContent = count;
    text.textContent = `${count} ${await fill(from, shown)}`;
    more.disabled = false;
    more.hidden = shown >= rows.length;
  };
  more.addEventListener('click', next);
  next();
  return el('section', { className: 'panel' }, el('p', { className: 'eyebrow' }, source), el('h3', {}, title), matches,
    el('div', { className: 'note more' }, text, more));
}

function faceitMatchesView({ matches }) {
  if (matches === null) return [note(t('No Faceit account with CS2 found.'))];
  if (!matches.length) return [note(t('No recent Faceit matches.'))];
  return [matchTable('Faceit', t('Recent matches'), ['K/D', 'K / D / A', 'HS accuracy', 'ADR'], matches.map((match) => ({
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

const headshots = new Map(); // by player and match, so that opening the tab again asks nothing twice

/** Fills `cells` with the share of kills that were headshots, returns a text about it. */
async function loadHeadshots(steamid, matches, cells, from, to) {
  const key = (match) => `${steamid} ${match.id}`;
  const batch = matches.slice(from, to);
  try {
    if (!batch.every((match) => headshots.has(key(match)))) {
      for (const cell of cells.slice(from, to)) cell.textContent = '…';
      const found = await load(steamid, 'headshots', from);
      for (const match of batch) headshots.set(key(match), found[match.id] ?? null);
    }
  } catch (error) {
    for (const cell of cells.slice(from, to)) cell.textContent = '–';
    return `${t('HS accuracy')}: ${tError(error.message)}`;
  }
  batch.forEach((match, i) => {
    const { kills, headshots: heads } = headshots.get(key(match)) ?? {};
    cells[from + i].textContent = percent(heads, kills);
  });
  return t('HS accuracy is the share of kills with a headshot.');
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
    check: matchLink(match.id, steamid),
    cells: [RANK_TYPES[match.rank_type] ?? MODES[match.data_source] ?? match.data_source, signed(match.leetify_rating ?? 0),
      `${count(match.preaim)}°`, t('{value} ms', { value: count(match.reaction_time_ms) }), cells[i]],
    time: match.finished_at,
  }));
  if (!rows.length) return [note(t('Leetify has no recent CS2 matches of this player.')), credit(steamid)];
  return [matchTable('CS2', t('Recent matches ({count})', { count: rows.length }),
    ['Mode', 'Leetify Rating', 'Preaim', 'Time to damage', 'HS accuracy'], rows,
    (from, to) => loadHeadshots(steamid, matches, cells, from, to)), credit(steamid)];
}

function cs2MatchesView({ cs2matches, leetify }, steamid) {
  if (cs2matches === null && leetify === null) return [note(t('This player is not on Leetify. Steam itself does not share CS2 matches.'))];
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
      check: matchLink(match.id, steamid),
      banned: match.has_banned_player,
      cells: [MODES[match.data_source] ?? match.data_source, count(me.kd_ratio),
        [me.total_kills, me.total_deaths, me.total_assists].map(count).join(' / '),
        percent(me.total_hs_kills, me.total_kills), count(me.dpr), signed(me.leetify_rating ?? 0)],
      time: match.finished_at,
    }];
  });
  if (!rows.length) return [note(t('Leetify has no recent CS2 matches of this player.')), credit(steamid)];
  return [matchTable('CS2', t('Recent matches ({count})', { count: rows.length }), ['Mode', 'K/D', 'K / D / A', 'HS accuracy', 'ADR', 'Leetify Rating'], rows), credit(steamid)];
}

function friendsView({ friends }) {
  if (friends === null) return [note(t('The friend list is hidden.'))];
  if (!friends.length) return [note(t('No friends on Steam.'))];
  const banned = friends.filter((friend) => friend.vacBans || friend.gameBans).length;
  const cards = friends.map((friend) => {
    const bad = friend.vacBans || friend.gameBans;
    const card = el(friend.url?.startsWith('https://') ? 'a' : 'div', { className: `friend ${bad ? 'bad' : ''}` });
    if (card.tagName === 'A') Object.assign(card, { href: friend.url, target: '_blank', rel: 'noopener' });
    if (friend.avatar?.startsWith('https://')) card.append(el('img', { src: friend.avatar, alt: '', width: 64, height: 64, loading: 'lazy' }));
    card.append(el('span', {}, friend.name));
    if (bad) card.append(el('b', {}, friend.vacBans ? t('VAC ban') : t('Game ban')), el('small', {}, t('{days} ago', { days: plural(friend.daysSinceLastBan, 'day') })));
    return card;
  });
  return [el('section', { className: 'panel' }, el('p', { className: 'eyebrow' }, 'Steam'),
    el('h3', {}, t('{friends}, {count} banned', { friends: plural(friends.length, 'friend'), count: banned })), el('div', { className: 'friends' }, ...cards))];
}

/** What a teammate did in the last matches played in the same team, null without such matches. */
function together(lobby, steamid, mate) {
  const games = (lobby ?? []).flatMap(({ stats }) => {
    const [me, other] = [steamid, mate].map((id) => stats.find((player) => player.steam64_id === id));
    return me && other && me.initial_team_number === other.initial_team_number ? [other] : [];
  });
  if (!games.length) return null;
  const sum = (key) => games.reduce((total, game) => total + (game[key] ?? 0), 0);
  const kills = sum('total_kills');
  return { games: games.length, kd: kills / Math.max(1, sum('total_deaths')), hs: percent(sum('total_hs_kills'), kills),
    adr: sum('total_damage') / Math.max(1, sum('rounds_count')), rating: sum('leetify_rating') / games.length };
}

function teammatesView({ teammates, shared }, steamid) {
  if (teammates === null) return [note(t('This player is not on Leetify, so the teammates are unknown.'))];
  if (!teammates.length) return [note(t('Leetify knows no regular teammates of this player.')), credit(steamid)];
  const list = (entries) => el('dl', {}, ...entries.map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value))));
  const cards = teammates.map((mate) => {
    const ban = mate.vacBans ? t('VAC ban') : mate.gameBans ? t('Game ban') : '';
    const played = together(shared, steamid, mate.steamid);
    const known = [[t('Steam account'), accountAge(mate.created, mate.steamid)], [t('Hours in CS2'), mate.hours ? count(mate.hours) : t('Hidden')]];
    if (mate.level) known.push(['Faceit', t('Level {level}, {elo} ELO', { level: mate.level, elo: count(mate.elo) })]);
    if (mate.premier) known.push(['Premier', count(mate.premier)]);
    if (mate.aim !== null) known.push(['Aim', count(mate.aim)]);
    return el('section', { className: 'tile teammate' },
      el('header', {}, ...avatar(mate.avatar, 44), el('div', {},
        el('h4', {}, el('a', { href: `https://steamcommunity.com/profiles/${mate.steamid}`, target: '_blank', rel: 'noopener' }, mate.name),
          ...(ban ? [el('b', { className: 'banned' }, ban)] : [])),
        el('p', {}, t('{matches} together recently', { matches: plural(mate.matches, 'match') })))),
      list(known),
      ...(played ? [el('p', { className: 'eyebrow' }, played.games === 1 ? t('Last match together') : t('Last {count} matches together', { count: played.games })), list([
        ['K/D', count(played.kd)], ['ADR', number(played.adr, 0)], [t('HS accuracy'), played.hs], ['Leetify Rating', signed(played.rating)]])]
        : shared ? [el('p', { className: 'hint' }, t('Not in the last {count} matches.', { count: shared.length }))] : []),
      el('a', { className: 'check', href: `?player=${mate.steamid}`, ariaLabel: t('Check {name}', { name: mate.name }) }, t('Check player')));
  });
  return [el('section', { className: 'panel' }, el('p', { className: 'eyebrow' }, 'Leetify, Steam, Faceit'), el('h3', {}, t('Recent teammates')),
    el('div', { className: 'teammates' }, ...cards)), credit(steamid)];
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

const HIDDEN_STATS = t('The player hides CS2 stats on Steam.');

function weaponsView({ stats }) {
  if (stats === null) return [note(HIDDEN_STATS)];
  const groups = Object.entries(WEAPONS).map(([group, names]) => [group, Object.entries(names)
    .map(([id, name]) => ({ id, name, ...stats.weapons[id] }))
    .filter((weapon) => weapon.kills)
    .sort((a, b) => b.kills - a.kills)]).filter(([, weapons]) => weapons.length);
  if (!groups.length) return [note(t('No weapon stats on Steam.'))];
  const most = Math.max(...groups.flatMap(([, weapons]) => weapons.map((weapon) => weapon.kills)));
  return [...groups.map(([group, weapons]) => panel('Steam', t(group), ...weapons.map(({ id, name, kills, shots, hits }) =>
    statCard(name, picture(WEAPON_IMAGES[id], 'weapon'), [[t('Kills'), count(kills)], [t('Accuracy'), percent(hits, shots)]], kills / most)))),
  note(t('Lifetime totals from Steam, CS:GO included.'))];
}

function faceitMapsView(faceit) {
  const played = (faceit?.maps ?? []).filter((map) => map.matches).sort((a, b) => b.matches - a.matches);
  if (!played.length) return [note(t('No Faceit map stats.'))];
  return [panel('Faceit', t('CS2 maps'), ...played.map((map) => statCard(mapName(map.name), mapImage(map.name), [
    [t('Matches'), count(map.matches)], [t('Win rate'), map.winrate === null ? '–' : `${map.winrate}%`], ['K/D', count(map.kd)]])))];
}

function cs2MapsView({ stats, ranks }, steamid) {
  const views = competitiveRanks(ranks);
  if (views.length) views.push(credit(steamid));
  const maps = Object.entries(stats?.maps ?? {}).filter(([, map]) => map.rounds).sort(([, a], [, b]) => b.rounds - a.rounds);
  if (maps.length) {
    views.push(panel('Steam', t('Rounds by map'), ...maps.map(([id, map]) => statCard(mapName(id), mapImage(id), [
      [t('Rounds'), count(map.rounds)], [t('Won'), count(map.wins)], [t('Win rate'), percent(map.wins, map.rounds)]]))),
    note(t('Steam rounds are lifetime totals, CS:GO included.')));
  }
  if (stats === null) views.push(note(HIDDEN_STATS));
  return views.length ? views : [note(t('No map stats.'))];
}

/**
 * Tab bar with the summary open. Other tabs load with `get` when they are first opened.
 * `answers` are for the summary, `gather` asks for the missing ones and `update` draws what has come.
 */
export function tabs(player, get, answers, gather) {
  const { steamid, faceit } = player;
  const views = {
    Matches: { CS2: [['cs2matches', 'leetify'], (data) => cs2MatchesView(data, steamid)], Faceit: [['matches'], faceitMatchesView] },
    Compare: [['lobby'], (data) => compareView(data, steamid)],
    Teammates: [['teammates', 'shared'], (data) => teammatesView(data, steamid)],
    Friends: [['friends'], friendsView],
    Weapons: [['stats'], weaponsView],
    Maps: { CS2: [['stats', 'ranks'], (data) => cs2MapsView(data, steamid)], Faceit: [[], () => faceitMapsView(faceit)] },
  };
  const content = el('div', { className: 'panels' });
  let current;
  let tab;
  let source = 'CS2'; // the tab inside Matches and Maps

  // The rest of these tabs is worth showing when Leetify fails.
  const OPTIONAL = { ranks: 'leetify', shared: 'lobby' };
  const getOptional = (need) => get(OPTIONAL[need]).catch(() => null);

  const update = () => {
    if (current === 'Summary') content.replaceChildren(...dashboard(player, answers));
  };

  async function open(name) {
    if (name === 'Summary') {
      current = name;
      markTab(bar, name);
      update();
      gather();
      return;
    }
    tab = name;
    const split = !Array.isArray(views[name]);
    const view = split ? views[name][source] : views[name];
    const [needs, draw] = view;
    current = view;
    markTab(bar, name);
    const before = split ? [sources] : [];
    if (split) markTab(sources, source);
    content.replaceChildren(...before, note(t('Loading…')));
    let nodes;
    try {
      const data = await Promise.all(needs.map(async (need) => [need, await (need in OPTIONAL ? getOptional(need) : get(need))]));
      nodes = draw(Object.fromEntries(data));
    } catch (error) {
      nodes = [note(tError(error.message))];
    }
    if (current === view) content.replaceChildren(...before, ...nodes);
  }

  const bar = tabBar(['Summary', ...Object.keys(views)], t('Player data'), open);
  const sources = tabBar(['CS2', 'Faceit'], t('Data source'), (name) => {
    source = name;
    open(tab);
  });
  sources.classList.add('inner');
  setTimeout(() => open('Summary')); // `gather` needs the returned value
  return { node: el('div', { className: 'panels' }, bar, content), update };
}

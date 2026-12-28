import { charts } from './form.js';
import { leetifyPanels, rankImage, signed } from './leetify.js';
import { MIN_MATCHES } from './score.js';
import { DAY, age, date, el, mapImage, mapName, note, picture, ring, tile, tip } from './ui.js';
import { WEAPONS, WEAPON_IMAGES } from './weapon-images.js';

const has = (value) => value !== null && value !== undefined && !Number.isNaN(value);
const shown = (value, unit = '', digits = 2) =>
  (has(value) ? `${value.toLocaleString('en', { maximumFractionDigits: digits })}${unit}` : '–');
const share = (part, whole) => (whole ? (part / whole) * 100 : null);

function high(value, warn, bad) {
  if (!has(value)) return undefined;
  if (value >= bad) return ['bad', 'Very high'];
  return value >= warn ? ['warn', 'High'] : ['ok', 'Normal'];
}

function low(value, warn, bad, name) {
  if (!has(value)) return undefined;
  if (value < bad) return ['bad', `Very ${name.toLowerCase()}`];
  return value < warn ? ['warn', name] : ['ok', 'Normal'];
}

function card(size, title, source, ...children) {
  return el('section', { className: `panel card ${size}` },
    el('header', {}, el('h3', {}, title), el('span', { className: 'source' }, source)), ...children);
}

const list = (entries) => el('dl', {}, ...entries.map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value))));
const tag = (mark) => (mark ? [el('b', { className: `tag ${mark[0]}` }, mark[1])] : []);

/** A large ring with the number inside. */
function dial(value, percent, text, exact, className = '') {
  const node = tip(ring(has(percent) ? percent : 0, value), exact);
  node.className = `ring dial ${className}`;
  return el('div', { className: 'center' }, node, el('p', { className: 'caption' }, text));
}

function numberCard(title, source, value, mark, entries) {
  return card('s2', title, source, el('p', { className: 'big' }, value), ...tag(mark), list(entries));
}

function pie(name, percent, text) {
  const node = tip(ring(has(percent) ? percent : 0), has(percent) ? `${name}: ${shown(percent, '% won', 1)}` : `${name}: no data`);
  node.className = 'ring pie';
  return el('div', { className: 'center' }, el('h4', {}, name), node, el('b', {}, shown(percent, '%', 0)), el('small', {}, text));
}

/** Lines of [picture, name, value, filled percent, exact numbers], null without any. */
function lines(title, source, entries, split = false) {
  if (!entries.length) return null;
  const body = entries.map(([image, name, value, percent, exact]) => {
    const bar = el('div', { className: `bar ${split ? 'split' : ''}` }, el('i'));
    bar.firstChild.style.width = `${percent}%`;
    return tip(el('div', { className: 'line' }, image, el('span', {}, name), el('b', {}, value), bar), exact);
  });
  return card('s3 lines', title, source, ...body);
}

const HIDDEN = 'Hidden';

// The marks here and below use the thresholds of score.js.
function accountCard({ steam, faceit }) {
  const tiles = [];
  if (steam) {
    const days = steam.created ? (Date.now() - steam.created) / DAY : null;
    tiles.push(
      tile('Steam account', steam.created ? age(steam.created) : HIDDEN,
        { note: steam.created ? date(steam.created) : '', mark: low(days, 365, 90, 'New') }),
      tile('Hours in CS2', steam.hours === null ? HIDDEN : shown(steam.hours), { mark: low(steam.hours, 500, 200, 'Low') }),
      tile('Last 2 weeks', steam.hours2w === null ? 'No data' : `${steam.hours2w} h`));
  }
  if (faceit) {
    tiles.push(tile('Faceit account', faceit.created ? age(faceit.created) : 'No data', { note: faceit.created ? date(faceit.created) : '' }));
  }
  return card('s12', 'Account', '', el('div', { className: 'tiles four' }, ...tiles));
}

function commentsCard(comments) {
  if (!comments?.quotes.length) return null;
  const { authors, checked, total, quotes } = comments;
  return card('s12', 'Comments about cheating', `Steam, ${checked < total ? `last ${checked} of ${total}` : `all ${total}`} comments`,
    el('p', {}, `${authors} ${authors === 1 ? 'person' : 'different people'} wrote about cheats. The latest:`),
    el('ul', { className: 'quotes' }, ...quotes.map(({ text, time }) => el('li', {}, el('span', {}, text), el('small', {}, time ? date(time) : '')))),
    el('p', { className: 'hint' }, 'Found by keywords. Good players are accused too, so read them.'));
}

function matchesCard(leetify) {
  const matches = (leetify?.recent_matches ?? []).slice(0, 10).reverse();
  const strip = matches.map(({ map_name: map, outcome, score, finished_at: time }) =>
    tip(el('div', { className: outcome }, mapImage(map), el('b', { className: 'result' }, { win: 'W', loss: 'L' }[outcome] ?? 'T'), el('small', {}, score.join(':'))),
      `${mapName(map)}, ${outcome}, ${date(time)}`));
  return strip.length ? card('s6', 'Last matches', 'Leetify', el('div', { className: 'strip' }, ...strip)) : null;
}

function formCard(leetify) {
  const shownCharts = charts(leetify?.recent_matches ?? []);
  return shownCharts.length ? card('s12', 'Form by match', 'Leetify, a dot is a match, the line is the average of 10, the last 10 are highlighted',
    el('div', { className: 'charts' }, ...shownCharts)) : null;
}

function mapCards(faceit, stats) {
  const onFaceit = (faceit?.maps ?? []).some((map) => map.matches);
  const maps = onFaceit
    ? faceit.maps.map(({ name, matches, winrate }) => ({ name, played: matches, winrate }))
    : Object.entries(stats?.maps ?? {}).map(([name, { rounds, wins }]) => ({ name, played: rounds, winrate: share(wins, rounds) }));
  const source = onFaceit ? 'Faceit, matches' : 'Steam, rounds';
  const played = maps.filter((map) => map.played).sort((a, b) => b.played - a.played);
  const best = played.filter((map) => map.played >= (onFaceit ? 10 : 200) && has(map.winrate)).sort((a, b) => b.winrate - a.winrate);
  const exact = ({ name, played: count, winrate }) =>
    `${mapName(name)}: ${shown(count)} ${onFaceit ? 'matches' : 'rounds'}, ${shown(winrate, '% won', 1)}`;
  return [
    lines('Most played', source, played.slice(0, 4).map((map) =>
      [mapImage(map.name), mapName(map.name), shown(map.played), share(map.played, played[0].played), exact(map)])),
    lines('Best maps', source.replace(/, .*/, ', win rate'), best.slice(0, 4).map((map) =>
      [mapImage(map.name), mapName(map.name), shown(map.winrate, '%', 0), map.winrate, exact(map)]), true),
  ];
}

function weaponCards(stats) {
  const all = Object.entries(WEAPONS).flatMap(([group, names]) => Object.entries(names)
    .map(([id, name]) => ({ group, name, image: WEAPON_IMAGES[id], ...stats?.weapons[id] }))).filter((weapon) => weapon.kills);
  const kills = all.toSorted((a, b) => b.kills - a.kills).slice(0, 4);
  // Every pellet of a shotgun counts as a hit, and a few kills say little.
  const accuracy = all.filter((weapon) => weapon.group !== 'Shotguns' && weapon.kills >= 100 && weapon.shots)
    .map((weapon) => ({ ...weapon, percent: share(weapon.hits, weapon.shots) })).sort((a, b) => b.percent - a.percent).slice(0, 4);
  const exact = ({ name, kills: count, hits, shots }) => `${name}: ${shown(count)} kills, ${shown(share(hits, shots), '%', 1)} of shots hit`;
  const image = (weapon) => picture(weapon.image, 'gun');
  return [
    lines('Most kills', 'Steam, all time', kills.map((weapon) =>
      [image(weapon), weapon.name, shown(weapon.kills), share(weapon.kills, kills[0].kills), exact(weapon)])),
    lines('Best accuracy', 'Steam, all time', accuracy.map((weapon) =>
      [image(weapon), weapon.name, shown(weapon.percent, '%', 0), weapon.percent, exact(weapon)])),
  ];
}

/** The `answers` are undefined while they load, null when there are none and an Error when they failed. */
export function dashboard({ steamid, steam, faceit, comments, errors }, answers = {}) {
  const leetify = answers.leetify instanceof Error ? null : answers.leetify;
  const stats = answers.stats instanceof Error ? null : answers.stats;
  const totals = stats?.totals ?? {};
  const judged = faceit?.matches >= MIN_MATCHES;
  const mark = (value, warn, bad) => (judged ? high(value, warn, bad) : undefined);

  const steamKd = totals.deaths ? totals.kills / totals.deaths : null;
  const steamHs = share(totals.headshots, totals.kills);
  const steamWinrate = share(totals.won, totals.matches);
  const kd = faceit?.kd ?? steamKd;
  const hs = faceit?.hs ?? steamHs;
  const adr = faceit?.adr || null; // Steam counts damage in Deathmatch too, so its totals give an impossible ADR
  const winrate = faceit?.winrate ?? steamWinrate;
  const from = (value) => (has(value) ? 'Faceit' : 'Steam, all time');
  const played = has(faceit?.winrate) ? faceit.matches : totals.matches;
  const won = has(faceit?.winrate) ? faceit.wins : totals.won;

  const aim = leetify?.rating?.aim;
  const { stats: skill = {}, rating = {} } = leetify ?? {};
  const clutches = faceit?.clutches ?? [];
  const entry = faceit?.entry;
  const notes = [...new Set([...errors, ...Object.values(answers).filter((answer) => answer instanceof Error).map((error) => error.message)])];
  if (!faceit && !errors.some((text) => text.startsWith('Faceit'))) notes.push('No Faceit account with CS2 found.');
  if (answers.stats === null) notes.push('The player hides CS2 stats on Steam.');
  if (faceit?.matches < MIN_MATCHES && faceit.matches !== null) notes.push('Too few Faceit matches to judge.');

  const loading = answers.leetify === undefined || answers.stats === undefined;
  const cards = [
    steam || faceit ? accountCard({ steam, faceit }) : null,
    commentsCard(comments),
    !has(kd) ? null : card('s3', 'K/D', from(faceit?.kd), dial(shown(kd), share(kd, kd + 1), 'Kills against deaths', `${shown(kd)} kills for each death`, 'versus'),
      ...tag(mark(faceit?.kd, 1.5, 1.8))),
    !has(aim) ? null : card('s3', 'Aim', 'Leetify', dial(shown(aim, '', 1), aim, 'Out of 100, 50 is average', `Aim ${shown(aim, '', 1)} of 100`)),
    !has(winrate) ? null : numberCard('Win rate', from(faceit?.winrate), shown(winrate, '%', 0), mark(faceit?.winrate, 65, 65),
      [['Played', shown(played)], ['Won', shown(won)], ['Lost or tied', shown(has(won) && has(played) ? played - won : null)]]),
    !has(hs) ? null : numberCard('HS%', from(faceit?.hs), shown(hs, '%', 0), mark(faceit?.hs, 65, 65),
      [['All time', shown(steamHs, '%', 0)], ['Hits to the head', shown(skill.accuracy_head, '%', 0)], ['Kills', shown(totals.kills)]]),
    !has(adr) ? null : numberCard('ADR', 'Faceit', shown(adr, '', 0), undefined,
      [['Time to damage', shown(skill.reaction_time_ms, ' ms', 0)], ['Preaim', shown(skill.preaim, '°', 1)]]),
    formCard(leetify),
    matchesCard(leetify),
    !clutches.some((clutch) => clutch.count) && !has(rating.clutch) ? null : card('s3', 'Clutch', 'Faceit', el('div', { className: 'pies' }, ...[0, 1].map((i) => pie(`1v${i + 1}`, share(clutches[i]?.wins, clutches[i]?.count),
      clutches[i]?.count ? `${clutches[i].wins} of ${clutches[i].count}` : 'No data'))),
    list([['Leetify clutching', has(rating.clutch) ? signed(rating.clutch) : '–']])),
    !entry?.count && !has(skill.t_opening_duel_success_percentage) ? null : card('s3', 'First duels won', 'Faceit, Leetify', el('div', { className: 'pies' }, pie('All', share(entry?.wins, entry?.count), 'Faceit'),
      pie('T', skill.t_opening_duel_success_percentage, 'Leetify'), pie('CT', skill.ct_opening_duel_success_percentage, 'Leetify')),
    list([['Attempts per round', shown(share(entry?.count, entry?.rounds), '%', 0)]])),
    ...mapCards(faceit, stats),
    ...weaponCards(stats),
  ];
  return [
    el('div', { className: 'dash' }, ...cards.filter(Boolean)),
    ...(loading ? [note('Loading…')] : []),
    ...notes.map((text) => note(text)),
    ...(leetify === undefined || answers.leetify instanceof Error ? [] : leetifyPanels(leetify, steamid)),
  ];
}

const PREMIER = [[30000, '#ffd23c'], [25000, '#ff5d5d'], [20000, '#ee4bf0'], [15000, '#a06bff'], [10000, '#5f86ff'], [5000, '#7cc4ff'], [0, '#b6c2d2']];

function premier(value) {
  const node = el('b', { className: 'premier' }, value.toLocaleString('en'));
  node.style.setProperty('--tone', PREMIER.find(([from]) => value >= from)[1]);
  return node;
}

/** Ranks for the side card, nothing when no rank is known. */
export function ranksCard(faceit, leetify) {
  const { ranks = {}, recent_matches: matches = [] } = leetify ?? {};
  const entries = [];
  if (ranks.premier) entries.push(['Premier', premier(ranks.premier)]);
  const best = Math.max(0, ...matches.filter((match) => match.rank_type === 11).map((match) => match.rank));
  if (best > (ranks.premier ?? 0)) entries.push(['Best in recent matches', premier(best)]);
  const competitive = Math.max(0, ...(ranks.competitive ?? []).map((map) => map.rank));
  if (competitive) entries.push(['Competitive, best map', rankImage(competitive)]);
  if (ranks.wingman) entries.push(['Wingman', rankImage(ranks.wingman)]);
  if (faceit?.level) entries.push(['Faceit', el('span', {}, el('b', { className: `level l${faceit.level}` }, faceit.level), shown(faceit.elo, ' ELO'))]);
  return entries.length ? [el('h3', {}, 'Ranks'), list(entries)] : [];
}

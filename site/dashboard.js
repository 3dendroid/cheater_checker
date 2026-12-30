import { charts, legend } from './form.js';
import { estimateCreated } from './created.js';
import { date, number, t, tError } from './i18n.js';
import { leetifyPanels, rankImage, signed } from './leetify.js';
import { MIN_MATCHES } from './score.js';
import { DAY, accountAge, age, el, mapImage, mapName, note, picture, ring, tile, tip } from './ui.js';
import { WEAPONS, WEAPON_IMAGES } from './weapon-images.js';

const has = (value) => value !== null && value !== undefined && !Number.isNaN(value);
const shown = (value, unit = '', digits = 2) =>
  (has(value) ? `${number(value, digits)}${unit}` : '–');
const share = (part, whole) => (whole ? (part / whole) * 100 : null);

function high(value, warn, bad) {
  if (!has(value)) return undefined;
  if (value >= bad) return ['bad', t('Very high')];
  return value >= warn ? ['warn', t('High')] : ['ok', t('Normal')];
}

function low(value, warn, bad, name) {
  if (!has(value)) return undefined;
  if (value < bad) return ['bad', t(`Very ${name.toLowerCase()}`)];
  return value < warn ? ['warn', t(name)] : ['ok', t('Normal')];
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
  const node = tip(ring(has(percent) ? percent : 0), has(percent) ? `${name}: ${t('{percent} won', { percent: shown(percent, '%', 1) })}` : `${name}: ${t('no data')}`);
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

const HIDDEN = t('Hidden');

// The marks here and below use the thresholds of score.js.
function accountCard({ steamid, steam, faceit }) {
  const tiles = [];
  if (steam) {
    const days = (Date.now() - (steam.created ?? estimateCreated(steamid))) / DAY;
    tiles.push(
      tile(t('Steam account'), accountAge(steam.created, steamid),
        { note: steam.created ? date(steam.created) : t('By the SteamID, the date is hidden'), mark: low(days, 365, 90, 'New') }),
      tile(t('Hours in CS2'), steam.hours === null ? HIDDEN : shown(steam.hours), { mark: low(steam.hours, 500, 200, 'Low') }),
      tile(t('Last 2 weeks'), steam.hours2w === null ? t('No data') : t('{count} h', { count: steam.hours2w })));
  }
  if (faceit) {
    tiles.push(tile(t('Faceit account'), faceit.created ? age(faceit.created) : t('No data'), { note: faceit.created ? date(faceit.created) : '' }));
  }
  return card('s12', t('Account'), '', el('div', { className: 'tiles four' }, ...tiles));
}

function commentsCard(comments) {
  if (!comments?.quotes.length) return null;
  const { authors, checked, total, quotes } = comments;
  return card('s12', t('Comments about cheating'), checked < total ? t('Steam, last {checked} of {total} comments', { checked, total })
    : t('Steam, all {total} comments', { total }),
    el('p', {}, authors === 1 ? t('1 person wrote about cheats:') : t('{count} different people wrote about cheats. The latest:', { count: authors })),
    el('ul', { className: 'quotes' }, ...quotes.map(({ text, time }) => el('li', {}, el('span', {}, text), el('small', {}, time ? date(time) : '')))),
    el('p', { className: 'hint' }, t('Found by keywords. Good players are accused too, so read them.')));
}

function matchesCard(leetify) {
  const matches = (leetify?.recent_matches ?? []).slice(0, 10).reverse();
  const strip = matches.map(({ map_name: map, outcome, score, finished_at: time }) =>
    tip(el('div', { className: outcome }, mapImage(map), el('b', { className: 'result' }, t({ win: 'W', loss: 'L' }[outcome] ?? 'T')), el('small', {}, score.join(':'))),
      `${mapName(map)}, ${t({ win: 'Win', loss: 'Loss' }[outcome] ?? 'Tie')}, ${date(time)}`));
  return strip.length ? card('s6', t('Last matches'), 'Leetify', el('div', { className: 'strip' }, ...strip)) : null;
}

function formCard(leetify) {
  const shownCharts = charts(leetify?.recent_matches ?? []);
  return shownCharts.length ? card('s12', t('Form by match'), t('Leetify, the big number is the average of the last 10'),
    legend(),
    el('div', { className: 'charts' }, ...shownCharts)) : null;
}

function mapCards(faceit, stats) {
  const onFaceit = (faceit?.maps ?? []).some((map) => map.matches);
  const maps = onFaceit
    ? faceit.maps.map(({ name, matches, winrate }) => ({ name, played: matches, winrate }))
    : Object.entries(stats?.maps ?? {}).map(([name, { rounds, wins }]) => ({ name, played: rounds, winrate: share(wins, rounds) }));
  const source = onFaceit ? t('Faceit, matches') : t('Steam, rounds');
  const played = maps.filter((map) => map.played).sort((a, b) => b.played - a.played);
  const best = played.filter((map) => map.played >= (onFaceit ? 10 : 200) && has(map.winrate)).sort((a, b) => b.winrate - a.winrate);
  const exact = ({ name, played: count, winrate }) =>
    t(onFaceit ? '{map}: {count} matches, {percent} won' : '{map}: {count} rounds, {percent} won',
      { map: mapName(name), count, percent: shown(winrate, '%', 1) });
  return [
    lines(t('Most played'), source, played.slice(0, 4).map((map) =>
      [mapImage(map.name), mapName(map.name), shown(map.played), share(map.played, played[0].played), exact(map)])),
    lines(t('Best maps'), onFaceit ? t('Faceit, win rate') : t('Steam, win rate'), best.slice(0, 4).map((map) =>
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
  const exact = ({ name, kills: count, hits, shots }) => t('{weapon}: {count} kills, {percent} of shots hit', { weapon: name, count, percent: shown(share(hits, shots), '%', 1) });
  const image = (weapon) => picture(weapon.image, 'gun');
  return [
    lines(t('Most kills'), t('Steam, all time'), kills.map((weapon) =>
      [image(weapon), weapon.name, shown(weapon.kills), share(weapon.kills, kills[0].kills), exact(weapon)])),
    lines(t('Best accuracy'), t('Steam, all time'), accuracy.map((weapon) =>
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
  const from = (value) => (has(value) ? 'Faceit' : t('Steam, all time'));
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
    steam || faceit ? accountCard({ steamid, steam, faceit }) : null,
    commentsCard(comments),
    !has(kd) ? null : card('s3', 'K/D', from(faceit?.kd), dial(shown(kd), share(kd, kd + 1), t('Kills against deaths'), t('{kd} kills for each death', { kd: shown(kd) }), 'versus'),
      ...tag(mark(faceit?.kd, 1.5, 1.8))),
    !has(aim) ? null : card('s3', 'Aim', 'Leetify', dial(shown(aim, '', 1), aim, t('Out of 100, 50 is average'), t('Aim {aim} of 100', { aim: shown(aim, '', 1) }))),
    !has(winrate) ? null : numberCard(t('Win rate'), from(faceit?.winrate), shown(winrate, '%', 0), mark(faceit?.winrate, 65, 65),
      [[t('Played'), shown(played)], [t('Won'), shown(won)], [t('Lost or tied'), shown(has(won) && has(played) ? played - won : null)]]),
    !has(hs) ? null : numberCard('HS%', from(faceit?.hs), shown(hs, '%', 0), mark(faceit?.hs, 65, 65),
      [[t('All time'), shown(steamHs, '%', 0)], [t('Hits to the head'), shown(skill.accuracy_head, '%', 0)], [t('Kills'), shown(totals.kills)]]),
    !has(adr) ? null : numberCard('ADR', 'Faceit', shown(adr, '', 0), undefined,
      [['Time to damage', has(skill.reaction_time_ms) ? t('{value} ms', { value: Math.round(skill.reaction_time_ms) }) : '–'], ['Preaim', shown(skill.preaim, '°', 1)]]),
    formCard(leetify),
    matchesCard(leetify),
    !clutches.some((clutch) => clutch.count) && !has(rating.clutch) ? null : card('s3', t('Clutch'), 'Faceit', el('div', { className: 'pies' }, ...[0, 1].map((i) => pie(`1v${i + 1}`, share(clutches[i]?.wins, clutches[i]?.count),
      clutches[i]?.count ? t('{won} of {count}', { won: clutches[i].wins, count: clutches[i].count }) : t('No data')))),
    list([['Leetify clutching', has(rating.clutch) ? signed(rating.clutch) : '–']])),
    !entry?.count && !has(skill.t_opening_duel_success_percentage) ? null : card('s3', t('First duels won'), 'Faceit, Leetify', el('div', { className: 'pies' }, pie(t('All'), share(entry?.wins, entry?.count), 'Faceit'),
      pie('T', skill.t_opening_duel_success_percentage, 'Leetify'), pie('CT', skill.ct_opening_duel_success_percentage, 'Leetify')),
    list([[t('Attempts per round'), shown(share(entry?.count, entry?.rounds), '%', 0)]])),
    ...mapCards(faceit, stats),
    ...weaponCards(stats),
  ];
  return [
    el('div', { className: 'dash' }, ...cards.filter(Boolean)),
    ...(loading ? [note(t('Loading…'))] : []),
    ...notes.map((text) => note(tError(text))),
    ...(leetify === undefined || answers.leetify instanceof Error ? [] : leetifyPanels(leetify, steamid)),
  ];
}

const PREMIER = [[30000, '#ffd23c'], [25000, '#ff5d5d'], [20000, '#ee4bf0'], [15000, '#a06bff'], [10000, '#5f86ff'], [5000, '#7cc4ff'], [0, '#b6c2d2']];

function premier(value) {
  const node = el('b', { className: 'premier' }, number(value));
  node.style.setProperty('--tone', PREMIER.find(([from]) => value >= from)[1]);
  return node;
}

/** Ranks for the side card, nothing when no rank is known. */
export function ranksCard(faceit, leetify) {
  const { ranks = {}, recent_matches: matches = [] } = leetify ?? {};
  const entries = [];
  if (ranks.premier) entries.push(['Premier', premier(ranks.premier)]);
  const best = Math.max(0, ...matches.filter((match) => match.rank_type === 11).map((match) => match.rank));
  if (best > (ranks.premier ?? 0)) entries.push([t('Best in recent matches'), premier(best)]);
  const competitive = Math.max(0, ...(ranks.competitive ?? []).map((map) => map.rank));
  if (competitive) entries.push([t('Competitive, best map'), rankImage(competitive)]);
  if (ranks.wingman) entries.push(['Wingman', rankImage(ranks.wingman)]);
  if (faceit?.level) entries.push(['Faceit', el('span', {}, el('b', { className: `level l${faceit.level}` }, faceit.level), shown(faceit.elo, ' ELO'))]);
  return entries.length ? [el('h3', {}, t('Ranks')), list(entries)] : [];
}

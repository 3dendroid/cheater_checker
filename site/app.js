import { WORKER_URL } from './config.js';
import { parsePlayer } from './parse.js';
import { assess, MIN_MATCHES } from './score.js';

const VERDICTS = {
  ok: 'Not suspicious',
  warn: 'Questionable',
  bad: 'Suspicious',
  unknown: 'Not enough data',
};
const HIDDEN = 'Hidden';
const DAY = 24 * 60 * 60 * 1000;

const input = document.querySelector('#player');
const status = document.querySelector('#status');
const result = document.querySelector('#result');
let latest = 0;

/** Text always goes in as text: names come from other people. */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function plural(count, unit) {
  return `${count.toLocaleString('en')} ${unit}${count === 1 ? '' : 's'}`;
}

function age(time) {
  const days = Math.floor((Date.now() - time) / DAY);
  if (days < 60) return plural(days, 'day');
  if (days < 730) return plural(Math.floor(days / 30.44), 'month');
  return plural(Math.floor(days / 365.25), 'year');
}

const date = (time) => new Date(time).toLocaleDateString('en-GB', { dateStyle: 'medium' });

function section(title, ...children) {
  return el('section', {}, el('h3', {}, title), ...children);
}

function rows(entries) {
  const list = el('dl');
  for (const [name, value] of entries) list.append(el('div', {}, el('dt', {}, name), el('dd', {}, String(value))));
  return list;
}

function profileLink(name, url, className) {
  return url?.startsWith('https://') ? [el('a', { href: url, target: '_blank', rel: 'noopener', className }, name)] : [];
}

/** Player, score, reasons and bans. */
function sidebar({ steam, faceit, steamid }) {
  const { verdict, score, reasons } = assess({ steam, faceit });
  const unknown = verdict === 'unknown';

  const player = el('header', { className: 'player' });
  if (steam?.avatar?.startsWith('https://')) player.append(el('img', { src: steam.avatar, alt: '', width: 76, height: 76 }));
  player.append(el('div', {},
    el('h2', {}, steam?.name ?? faceit?.nickname ?? steamid),
    el('p', {}, steam?.created ? `Since ${new Date(steam.created).getFullYear()}` : 'Creation date hidden')));

  const bar = el('div', { className: 'bar' }, el('i'));
  bar.firstChild.style.width = `${unknown ? 0 : score}%`;
  const card = el('div', { className: `verdict ${verdict}` }, player,
    el('p', { className: 'score' }, unknown ? '?' : String(score), el('small', {}, unknown ? '' : '/100')),
    el('p', { className: 'label' }, VERDICTS[verdict]),
    bar,
    el('p', { className: 'caption' }, unknown ? 'Too little is public to judge' : 'Suspicion score, lower is better'));

  if (reasons.length) {
    card.append(section('Breakdown', rows(reasons.map(({ points, text }) => [text, points > 0 ? `+${points}` : `−${-points}`]))));
  }
  const flags = [];
  if (steam) {
    flags.push(['VAC bans', steam.vacBans || 'None'], ['Game bans', steam.gameBans || 'None']);
    if (steam.vacBans || steam.gameBans) flags.push(['Last ban', `${plural(steam.daysSinceLastBan, 'day')} ago`]);
    flags.push(['Profile visibility', steam.private ? 'Private' : 'Public']);
  }
  if (faceit) flags.push(['Faceit bans', faceit.bans.map((ban) => ban.reason || 'no reason given').join(', ') || 'None']);
  if (flags.length) card.append(section('Account flags', rows(flags)));

  const steamUrl = steam?.url ?? `https://steamcommunity.com/profiles/${steamid}`;
  return el('aside', {}, card,
    el('nav', {}, ...profileLink('Steam', steamUrl, 'steam'), ...profileLink('Faceit', faceit?.url, 'faceit')));
}

/** `mark` is [tone, text] or nothing. */
function tile(name, value, { note = '', mark } = {}) {
  const node = el('div', { className: `tile ${mark?.[0] ?? ''}` }, el('h4', {}, name), el('p', { className: 'value' }, value));
  node.append(el('p', { className: 'under' }, el('span', {}, note), ...(mark ? [el('b', {}, mark[1])] : [])));
  return node;
}

function panel(eyebrow, title, ...tiles) {
  return el('section', { className: 'panel' }, el('p', { className: 'eyebrow' }, eyebrow), el('h3', {}, title),
    el('div', { className: 'tiles' }, ...tiles));
}

function high(value, warn, bad) {
  if (value === null) return undefined;
  if (value >= bad) return ['bad', 'Very high'];
  return value >= warn ? ['warn', 'High'] : ['ok', 'Normal'];
}

function low(value, warn, bad, name) {
  if (value === null) return undefined;
  if (value < bad) return ['bad', `Very ${name.toLowerCase()}`];
  return value < warn ? ['warn', name] : ['ok', 'Normal'];
}

// The marks use the thresholds of score.js.
function steamPanel(steam) {
  const days = steam.created ? (Date.now() - steam.created) / DAY : null;
  return panel('Steam', 'Account',
    tile('Account age', steam.created ? age(steam.created) : HIDDEN,
      { note: steam.created ? date(steam.created) : '', mark: low(days, 365, 90, 'New') }),
    tile('Hours in CS2', steam.hours === null ? HIDDEN : steam.hours.toLocaleString('en'), { mark: low(steam.hours, 500, 200, 'Low') }),
    tile('Last 2 weeks', steam.hours2w === null ? 'No data' : `${steam.hours2w} h`));
}

function faceitPanel(faceit) {
  const shown = (value, unit = '') => (value === null ? 'No data' : `${value.toLocaleString('en')}${unit}`);
  const mark = (value, warn, bad) => (faceit.matches >= MIN_MATCHES ? high(value, warn, bad) : undefined);
  return panel('Faceit', faceit.nickname,
    tile('ELO', shown(faceit.elo), { note: faceit.level === null ? '' : `Level ${faceit.level}` }),
    tile('Matches', shown(faceit.matches), { note: faceit.matches < MIN_MATCHES ? 'Too few to judge' : '' }),
    tile('Account age', faceit.created ? age(faceit.created) : 'No data', { note: faceit.created ? date(faceit.created) : '' }),
    tile('K/D', shown(faceit.kd), { mark: mark(faceit.kd, 1.5, 1.8) }),
    tile('Win rate', shown(faceit.winrate, '%'), { mark: mark(faceit.winrate, 65, 65) }),
    tile('Headshots', shown(faceit.hs, '%'), { mark: mark(faceit.hs, 65, 65) }));
}

function render(player) {
  const { steam, faceit, errors } = player;
  const notes = [...errors];
  if (!faceit && !errors.some((text) => text.startsWith('Faceit'))) notes.push('No Faceit account with CS2 found.');
  result.replaceChildren(sidebar(player), el('div', { className: 'panels' },
    ...(steam ? [steamPanel(steam)] : []),
    ...(faceit ? [faceitPanel(faceit)] : []),
    ...notes.map((text) => el('p', { className: 'panel note' }, text))));
  result.hidden = false;
}

async function check() {
  const request = ++latest; // a slow earlier answer must not replace a newer one
  result.hidden = true;
  const id = parsePlayer(input.value);
  if (!id) {
    status.textContent = 'This is not a SteamID. Use the number, STEAM_1:…, [U:1:…] or a profile link.';
    return;
  }
  if (!WORKER_URL) {
    status.textContent = 'The server address is missing in config.js.';
    return;
  }
  status.textContent = 'Checking…';
  try {
    const response = await fetch(`${WORKER_URL}?id=${encodeURIComponent(id)}`);
    const data = await response.json();
    if (request !== latest) return;
    status.textContent = data.error ?? '';
    if (!data.error) render(data);
  } catch {
    if (request === latest) status.textContent = 'The check server is not responding.';
  }
}

document.querySelector('#form').addEventListener('submit', (event) => {
  event.preventDefault();
  check();
});
input.addEventListener('focus', () => input.select()); // the next paste replaces the old player
input.addEventListener('paste', () => setTimeout(() => {
  check();
  input.select();
}));

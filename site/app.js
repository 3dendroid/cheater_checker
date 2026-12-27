import { WORKER_URL } from './config.js';
import { parsePlayer } from './parse.js';
import { assess } from './score.js';

const VERDICTS = {
  ok: 'Not suspicious',
  warn: 'Questionable',
  bad: 'Suspicious',
  unknown: 'Not enough data',
};
const HIDDEN = 'hidden';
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

const created = (time) => (time ? `${new Date(time).toLocaleDateString('en-GB', { dateStyle: 'medium' })} (${age(time)})` : HIDDEN);
const shown = (value, unit = '') => (value === null ? 'no data' : `${value.toLocaleString('en')}${unit}`);

function steamBans({ vacBans, gameBans, daysSinceLastBan }) {
  if (!vacBans && !gameBans) return 'none';
  return `VAC: ${vacBans}, game: ${gameBans}, last one ${plural(daysSinceLastBan, 'day')} ago`;
}

function card(title, url, rows) {
  const link = url?.startsWith('https://') ? [el('a', { href: url, target: '_blank', rel: 'noopener' }, 'Open profile')] : [];
  const list = el('dl');
  for (const [name, value] of rows) list.append(el('div', {}, el('dt', {}, name), el('dd', {}, value)));
  return el('article', {}, el('header', {}, el('h3', {}, title), ...link), list);
}

function steamCard(steam, steamid) {
  return card('Steam', steam.url ?? `https://steamcommunity.com/profiles/${steamid}`, [
    ['Profile', steam.private ? 'private' : 'public'],
    ['Created', created(steam.created)],
    ['Hours in CS2', steam.hours === null ? HIDDEN : steam.hours.toLocaleString('en')],
    ...(steam.hours2w === null ? [] : [['Last 2 weeks', `${steam.hours2w} h`]]),
    ['Bans', steamBans(steam)],
  ]);
}

function faceitCard(faceit) {
  return card(`Faceit: ${faceit.nickname}`, faceit.url, [
    ['Level', shown(faceit.level)],
    ['ELO', shown(faceit.elo)],
    ['Created', created(faceit.created)],
    ['Matches', shown(faceit.matches)],
    ['K/D', shown(faceit.kd)],
    ['Headshots', shown(faceit.hs, '%')],
    ['Win rate', shown(faceit.winrate, '%')],
    ['Bans', faceit.bans.map((ban) => ban.reason || 'no reason given').join(', ') || 'none'],
  ]);
}

function render(player) {
  const { steam, faceit, steamid, errors } = player;
  const { verdict, score, reasons } = assess(player);

  const head = el('header', { className: `verdict ${verdict}` });
  if (steam?.avatar?.startsWith('https://')) head.append(el('img', { src: steam.avatar, alt: '', width: 72, height: 72 }));
  head.append(el('div', {},
    el('h2', {}, steam?.name ?? faceit?.nickname ?? steamid),
    el('p', {}, verdict === 'unknown' ? VERDICTS.unknown : `${VERDICTS[verdict]} · ${score}/100`)));

  const why = el('ul', { className: 'reasons' });
  for (const { points, text } of reasons) {
    why.append(el('li', {}, el('b', {}, points > 0 ? `+${points}` : `−${-points}`), ` ${text}`));
  }

  const cards = el('div', { className: 'cards' });
  if (steam) cards.append(steamCard(steam, steamid));
  if (faceit) cards.append(faceitCard(faceit));

  const notes = errors.map((text) => el('p', { className: 'note' }, text));
  if (!faceit && !errors.some((text) => text.startsWith('Faceit'))) {
    notes.push(el('p', { className: 'note' }, 'No Faceit account with CS2 found.'));
  }
  result.replaceChildren(head, ...(reasons.length ? [el('h3', {}, 'Why'), why] : []), cards, ...notes);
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

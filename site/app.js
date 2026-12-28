import { WORKER_URL } from './config.js';
import { parsePlayer } from './parse.js';
import { assess, BAD_FROM, WARN_FROM } from './score.js';
import { tabs } from './tabs.js';
import { el, plural } from './ui.js';

const VERDICTS = {
  ok: 'Not suspicious',
  warn: 'Questionable',
  bad: 'Suspicious',
  unknown: 'Not enough data',
};

const input = document.querySelector('#player');
const status = document.querySelector('#status');
const result = document.querySelector('#result');
let latest = 0;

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

/** The score on a line from 0 to 100 with the limits of the verdicts. */
function scale(score) {
  const at = (node, percent) => {
    node.style.left = `${percent}%`;
    return node;
  };
  const line = el('div', { className: 'line-100' }, at(el('i'), score));
  line.style.setProperty('--warn', `${WARN_FROM}%`);
  line.style.setProperty('--bad', `${BAD_FROM}%`);
  return el('div', { className: 'scale' }, line,
    el('div', { className: 'marks' }, ...[0, WARN_FROM, BAD_FROM, 100].map((value) => at(el('span', {}, value), value))),
    el('p', { className: 'caption' }, '0: nothing suspicious, 100: very suspicious'),
    el('p', { className: 'caption' }, `From ${WARN_FROM} questionable, from ${BAD_FROM} suspicious`));
}

/** Player, score, reasons and bans. */
function sidebar({ steam, faceit, comments, errors, steamid }) {
  const { verdict, score, reasons } = assess({ steam, faceit, comments });
  const unknown = verdict === 'unknown';

  const player = el('header', { className: 'player' });
  if (steam?.avatar?.startsWith('https://')) player.append(el('img', { src: steam.avatar, alt: '', width: 76, height: 76 }));
  player.append(el('div', {},
    el('h2', {}, steam?.name ?? faceit?.nickname ?? steamid),
    el('p', {}, steam?.created ? `Since ${new Date(steam.created).getFullYear()}` : 'Creation date hidden')));

  const card = el('div', { className: `verdict ${verdict}` }, player,
    el('p', { className: 'score' }, unknown ? '?' : String(score), el('small', {}, unknown ? '' : '/100')),
    el('p', { className: 'label' }, VERDICTS[verdict]),
    unknown ? el('p', { className: 'caption' }, 'Too little is public to judge') : scale(score));

  if (reasons.length) {
    card.append(section('Breakdown', rows(reasons.map(({ points, text }) => [text, points > 0 ? `+${points}` : `−${-points}`]))));
  }
  const flags = [];
  if (steam) {
    flags.push(['VAC bans', steam.vacBans || 'None'], ['Game bans', steam.gameBans || 'None']);
    if (steam.vacBans || steam.gameBans) flags.push(['Last ban', `${plural(steam.daysSinceLastBan, 'day')} ago`]);
    if (steam.level !== null && steam.level !== undefined) flags.push(['Steam level', steam.level]);
    if (comments) flags.push(['Accused by', comments.authors === 1 ? '1 person' : `${comments.authors} people`]);
    else if (comments === null) flags.push(['Comments', errors.some((text) => text.startsWith('Steam comments')) ? 'No data' : 'Closed']);
    flags.push(['Profile visibility', steam.private ? 'Private' : 'Public']);
  }
  if (faceit) flags.push(['Faceit bans', !faceit.bans ? 'No data' : faceit.bans.map((ban) => ban.reason || 'no reason given').join(', ') || 'None']);
  if (flags.length) card.append(section('Account flags', rows(flags)));

  const steamUrl = steam?.url ?? `https://steamcommunity.com/profiles/${steamid}`;
  return el('aside', {}, card,
    el('nav', {}, ...profileLink('Steam', steamUrl, 'steam'), ...profileLink('Faceit', faceit?.url, 'faceit')));
}

function render(player) {
  const ranks = el('div', { className: 'ranks' });
  const side = sidebar(player);
  side.append(ranks);
  result.replaceChildren(side, tabs(player, ranks));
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
  history.replaceState(null, '', `?player=${encodeURIComponent(id)}`); // the address can be shared or reloaded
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

const linked = new URLSearchParams(location.search).get('player');
if (linked) {
  input.value = linked;
  check();
}

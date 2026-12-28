import { EVIDENCE, gather, known, loader, loadPlayer } from './api.js';
import { WORKER_URL } from './config.js';
import { ranksCard } from './dashboard.js';
import { historyView, noteOf, remember, setNote } from './history.js';
import { parsePlayers } from './parse.js';
import { assess, BAD_FROM, WARN_FROM } from './score.js';
import { tabs } from './tabs.js';
import { teamView } from './team.js';
import { avatar, el, plural, showTips, VERDICTS } from './ui.js';

const input = document.querySelector('#player');
const status = document.querySelector('#status');
const result = document.querySelector('#result');
const home = document.querySelector('#home');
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
  line.style.setProperty('--from-warn', `${WARN_FROM}%`);
  line.style.setProperty('--from-bad', `${BAD_FROM}%`);
  return el('div', { className: 'scale' }, line,
    el('div', { className: 'marks' }, ...[0, WARN_FROM, BAD_FROM, 100].map((value) => at(el('span', {}, value), value))),
    el('p', { className: 'caption' }, '0: nothing suspicious, 100: very suspicious'),
    el('p', { className: 'caption' }, `From ${WARN_FROM} questionable, from ${BAD_FROM} suspicious`));
}

/** Player, score, reasons and bans. */
function verdictCard({ steam, faceit, comments, errors, steamid }, { verdict, score, reasons }, loading) {
  const unknown = verdict === 'unknown';
  const player = el('header', { className: 'player' }, ...avatar(steam?.avatar, 76), el('div', {},
    el('h2', {}, steam?.name ?? faceit?.nickname ?? steamid),
    el('p', {}, steam?.created ? `Since ${new Date(steam.created).getFullYear()}` : 'Creation date hidden')));

  const card = el('div', { className: `verdict ${verdict}` }, player,
    el('p', { className: 'score' }, unknown ? '?' : String(score), el('small', {}, unknown ? '' : '/100')),
    el('p', { className: 'label' }, VERDICTS[verdict]),
    unknown ? el('p', { className: 'caption' }, 'Too little is public to judge') : scale(score),
    ...(loading ? [el('p', { className: 'caption' }, 'Checking Leetify and friends…')] : []));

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
  return card;
}

function noteBox(steamid) {
  const text = el('textarea', { id: 'note', rows: 2, maxLength: 200, value: noteOf(steamid), placeholder: 'Only you see it, in this browser' });
  text.addEventListener('change', () => setNote(steamid, text.value.trim()));
  return el('div', { className: 'own' }, el('label', { htmlFor: 'note' }, 'Your note'), text);
}

function render(player) {
  const { steam, faceit, steamid } = player;
  const answers = {};
  const get = loader(steamid);
  const card = el('div');
  const ranks = el('div', { className: 'ranks' });

  function drawSide() {
    const judged = assess({ ...player, ...known(answers) });
    remember(player, judged);
    card.replaceChildren(verdictCard(player, judged, EVIDENCE.some((need) => answers[need] === undefined)));
    ranks.replaceChildren(...ranksCard(faceit, known(answers).leetify));
  }
  drawSide();

  const view = tabs(player, get, answers, () => gather(get, answers, [...EVIDENCE, 'stats'], () => {
    drawSide();
    view.update();
  }));
  result.replaceChildren(el('aside', {}, card,
    el('nav', {}, ...profileLink('Steam', steam?.url ?? `https://steamcommunity.com/profiles/${steamid}`, 'steam'),
      ...profileLink('Faceit', faceit?.url, 'faceit')), ranks, noteBox(steamid)), view.node);
  result.className = 'one';
}

async function check() {
  const request = ++latest; // a slow earlier answer must not replace a newer one
  result.hidden = true;
  home.hidden = true;
  const ids = parsePlayers(input.value);
  if (!ids.length) {
    status.textContent = 'This is not a SteamID. Use the number, STEAM_1:…, [U:1:…] or a profile link.';
    return;
  }
  if (!WORKER_URL) {
    status.textContent = 'The server address is missing in config.js.';
    return;
  }
  history.replaceState(null, '', `?player=${ids.join()}`); // the address can be shared or reloaded
  if (ids.length > 1) {
    status.textContent = '';
    result.replaceChildren(teamView(ids));
    result.className = '';
    result.hidden = false;
    return;
  }
  status.textContent = 'Checking…';
  try {
    const player = await loadPlayer(ids[0]);
    if (request !== latest) return;
    status.textContent = '';
    render(player);
    result.hidden = false;
  } catch (error) {
    if (request === latest) status.textContent = error.message;
  }
}

/** A bookmark that opens the check of the Steam profile in the current tab. */
function bookmark() {
  const page = new URL('.', location.href).href;
  const link = el('a', { className: 'bookmark', href: `javascript:void open('${page}?player='+encodeURIComponent(location.href))` }, 'Check CS2 player');
  const text = el('span', {}, 'Drag this button to the bookmarks bar. On a Steam profile, a click on it opens the check.');
  link.addEventListener('click', (event) => {
    event.preventDefault(); // here it would check this page
    text.textContent = 'Do not click it here: drag it to the bookmarks bar (Ctrl+Shift+B shows the bar), then click it on a Steam profile.';
  });
  return el('div', { className: 'panel note more' }, text, link);
}

document.querySelector('#form').addEventListener('submit', (event) => {
  event.preventDefault();
  check();
});
input.addEventListener('focus', () => input.select()); // the next paste replaces the old player
input.addEventListener('paste', (event) => {
  const text = event.clipboardData.getData('text');
  if (/\n/.test(text.trim())) { // the field would glue the lines together
    event.preventDefault();
    input.value = text.replace(/\s+/g, ' ').trim();
  }
  setTimeout(() => {
    check();
    input.select();
  });
});
showTips();

const linked = new URLSearchParams(location.search).get('player');
if (linked) {
  input.value = linked;
  check();
} else {
  home.append(historyView(), bookmark());
}

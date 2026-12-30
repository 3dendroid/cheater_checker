import { EVIDENCE, gather, known, loader, loadPlayer } from './api.js';
import { WORKER_URL } from './config.js';
import { estimateCreated } from './created.js';
import { ranksCard } from './dashboard.js';
import { historyView, noteOf, remember, setNote } from './history.js';
import { language, switchLanguage, t, tError } from './i18n.js';
import { lastMatchForm, matchView } from './match.js';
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
  for (const [name, value] of entries) list.append(el('div', {}, el('dt', {}, name), el('dd', {}, value instanceof Node ? value : String(value))));
  return list;
}

function profileLink(name, url, className) {
  return url?.startsWith('https://') ? [el('a', { href: url, target: '_blank', rel: 'noopener', className }, name)] : [];
}

/** The score as a place on a line coloured by the verdicts, without the number. */
function scale(score) {
  const line = el('div', { className: 'line-100' }, el('i'));
  line.firstChild.style.left = `${score}%`;
  line.style.setProperty('--from-warn', `${WARN_FROM}%`);
  line.style.setProperty('--from-bad', `${BAD_FROM}%`);
  return el('div', { className: 'scale' }, line,
    el('p', { className: 'ends caption' }, el('span', {}, t('Nothing suspicious')), el('span', {}, t('Very suspicious'))));
}

/** Whether a reason raises or lowers the suspicion. */
const direction = (points) => el('span', { className: points > 0 ? 'bad sign' : 'ok sign', role: 'img',
  ariaLabel: points > 0 ? t('More suspicious') : t('Less suspicious') }, points > 0 ? '▲' : '▼');

/** Player, verdict, reasons and bans. */
function verdictCard({ steam, faceit, steamid }, { verdict, score, reasons }, loading) {
  const unknown = verdict === 'unknown';
  const player = el('header', { className: 'player' }, ...avatar(steam?.avatar, 76), el('div', {},
    el('h2', {}, steam?.name ?? faceit?.nickname ?? steamid),
    el('p', {}, steam?.created ? t('Since {year}', { year: String(new Date(steam.created).getFullYear()) }) : t('Since about {year}', { year: String(new Date(estimateCreated(steamid)).getFullYear()) }))));

  const card = el('div', { className: `verdict ${verdict}` }, player,
    el('p', { className: 'label' }, t(VERDICTS[verdict])),
    unknown ? el('p', { className: 'caption' }, t('Too little is public to judge')) : scale(score),
    ...(loading ? [el('p', { className: 'caption' }, t('Checking Leetify and friends…'))] : []));

  if (reasons.length) {
    card.append(section(t('Breakdown'), rows(reasons.map(({ points, text }) => [text, direction(points)]))));
  }
  return card;
}

/** `medals` is undefined while it loads or after a failure, null when the inventory is hidden. */
function flagsCard({ steam, faceit, comments, errors }, medals) {
  const none = t('None');
  const noData = t('No data');
  const flags = [];
  if (steam) {
    flags.push([t('VAC bans'), steam.vacBans || none], [t('Game bans'), steam.gameBans || none]);
    if (steam.vacBans || steam.gameBans) flags.push([t('Last ban'), t('{days} ago', { days: plural(steam.daysSinceLastBan, 'day') })]);
    if (steam.level !== null && steam.level !== undefined) flags.push([t('Steam level'), steam.level]);
    if (comments) flags.push([t('Accused by'), plural(comments.authors, 'person')]);
    else if (comments === null) flags.push([t('Comments'), errors.some((text) => text.startsWith('Steam comments')) ? noData : t('Closed')]);
    flags.push([t('Profile visibility'), steam.private ? t('Private') : t('Public')]);
  }
  if (medals !== undefined) {
    flags.push([t('Medals and coins'), medals ? medals.total || none : t('Hidden')]);
    if (medals?.years.length) flags.push([t('Service medals'), medals.years.join(', ')]);
  }
  if (faceit) flags.push([t('Faceit bans'), !faceit.bans ? noData : faceit.bans.map((ban) => ban.reason || t('no reason given')).join(', ') || none]);
  return flags.length ? [el('div', { className: 'part' }, el('h3', {}, t('Account flags')), rows(flags))] : [];
}

/** The menu of the phone, or the link in the clipboard where there is none. */
function shareButton(name) {
  const button = el('button', { type: 'button' }, t('Share'));
  button.addEventListener('click', async () => {
    const url = location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${name}, ${document.title}`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      button.textContent = t('Link copied');
      setTimeout(() => (button.textContent = t('Share')), 2000);
    } catch (error) {
      if (error.name !== 'AbortError') prompt(t('Copy the link'), url); // AbortError: the menu was closed
    }
  });
  return button;
}

/** Hides the less important half of the side card on a phone, a wide screen always shows it. */
function detailsButton(side) {
  const button = el('button', { type: 'button', className: 'toggle', ariaExpanded: 'false' }, t('Details'));
  button.addEventListener('click', () => {
    const open = side.classList.toggle('open');
    button.ariaExpanded = String(open);
    button.textContent = open ? t('Hide details') : t('Details');
  });
  return button;
}

function noteBox(steamid) {
  const text = el('textarea', { id: 'note', rows: 2, maxLength: 200, value: noteOf(steamid), placeholder: t('Only you see it, in this browser') });
  text.addEventListener('change', () => setNote(steamid, text.value.trim()));
  return el('div', { className: 'part own' }, el('label', { htmlFor: 'note' }, t('Your note')), text);
}

function render(player) {
  const { steam, faceit, steamid } = player;
  const answers = {};
  const get = loader(steamid);
  const card = el('div');
  const flags = el('div');
  const ranks = el('div', { className: 'part ranks' });

  function drawSide() {
    const judged = assess({ ...player, ...known(answers) });
    remember(player, judged);
    card.replaceChildren(verdictCard(player, judged, EVIDENCE.some((need) => answers[need] === undefined)));
    flags.replaceChildren(...flagsCard(player, known(answers).medals));
    ranks.replaceChildren(...ranksCard(faceit, known(answers).leetify));
  }
  drawSide();

  const view = tabs(player, get, answers, () => gather(get, answers, [...EVIDENCE, 'stats'], () => {
    drawSide();
    view.update();
  }));
  const side = el('aside', {}, card,
    el('nav', {}, ...profileLink('Steam', steam?.url ?? `https://steamcommunity.com/profiles/${steamid}`, 'steam'),
      ...profileLink('Faceit', faceit?.url, 'faceit'), shareButton(steam?.name ?? faceit?.nickname ?? steamid)));
  side.append(detailsButton(side), el('div', { className: 'extra' }, flags, ranks, noteBox(steamid)));
  result.replaceChildren(side, view.node);
  result.className = 'one';
}

async function check() {
  const request = ++latest; // a slow earlier answer must not replace a newer one
  result.hidden = true;
  home.hidden = true;
  const ids = parsePlayers(input.value);
  if (!ids.length) {
    status.textContent = t('This is not a SteamID. Use the number, STEAM_1:…, [U:1:…] or a profile link.');
    return;
  }
  if (!WORKER_URL) {
    status.textContent = t('The server address is missing in config.js.');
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
  status.textContent = t('Checking…');
  try {
    const player = await loadPlayer(ids[0]);
    if (request !== latest) return;
    status.textContent = '';
    render(player);
    result.hidden = false;
  } catch (error) {
    if (request === latest) status.textContent = tError(error.message);
  }
}

async function checkMatch(id, me) {
  const request = ++latest;
  status.textContent = t('Checking…');
  try {
    const view = await matchView(id, me);
    if (request !== latest) return;
    status.textContent = '';
    result.replaceChildren(view);
    result.hidden = false;
  } catch (error) {
    if (request === latest) status.textContent = tError(error.message);
  }
}

/** A bookmark that opens the check of the Steam profile in the current tab. */
function bookmark() {
  const page = new URL('.', location.href).href;
  const link = el('a', { className: 'bookmark', href: `javascript:void open('${page}?player='+encodeURIComponent(location.href))` }, t('Check CS2 player'));
  const text = el('span', {}, t('Drag this button to the bookmarks bar. On a Steam profile, a click on it opens the check.'));
  link.addEventListener('click', (event) => {
    event.preventDefault(); // here it would check this page
    text.textContent = t('Do not click it here: drag it to the bookmarks bar (Ctrl+Shift+B shows the bar), then click it on a Steam profile.');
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

document.documentElement.lang = language;
document.title = `CS2 ${t('Player check')}`;
for (const node of document.querySelectorAll('[data-t]')) node.textContent = t(node.textContent);
input.placeholder = t(input.placeholder);
input.ariaLabel = t(input.ariaLabel);
const other = document.querySelector('#language');
if (language === 'ru') Object.assign(other, { lang: 'en', textContent: 'English' });
other.addEventListener('click', switchLanguage);

const linked = new URLSearchParams(location.search);
if (linked.has('player')) {
  input.value = linked.get('player');
  check();
} else if (linked.has('match')) {
  checkMatch(linked.get('match'), linked.get('me'));
} else {
  home.append(lastMatchForm(), historyView(), bookmark());
}

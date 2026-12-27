import { WORKER_URL } from './config.js';
import { parsePlayer } from './parse.js';
import { assess } from './score.js';

const VERDICTS = {
  ok: 'Не подозрительный',
  warn: 'Есть вопросы',
  bad: 'Подозрительный',
  unknown: 'Недостаточно данных',
};
const HIDDEN = 'скрыто';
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

function plural(count, one, few, many) {
  const form = new Intl.PluralRules('ru').select(count);
  return `${count.toLocaleString('ru')} ${form === 'one' ? one : form === 'few' ? few : many}`;
}

function age(time) {
  const days = Math.floor((Date.now() - time) / DAY);
  if (days < 60) return plural(days, 'день', 'дня', 'дней');
  if (days < 730) return plural(Math.floor(days / 30.44), 'месяц', 'месяца', 'месяцев');
  return plural(Math.floor(days / 365.25), 'год', 'года', 'лет');
}

const created = (time) => (time ? `${new Date(time).toLocaleDateString('ru')} (${age(time)})` : HIDDEN);
const shown = (value, unit = '') => (value === null ? 'нет данных' : `${value.toLocaleString('ru')}${unit}`);

function steamBans({ vacBans, gameBans, daysSinceLastBan }) {
  if (!vacBans && !gameBans) return 'нет';
  return `VAC: ${vacBans}, игровых: ${gameBans}, последний ${plural(daysSinceLastBan, 'день', 'дня', 'дней')} назад`;
}

function card(title, url, rows) {
  const link = url?.startsWith('https://') ? [el('a', { href: url, target: '_blank', rel: 'noopener' }, 'Открыть профиль')] : [];
  const list = el('dl');
  for (const [name, value] of rows) list.append(el('div', {}, el('dt', {}, name), el('dd', {}, value)));
  return el('article', {}, el('header', {}, el('h3', {}, title), ...link), list);
}

function steamCard(steam, steamid) {
  return card('Steam', steam.url ?? `https://steamcommunity.com/profiles/${steamid}`, [
    ['Профиль', steam.private ? 'закрытый' : 'открытый'],
    ['Создан', created(steam.created)],
    ['Часов в CS2', steam.hours === null ? HIDDEN : steam.hours.toLocaleString('ru')],
    ...(steam.hours2w === null ? [] : [['За 2 недели', `${steam.hours2w} ч`]]),
    ['Баны', steamBans(steam)],
  ]);
}

function faceitCard(faceit) {
  return card(`Faceit: ${faceit.nickname}`, faceit.url, [
    ['Уровень', shown(faceit.level)],
    ['ELO', shown(faceit.elo)],
    ['Создан', created(faceit.created)],
    ['Матчей', shown(faceit.matches)],
    ['K/D', shown(faceit.kd)],
    ['Хедшоты', shown(faceit.hs, '%')],
    ['Винрейт', shown(faceit.winrate, '%')],
    ['Баны', faceit.bans.map((ban) => ban.reason || 'без причины').join(', ') || 'нет'],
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
    notes.push(el('p', { className: 'note' }, 'Аккаунт Faceit с CS2 не найден.'));
  }
  result.replaceChildren(head, ...(reasons.length ? [el('h3', {}, 'Почему'), why] : []), cards, ...notes);
  result.hidden = false;
}

async function check() {
  const request = ++latest; // a slow earlier answer must not replace a newer one
  result.hidden = true;
  const id = parsePlayer(input.value);
  if (!id) {
    status.textContent = 'Не узнаю SteamID. Подойдёт номер, STEAM_1:…, [U:1:…] или ссылка на профиль.';
    return;
  }
  if (!WORKER_URL) {
    status.textContent = 'Не указан адрес сервера в config.js.';
    return;
  }
  status.textContent = 'Проверяю…';
  try {
    const response = await fetch(`${WORKER_URL}?id=${encodeURIComponent(id)}`);
    const data = await response.json();
    if (request !== latest) return;
    status.textContent = data.error ?? '';
    if (!data.error) render(data);
  } catch {
    if (request === latest) status.textContent = 'Сервер проверки не отвечает.';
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

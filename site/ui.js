import { estimateCreated } from './created.js';
import { language, number, t } from './i18n.js';

export const OLD_SERVER = 'The check server runs an old version. Paste worker/index.js into Cloudflare again.';
export const VERDICTS = { ok: 'Not suspicious', warn: 'Questionable', bad: 'Suspicious', unknown: 'Not enough data' };
export const DAY = 24 * 60 * 60 * 1000;

/** Text always goes in as text: names come from other people. */
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const PLURALS = { match: 'matches', person: 'people' };

export function plural(count, unit) {
  if (language !== 'en') return t(`{count} ${unit}`, { count });
  return `${number(count)} ${count === 1 ? unit : PLURALS[unit] ?? `${unit}s`}`;
}

export function age(time) {
  const days = Math.floor((Date.now() - time) / DAY);
  if (days < 60) return plural(days, 'day');
  if (days < 730) return plural(Math.floor(days / 30.44), 'month');
  return plural(Math.floor(days / 365.25), 'year');
}

/** Age of a Steam account, estimated when the player hides the date. */
export const accountAge = (created, steamid) => (created ? age(created) : t('about {age}', { age: age(estimateCreated(steamid)) }));

/** Exact numbers shown while the pointer is over the node. */
export function tip(node, text) {
  node.dataset.tip = text;
  return node;
}

/** One bubble for the whole page, it follows the pointer over anything with a tip. */
export function showTips() {
  const bubble = el('div', { id: 'tip', hidden: true });
  document.body.append(bubble);
  const show = (event) => {
    const text = event.target.closest?.('[data-tip]')?.dataset.tip;
    bubble.hidden = !text;
    if (!text) return;
    bubble.textContent = text;
    const { offsetWidth: width, offsetHeight: height } = bubble;
    bubble.style.left = `${Math.max(4, Math.min(innerWidth - width - 4, event.clientX - width / 2))}px`;
    bubble.style.top = `${event.clientY - height - 14 < 4 ? event.clientY + 20 : event.clientY - height - 14}px`;
  };
  for (const name of ['pointerover', 'pointermove']) document.addEventListener(name, show);
  addEventListener('scroll', () => (bubble.hidden = true), true);
}

/** Nothing when Steam gave no picture. */
export const avatar = (src, size) => (src?.startsWith('https://') ? [el('img', { src, alt: '', width: size, height: size })] : []);

/** A circle filled to `percent`, the same number is always written next to it or inside. */
export function ring(percent, text = '') {
  const node = el('span', { className: 'ring' }, el('span', {}, text));
  node.style.setProperty('--part', `${percent}%`);
  return node;
}

/** `mark` is [tone, text] or nothing, `circle` is a ring or nothing. */
export function tile(name, value, { note: text = '', mark, circle } = {}) {
  const node = el('div', { className: `tile ${mark?.[0] ?? ''}` }, el('h4', {}, name), el('p', { className: 'value' }, value));
  if (text || mark) node.append(el('p', { className: 'under' }, el('span', {}, text), ...(mark ? [el('b', {}, mark[1])] : [])));
  if (circle) node.firstChild.after(circle);
  return node;
}

export const note = (text) => el('p', { className: 'panel note' }, text);

const MAP_NAMES = { dust2: 'Dust II', cbble: 'Cobblestone', stmarc: 'St. Marc', shorttrain: 'Short Train', shortdust: 'Short Dust' };

/** de_dust2 and Dust2 -> Dust II, cs_office -> Office */
export function mapName(id) {
  const name = id.replace(/^[a-z]+_/, '');
  const special = MAP_NAMES[name.toLowerCase()];
  if (special) return special;
  return name.charAt(0).toUpperCase() + name.slice(1).replaceAll('_', ' ');
}

/** An empty frame stays when there is no picture. */
export function picture(src, className) {
  const image = el('img', { src, alt: '', loading: 'lazy' });
  image.addEventListener('error', () => image.remove());
  return el('div', { className: `picture ${className}` }, image);
}

export const mapImage = (id) =>
  picture(`img/maps/${encodeURIComponent(id.replace(/^[a-z]+_/, '').toLowerCase().replaceAll(' ', '_'))}.webp`, 'map');

export function panel(eyebrow, title, ...tiles) {
  return el('section', { className: 'panel' }, el('p', { className: 'eyebrow' }, eyebrow), el('h3', {}, title),
    el('div', { className: 'tiles' }, ...tiles));
}

/** Runs `changed` at first and each time the size of the node changes. */
function watchSize(node, changed) {
  new ResizeObserver(changed).observe(node);
}

/** The headings are repeated in the cells, a phone shows each row as a card. The roles stay when the styles make it no table. */
export function row(names, cells, className = '') {
  const node = el('tr', { className, role: 'row' }, ...cells);
  cells.forEach((cell, i) => {
    cell.setAttribute('role', 'cell');
    cell.dataset.label = names[i];
  });
  return node;
}

export function table(title, names, rows, className = 'cards') {
  const box = el('div', { className: 'scroll' }, el('table', { className, role: 'table' },
    el('thead', { role: 'rowgroup' }, el('tr', { role: 'row' }, ...names.map((name) => el('th', { scope: 'col', role: 'columnheader' }, name)))),
    el('tbody', { role: 'rowgroup' }, ...rows)));
  watchSize(box, () => { // the arrow keys scroll only what has the focus
    const wide = box.scrollWidth > box.clientWidth;
    if (wide) Object.assign(box, { tabIndex: 0, role: 'region', ariaLabel: title });
    else for (const name of ['tabindex', 'role', 'aria-label']) box.removeAttribute(name);
  });
  return box;
}

/** Buttons in a line, an arrow shows that there are more of them to the right. */
export function tabBar(names, label, open) {
  const bar = el('nav', { className: 'tabs', ariaLabel: label }, ...names.map((name) => {
    const button = el('button', { type: 'button', value: name }, t(name));
    button.addEventListener('click', () => open(name));
    return button;
  }));
  const update = () => bar.classList.toggle('rest', bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 8);
  bar.addEventListener('scroll', update);
  watchSize(bar, update);
  return bar;
}

export function markTab(bar, name) {
  for (const button of bar.children) {
    button.setAttribute('aria-current', button.value === name);
    if (button.value === name) bar.scrollTo({ left: button.offsetLeft - (bar.clientWidth - button.offsetWidth) / 2 });
  }
}

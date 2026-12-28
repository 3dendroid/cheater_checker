export const OLD_SERVER = 'The check server runs an old version. Paste worker/index.js into Cloudflare again.';
export const VERDICTS = { ok: 'Not suspicious', warn: 'Questionable', bad: 'Suspicious', unknown: 'Not enough data' };
export const DAY = 24 * 60 * 60 * 1000;

/** Text always goes in as text: names come from other people. */
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export function plural(count, unit) {
  return `${count.toLocaleString('en')} ${unit}${count === 1 ? '' : 's'}`;
}

export function age(time) {
  const days = Math.floor((Date.now() - time) / DAY);
  if (days < 60) return plural(days, 'day');
  if (days < 730) return plural(Math.floor(days / 30.44), 'month');
  return plural(Math.floor(days / 365.25), 'year');
}

export const date = (time) => new Date(time).toLocaleDateString('en-GB', { dateStyle: 'medium' });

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

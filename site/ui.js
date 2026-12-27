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

/** `mark` is [tone, text] or nothing. */
export function tile(name, value, { note = '', mark } = {}) {
  const node = el('div', { className: `tile ${mark?.[0] ?? ''}` }, el('h4', {}, name), el('p', { className: 'value' }, value));
  node.append(el('p', { className: 'under' }, el('span', {}, note), ...(mark ? [el('b', {}, mark[1])] : [])));
  return node;
}

export function panel(eyebrow, title, ...tiles) {
  return el('section', { className: 'panel' }, el('p', { className: 'eyebrow' }, eyebrow), el('h3', {}, title),
    el('div', { className: 'tiles' }, ...tiles));
}

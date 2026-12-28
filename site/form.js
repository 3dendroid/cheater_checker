import { date, number, t } from './i18n.js';
import { LAST, measured, METRICS, trend } from './score.js';
import { el, mapName } from './ui.js';

const FORMAT = {
  leetify_rating: (value) => `${value < 0 ? '−' : '+'}${number(Math.abs(value * 100), 1, 1)}`,
  accuracy_head: (value) => `${number(value, 1, 1)}%`,
  reaction_time_ms: (value) => t('{value} ms', { value: Math.round(value) }),
  preaim: (value) => `${number(value, 1, 1)}°`,
};
const WIDTH = 320;
const HEIGHT = 96;
const EDGE = 6;

function svg(tag, attributes, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/** One metric: a dot for each match, oldest first, and a line through the averages of 10 matches. */
function chart(matches, key) {
  const { name, better } = METRICS[key];
  const shown = measured(matches, key).reverse();
  if (shown.length < 2) return null;
  const values = shown.map((match) => match[key]);
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const x = (i) => EDGE + (i / (values.length - 1)) * (WIDTH - 2 * EDGE);
  const y = (value) => HEIGHT - EDGE - ((value - low) / span) * (HEIGHT - 2 * EDGE);
  const averages = values.map((_, i) => values.slice(Math.max(0, i - LAST + 1), i + 1)).map((part) => part.reduce((sum, value) => sum + value, 0) / part.length);
  const line = averages.map((value, i) => [x(i), y(value)]).slice(Math.min(LAST - 1, values.length - 2));
  const cursor = svg('line', { class: 'cursor', y1: 0, y2: HEIGHT, visibility: 'hidden' });
  const dots = values.map((value, i) => svg('circle', { cx: x(i), cy: y(value), r: 2 }));
  const plot = svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: 'img', 'aria-label': t('{name} in the last {count} matches', { name: t(name), count: values.length }) },
    svg('rect', { class: 'latest', x: x(Math.max(0, values.length - LAST)) - 2, y: 0, width: WIDTH, height: HEIGHT }),
    cursor, ...dots, svg('polyline', { points: line.map((point) => point.map((value) => value.toFixed(1)).join()).join(' ') }));

  const say = FORMAT[key];
  plot.addEventListener('pointermove', (event) => {
    const { left, width } = plot.getBoundingClientRect();
    const place = ((event.clientX - left) / width) * WIDTH;
    const i = Math.max(0, Math.min(values.length - 1, Math.round(((place - EDGE) / (WIDTH - 2 * EDGE)) * (values.length - 1))));
    const { map_name: map, finished_at: time } = shown[i];
    for (const at of ['x1', 'x2']) cursor.setAttribute(at, x(i));
    cursor.setAttribute('visibility', 'visible');
    plot.dataset.tip = `${say(values[i])}, ${mapName(map)}, ${date(time)}`;
  });
  plot.addEventListener('pointerleave', () => cursor.setAttribute('visibility', 'hidden'));

  const change = trend(matches, key);
  return el('div', { className: 'chart' },
    el('h4', {}, t(name), ...(change?.jump ? [el('b', { className: 'tag warn' }, t('Jump'))] : [])), plot,
    el('p', { className: 'caption' }, change ? t('Last {count}: {last}, before: {before}', { count: LAST, last: say(change.last), before: say(change.before) }) : t('Too few matches to compare'),
      el('br'), better > 0 ? t('Higher is better') : t('Lower is better')));
}

/** Charts of the recent matches, none without matches. */
export const charts = (matches) => Object.keys(METRICS).map((key) => chart(matches, key)).filter(Boolean);

import { date, number, t } from './i18n.js';
import { LAST, measured, METRICS, trend } from './score.js';
import { el, mapName } from './ui.js';

const FORMAT = {
  leetify_rating: (value) => `${value < 0 ? '−' : '+'}${number(Math.abs(value * 100), 1, 1)}`,
  accuracy_head: (value) => `${number(value, 1, 1)}%`,
  reaction_time_ms: (value) => t('{value} ms', { value: Math.round(value) }),
  preaim: (value) => `${number(value, 1, 1)}°`,
};
const ABOUT = {
  leetify_rating: 'Impact on winning rounds, 0 is average',
  accuracy_head: 'Share of hits that land in the head',
  reaction_time_ms: 'From seeing an enemy to the first damage',
  preaim: 'Distance from the crosshair to an enemy who appears',
};
const CHANGE = { better: 'Better than before', worse: 'Worse than before', same: 'About as before' };
const WIDTH = 320;
const HEIGHT = 140;
const LEFT = 50; // for the values
const RIGHT = 6;
const TOP = 8;
const BOTTOM = 22; // for the dates

/** Two to five round values inside the range. */
export function ticks(low, high) {
  const rough = (high - low) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((part) => part * power).find((value) => value >= rough);
  const found = [];
  for (let i = Math.ceil(low / step); i * step <= high; i += 1) found.push(i * step);
  return found;
}

function svg(tag, attributes, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/** One metric: a dot for each match, oldest first, and a line through the averages of 10 matches. */
function chart(matches, key) {
  const { better } = METRICS[key];
  const name = t(METRICS[key].name);
  const say = FORMAT[key];
  const shown = measured(matches, key).reverse();
  if (shown.length < 2) return null;
  const values = shown.map((match) => match[key]);
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const bottom = HEIGHT - BOTTOM;
  const x = (i) => LEFT + 6 + (i / (values.length - 1)) * (WIDTH - RIGHT - LEFT - 6);
  const y = (value) => bottom - 6 - ((value - low) / span) * (bottom - 6 - TOP);
  const averages = values.map((_, i) => values.slice(Math.max(0, i - LAST + 1), i + 1)).map((part) => part.reduce((sum, value) => sum + value, 0) / part.length);
  const line = averages.map((value, i) => [x(i), y(value)]).slice(Math.min(LAST - 1, values.length - 2));
  const result = trend(matches, key);

  const across = (at, className) => svg('line', { class: className, x1: LEFT, x2: WIDTH, y1: at, y2: at });
  const scale = ticks(low, low + span).flatMap((value) => [across(y(value), 'grid'),
    svg('text', { x: LEFT - 5, y: y(value) + 3.5, 'text-anchor': 'end' }, say(value))]);
  const day = (i, anchor) => svg('text', { x: i ? WIDTH - 2 : LEFT, y: HEIGHT - 6, 'text-anchor': anchor }, date(shown[i].finished_at));
  const cursor = svg('line', { class: 'cursor', y1: 0, y2: bottom, visibility: 'hidden' });
  const dots = values.map((value, i) => svg('circle', { cx: x(i), cy: y(value), r: 2 }));
  const plot = svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: 'img', 'aria-label': t('{name} in the last {count} matches', { name, count: values.length }) },
    svg('rect', { class: 'latest', x: x(Math.max(0, values.length - LAST)) - 2, y: 0, width: WIDTH, height: bottom }),
    ...scale, day(0, 'start'), day(values.length - 1, 'end'),
    cursor, ...dots, ...(result ? [across(y(result.before), 'before')] : []),
    svg('polyline', { points: line.map((point) => point.map((value) => value.toFixed(1)).join()).join(' ') }));

  const point = (event) => {
    const { left, width } = plot.getBoundingClientRect();
    const place = ((event.clientX - left) / width) * WIDTH;
    const i = Math.max(0, Math.min(values.length - 1, Math.round(((place - x(0)) / (x(values.length - 1) - x(0))) * (values.length - 1))));
    const { map_name: map, outcome, finished_at: time } = shown[i];
    for (const at of ['x1', 'x2']) cursor.setAttribute(at, x(i));
    cursor.setAttribute('visibility', 'visible');
    plot.dataset.tip = `${say(values[i])}, ${mapName(map)}, ${t({ win: 'Win', loss: 'Loss' }[outcome] ?? 'Tie')}, ${date(time)}`;
  };
  for (const name of ['pointerover', 'pointermove']) plot.addEventListener(name, point); // a tap gives only the first
  plot.addEventListener('pointerleave', () => cursor.setAttribute('visibility', 'hidden'));

  return el('div', { className: 'chart' },
    el('h4', {}, name), el('p', { className: 'hint' }, `${t(ABOUT[key])}. ${better > 0 ? t('Higher is better') : t('Lower is better')}.`),
    ...(result ? [el('p', { className: 'now' }, el('b', {}, say(result.last)),
      el('span', { className: result.jump ? 'tag warn' : `change ${result.change}` }, result.jump ? t('Jump') : t(CHANGE[result.change])),
      el('small', {}, t('before: {value}', { value: say(result.before) })))]
      : [el('p', { className: 'now' }, el('small', {}, t('Too few matches to compare')))]),
    plot);
}

/** What the marks of the charts mean. */
export const legend = () => el('p', { className: 'legend' }, ...[['dot', 'A match'], ['average', 'Average of 10 matches'],
  ['before', 'Average before the last 10'], ['latest', 'Last 10 matches']].map(([mark, text]) => el('span', {}, el('i', { className: mark }), t(text))));

/** Charts of the recent matches, none without matches. */
export const charts = (matches) => Object.keys(METRICS).map((key) => chart(matches, key)).filter(Boolean);

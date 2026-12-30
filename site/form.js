import { number, t } from './i18n.js';
import { JUMP, LAST, METRICS, trend } from './score.js';
import { el } from './ui.js';

const FORMAT = {
  leetify_rating: (value) => `${value < 0 ? '−' : '+'}${number(Math.abs(value * 100), 1, 1)}`,
  accuracy_head: (value) => `${number(value, 0)}%`,
  reaction_time_ms: (value) => t('{value} ms', { value: Math.round(value) }),
  preaim: (value) => `${number(value, 1, 1)}°`,
};
const ABOUT = {
  leetify_rating: 'How much the player helps to win rounds',
  accuracy_head: 'How often the bullets that hit land in the head',
  reaction_time_ms: 'How fast the player hits an enemy after seeing one. Less is better',
  preaim: 'How far the crosshair is from an enemy who appears. Less is better',
};
const CHANGE = { better: 'Better', worse: 'Worse', same: 'As usual', jump: 'Much better' };
const OVERALL = { better: 'Plays better than usual', worse: 'Plays worse than usual', same: 'Plays as usual',
  jump: 'Suddenly plays much better than usual' };
const EDGE = 3; // standard errors at the ends of the scale

const changeOf = (result) => (result.jump ? 'jump' : result.change);

/** One word for all metrics. Two have to agree, and none may say the opposite. */
export function overall(changes) {
  const count = (...names) => changes.filter((change) => names.includes(change)).length;
  if (count('jump') >= 2) return 'jump'; // the same rule as in score.js
  if (count('better', 'jump') >= 2 && !count('worse')) return 'better';
  if (count('worse') >= 2 && !count('better', 'jump')) return 'worse';
  return 'same';
}

function scale({ errors }) {
  const place = (value) => `${((Math.max(-EDGE, Math.min(EDGE, value)) + EDGE) / (2 * EDGE)) * 100}%`;
  const line = el('div', { className: 'form-line' }, el('i'));
  line.firstChild.style.left = place(errors);
  line.style.setProperty('--usual', place(-1));
  line.style.setProperty('--better', place(1));
  line.style.setProperty('--jump', place(JUMP));
  return el('div', {}, line, el('p', { className: 'form-ends' }, ...['Worse', 'As usual', 'Better'].map((text) => el('span', {}, t(text)))));
}

/** The last 10 matches against the older ones in words, null without matches. */
export function form(matches) {
  if (!matches.length) return null;
  const last = matches.slice(0, LAST);
  const count = (outcome) => last.filter((match) => match.outcome === outcome).length;
  const [won, lost] = [count('win'), count('loss')];
  const record = t('Won {won}, lost {lost}, tied {tied}', { won, lost, tied: last.length - won - lost });
  const found = Object.keys(METRICS).map((key) => [key, trend(matches, key)]).filter(([, result]) => result);
  if (!found.length) return [el('p', { className: 'record' }, record), el('p', { className: 'hint' }, t('Too few matches to say how the player usually plays'))];
  const all = overall(found.map(([, result]) => changeOf(result)));
  return [
    el('p', { className: `form-word ${all}` }, t(OVERALL[all])),
    el('p', { className: 'record' }, record),
    el('div', { className: 'form' }, ...found.map(([key, result]) => el('div', { className: 'tile' },
      el('header', {}, el('h4', {}, t(METRICS[key].name)), el('b', { className: `change ${changeOf(result)}` }, t(CHANGE[changeOf(result)]))),
      el('p', { className: 'hint' }, t(ABOUT[key])),
      scale(result),
      el('p', { className: 'form-values' }, el('span', {}, `${t('Now')} `, el('b', {}, FORMAT[key](result.last))),
        el('span', {}, `${t('Usually')} `, el('b', {}, FORMAT[key](result.before))))))),
  ];
}

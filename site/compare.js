import { number, t } from './i18n.js';
import { credit } from './leetify.js';
import { el, note, panel, ring, row, table, tile } from './ui.js';

const percent = (value) => `${number(value * 100, 1, 1)}%`;
const plain = (digits) => (value) => number(value, digits, digits);
const ratio = (part, whole) => (player) => (player[whole] ? player[part] / player[whole] : null);
const share = (key) => [(player) => player[key] ?? null, percent];
const LOWER = true; // a smaller value is better

// Name: [value of one player in one match, how to write it, is lower better]
const STATS = {
  Aim: {
    'Time to damage': [(player) => player.reaction_time || null, (value) => t('{value} ms', { value: Math.round(value * 1000) }), LOWER],
    Preaim: [(player) => player.preaim || null, (value) => `${number(value, 2, 2)}°`, LOWER],
    'Head accuracy': share('accuracy_head'),
    'Accuracy, enemy spotted': share('accuracy_enemy_spotted'),
    'Accuracy, all shots': share('accuracy'),
    'Spray accuracy': share('spray_accuracy'),
    'Counter-strafing': share('counter_strafing_shots_good_ratio'),
  },
  Kills: {
    'K/D': [ratio('total_kills', 'total_deaths'), plain(2)],
    'Headshot kills': [ratio('total_hs_kills', 'total_kills'), percent],
    ADR: [(player) => player.dpr ?? null, plain(1)],
    'Rounds survived': share('rounds_survived_percentage'),
  },
  Trades: {
    'Trade chances per round': [(player) => player.trade_kill_opportunities_per_round ?? null, plain(2)],
    'Trade kills': share('trade_kills_success_percentage'),
    'Traded deaths': share('traded_deaths_success_percentage'),
  },
  Utility: {
    'Enemies flashed': [(player) => player.flashbang_hit_foe ?? null, plain(1)],
    'HE damage to enemies': [(player) => player.he_foes_damage_avg ?? null, plain(1)],
  },
};

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** The player against everyone else in the same matches: { own, others, beaten }, null without data. */
export function compareStat(matches, steamid, read, lowerIsBetter) {
  const own = [];
  const others = [];
  const beaten = [];
  for (const { stats } of matches) {
    const me = stats.find((player) => player.steam64_id === steamid);
    const mine = me ? read(me) : null;
    const rest = stats.filter((player) => player !== me).map(read).filter((value) => value !== null);
    if (mine === null || !rest.length) continue;
    own.push(mine);
    others.push(...rest);
    beaten.push(rest.filter((value) => (lowerIsBetter ? mine < value : mine > value)).length / rest.length);
  }
  return own.length ? { own: mean(own), others: mean(others), beaten: mean(beaten) } : null;
}

export function compareView({ lobby }, steamid) {
  if (lobby === null) return [note(t('This player is not on Leetify, so there is nothing to compare.'))];
  const groups = Object.entries(STATS).map(([group, stats]) => [group, Object.entries(stats).flatMap(([name, [read, write, lower]]) => {
    const result = compareStat(lobby, steamid, read, lower);
    return result ? [{ ...result, name, write }] : [];
  })]).filter(([, stats]) => stats.length);
  if (!groups.length) return [note(t('Leetify has no details of the recent matches of this player.')), credit(steamid)];

  const beats = ({ beaten }) => `${Math.round(beaten * 100)}%`;
  const top = groups.flatMap(([, stats]) => stats).sort((a, b) => b.beaten - a.beaten).slice(0, 3);
  const names = ['Stat', 'Player', 'Others', 'Better than'].map((name) => t(name));
  const section = ([group, stats]) => el('section', { className: 'panel' }, el('p', { className: 'eyebrow' }, 'Leetify'), el('h3', {}, t(group)),
    table(t(group), names, stats.map(({ name, own, others, beaten, write }) => row(names, [
      el('td', {}, name), el('td', {}, el('b', {}, write(own))), el('td', {}, write(others)),
      el('td', {}, ring(beaten * 100), beats({ beaten }))])), 'compare'));
  return [
    panel('Leetify', t('Top stats'), ...top.map((stat) => tile(stat.name, stat.write(stat.own), {
      note: t('Others {value}. Better than {percent}', { value: stat.write(stat.others), percent: beats(stat) }), circle: ring(stat.beaten * 100, beats(stat)) }))),
    ...groups.map(section),
    note(t('Averages of the last {matches}. Others are the players of the same matches. A few matches vary a lot.',
      { matches: lobby.length === 1 ? 'match' : `${lobby.length} matches`, count: lobby.length })),
    credit(steamid),
  ];
}

import { EVIDENCE, gather, known, loader, loadPlayer } from './api.js';
import { remember } from './history.js';
import { number, t, tError } from './i18n.js';
import { assess } from './score.js';
import { accountAge, avatar, el, note, plural, row, table, VERDICTS } from './ui.js';

const AT_ONCE = 3; // Faceit and Leetify refuse too many requests in a moment
const shown = (value) => (value === null || value === undefined ? '–' : number(value));

/**
 * Several players in one table, the most suspicious first.
 * `played` tells by SteamID what they did in a match: { name, team, text, kd, adr }.
 */
export function teamView(ids, { title = plural(ids.length, 'player'), played } = {}) {
  const NAMES = ['Player', 'Verdict and main reason', ...(played ? ['Team', 'This match'] : []),
    'Steam account', 'Hours', 'Faceit', 'Premier', 'Bans', 'Accused by'].map((name) => t(name));
  const judge = ({ id, player, answers }) => assess({ ...player, ...known(answers), match: played?.get(id) });
  const box = el('div', { className: 'panels' });
  const players = ids.map((id) => ({ id, answers: {}, state: t('Waiting…') }));

  function playerRow(entry) {
    const { id, player, answers, state } = entry;
    const game = played?.get(id);
    if (!player) return row(NAMES, [el('td', { className: 'lead' }, game?.name ?? id), el('td', { className: 'wide', colSpan: NAMES.length - 1 }, state)]);
    const { steam, faceit, comments } = player;
    const { verdict, reasons } = judge(entry);
    const bans = steam ? steam.vacBans + steam.gameBans : null;
    const main = reasons.filter((reason) => reason.points > 0).sort((a, b) => b.points - a.points)[0];
    const { leetify } = known(answers);
    return row(NAMES, [
      el('td', { className: 'lead' }, el('span', { className: 'mate' }, ...avatar(steam?.avatar, 28),
        el('a', { href: `?player=${player.steamid}`, target: '_blank' }, steam?.name ?? faceit?.nickname ?? id))),
      el('td', { className: 'wide' }, el('b', { className: 'result' }, t(VERDICTS[verdict])), ...(main ? [el('br'), main.text] : []), ...(state ? [el('br'), el('small', {}, state)] : [])),
      ...(game ? [el('td', {}, game.team), el('td', { className: 'line-cell' }, game.text)] : []),
      el('td', {}, accountAge(steam?.created, player.steamid)),
      el('td', {}, steam?.hours ? shown(steam.hours) : t('Hidden')),
      el('td', {}, faceit?.level ? `${faceit.level}, K/D ${shown(faceit.kd)}` : '–'),
      el('td', {}, shown(leetify?.ranks?.premier)),
      el('td', {}, shown(bans)),
      el('td', {}, comments ? plural(comments.authors, 'person') : '–')], verdict);
  }

  function draw() {
    const rank = (entry) => {
      if (!entry.player) return -2;
      const { score, verdict } = judge(entry);
      return verdict === 'unknown' ? -1 : score;
    };
    box.replaceChildren(el('section', { className: 'panel' }, el('h2', {}, title),
      table(title, NAMES, players.toSorted((a, b) => rank(b) - rank(a)).map(playerRow))),
    note(t('A click on a name opens the full check in a new tab.')));
  }

  async function check(entry) {
    entry.state = t('Checking…');
    draw();
    try {
      entry.player = await loadPlayer(entry.id);
      entry.state = t('Checking Leetify and friends…');
      draw();
      await gather(loader(entry.player.steamid), entry.answers, EVIDENCE, () => {});
      const failed = Object.values(entry.answers).filter((answer) => answer instanceof Error).map((error) => error.message);
      entry.state = [...new Set([...entry.player.errors, ...failed])].map(tError).join(', ');
      remember(entry.player, judge(entry));
    } catch (error) {
      entry.state = tError(error.message);
    }
    draw();
  }

  const queue = [...players];
  const work = async () => {
    while (queue.length) await check(queue.shift());
  };
  draw();
  for (let i = 0; i < AT_ONCE; i += 1) work();
  return box;
}

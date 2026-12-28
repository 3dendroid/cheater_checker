import { EVIDENCE, gather, known, loader, loadPlayer } from './api.js';
import { remember } from './history.js';
import { assess } from './score.js';
import { age, avatar, el, note, plural, VERDICTS } from './ui.js';

const AT_ONCE = 3; // Faceit and Leetify refuse too many requests in a moment
const number = (value) => (value === null || value === undefined ? '–' : value.toLocaleString('en', { maximumFractionDigits: 2 }));

/** Several players in one table, the most suspicious first. */
export function teamView(ids) {
  const box = el('div', { className: 'panels' });
  const players = ids.map((id) => ({ id, answers: {}, state: 'Waiting…' }));

  function row({ id, player, answers, state }) {
    if (!player) return el('tr', {}, el('td', {}, '…'), el('td', {}, id), el('td', { colSpan: 7 }, state));
    const { steam, faceit, comments } = player;
    const { score, verdict, reasons } = assess({ ...player, ...known(answers) });
    const unknown = verdict === 'unknown';
    const bans = steam ? steam.vacBans + steam.gameBans : null;
    const main = reasons.filter((reason) => reason.points > 0).sort((a, b) => b.points - a.points)[0];
    const { leetify } = known(answers);
    return el('tr', { className: verdict },
      el('td', {}, el('b', { className: 'result' }, unknown ? '?' : score)),
      el('td', {}, el('span', { className: 'mate' }, ...avatar(steam?.avatar, 28),
        el('a', { href: `?player=${player.steamid}`, target: '_blank' }, steam?.name ?? faceit?.nickname ?? id))),
      el('td', { className: 'wide' }, el('b', {}, VERDICTS[verdict]), ...(main ? [el('br'), main.text] : []), ...(state ? [el('br'), el('small', {}, state)] : [])),
      el('td', {}, steam?.created ? age(steam.created) : 'Hidden'),
      el('td', {}, steam?.hours ? number(steam.hours) : 'Hidden'),
      el('td', {}, faceit?.level ? `${faceit.level}, K/D ${number(faceit.kd)}` : '–'),
      el('td', {}, number(leetify?.ranks?.premier)),
      el('td', {}, number(bans)),
      el('td', {}, comments ? plural(comments.authors, 'person').replace('persons', 'people') : '–'));
  }

  function draw() {
    const rank = ({ player, answers }) => {
      if (!player) return -2;
      const { score, verdict } = assess({ ...player, ...known(answers) });
      return verdict === 'unknown' ? -1 : score;
    };
    box.replaceChildren(el('section', { className: 'panel' }, el('h3', {}, plural(players.length, 'player')),
      el('div', { className: 'scroll' }, el('table', {},
        el('thead', {}, el('tr', {}, ...['Score', 'Player', 'Verdict and main reason', 'Steam account', 'Hours', 'Faceit', 'Premier', 'Bans', 'Accused by']
          .map((title) => el('th', { scope: 'col' }, title)))),
        el('tbody', {}, ...players.toSorted((a, b) => rank(b) - rank(a)).map(row))))),
    note('A click on a name opens the full check in a new tab.'));
  }

  async function check(entry) {
    entry.state = 'Checking…';
    draw();
    try {
      entry.player = await loadPlayer(entry.id);
      entry.state = 'Checking Leetify and friends…';
      draw();
      await gather(loader(entry.player.steamid), entry.answers, EVIDENCE, () => {});
      const failed = Object.values(entry.answers).filter((answer) => answer instanceof Error).map((error) => error.message);
      entry.state = [...new Set([...entry.player.errors, ...failed])].join(', ');
      remember(entry.player, assess({ ...entry.player, ...known(entry.answers) }));
    } catch (error) {
      entry.state = error.message;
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

import { loadBans } from './api.js';
import { date, el, plural, VERDICTS } from './ui.js';

const KEY = 'checked-players';
const LIMIT = 100; // as many as one request about bans takes

/** Players checked in this browser, the latest first. */
function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? [];
  } catch {
    return [];
  }
}

function write(players) {
  try {
    localStorage.setItem(KEY, JSON.stringify(players.slice(0, LIMIT)));
  } catch {
    // Storage is full or forbidden: checking still works, only the history does not.
  }
}

const bansOf = (steam) => (steam ? steam.vacBans + steam.gameBans : null);

/** `bans` stays as it was at the first check, to notice a later ban. */
export function remember({ steamid, steam, faceit }, { score, verdict }) {
  const players = read();
  const before = players.find((player) => player.steamid === steamid);
  write([{ steamid, name: steam?.name ?? faceit?.nickname ?? steamid, score, verdict, time: Date.now(),
    bans: before?.bans ?? bansOf(steam), note: before?.note ?? '' }, ...players.filter((player) => player !== before)]);
}

export const noteOf = (steamid) => read().find((player) => player.steamid === steamid)?.note ?? '';
export const setNote = (steamid, note) =>
  write(read().map((player) => (player.steamid === steamid ? { ...player, note } : player)));

/** `before` is null when Steam did not answer at the first check, then it is not known when the ban came. */
export const newlyBanned = (before, now) => before !== null && bansOf(now) > before;

export function historyView() {
  const box = el('div', { className: 'panels' });
  let bans = null;
  let failed = '';

  function status({ steamid, bans: before }) {
    const now = bans?.[steamid];
    if (!now) return '–';
    if (newlyBanned(before, now)) return el('b', { className: 'tag bad' }, `Banned ${plural(now.daysSinceLastBan, 'day')} ago`);
    return bansOf(now) ? 'Already had a ban' : 'No ban';
  }

  function draw() {
    const players = read();
    if (!players.length) {
      box.replaceChildren();
      return;
    }
    const change = (list) => {
      write(list);
      draw();
    };
    const rows = players.map((player) => {
      const { steamid, name, score, verdict, time, note } = player;
      const input = el('input', { value: note, placeholder: 'Add a note', ariaLabel: `Note about ${name}`, maxLength: 200 });
      input.addEventListener('change', () => setNote(steamid, input.value.trim()));
      const remove = el('button', { type: 'button', className: 'plain', ariaLabel: `Remove ${name}` }, '×');
      remove.addEventListener('click', () => change(read().filter((one) => one.steamid !== steamid)));
      return el('tr', { className: verdict }, el('td', {}, el('b', { className: 'result' }, verdict === 'unknown' ? '?' : score)),
        el('td', {}, el('a', { href: `?player=${steamid}` }, name)), el('td', {}, VERDICTS[verdict]),
        el('td', {}, status(player)), el('td', {}, date(time)), el('td', { className: 'wide' }, input), el('td', {}, remove));
    });
    const clear = el('button', { type: 'button' }, 'Clear history');
    clear.addEventListener('click', () => {
      if (confirm('Remove all checked players and notes from this browser?')) change([]);
    });
    const banned = players.filter((player) => bans?.[player.steamid] && newlyBanned(player.bans, bans[player.steamid])).length;
    box.replaceChildren(el('section', { className: 'panel' }, el('h3', {}, 'Checked players'),
      ...(banned ? [el('p', { className: 'found bad' }, `${plural(banned, 'player')} banned after your check`)] : []),
      el('div', { className: 'scroll' }, el('table', {},
        el('thead', {}, el('tr', {}, ...['Score', 'Player', 'Verdict', 'Ban since then', 'Checked', 'Note', ''].map((title) => el('th', { scope: 'col' }, title)))),
        el('tbody', {}, ...rows)))),
    el('div', { className: 'panel note more' }, el('span', {}, `${failed ? `${failed} ` : ''}The history and notes are stored only in this browser.`), clear));
  }

  draw();
  const players = read();
  if (players.length) {
    loadBans(players.map((player) => player.steamid)).then((answer) => {
      bans = answer;
    }, (error) => {
      failed = `Bans: ${error.message}`;
    }).then(draw);
  }
  return box;
}

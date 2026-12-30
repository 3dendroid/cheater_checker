import { load, loadMatch, loadPlayer } from './api.js';
import { date, number, t, tError } from './i18n.js';
import { credit } from './leetify.js';
import { parsePlayers } from './parse.js';
import { teamView } from './team.js';
import { el, mapName } from './ui.js';

const KEY = 'my-steamid';

/** `me` is the player who looks at the match, may be null. */
export const matchLink = (id, me) => `?match=${encodeURIComponent(id)}${me ? `&me=${me}` : ''}`;

/** All ten players of a match with what they did in it. */
export async function matchView(id, me) {
  const match = await loadMatch(id);
  if (!match) throw new Error('Leetify does not know this match.');
  const own = match.stats.find((player) => player.steam64_id === me);
  const teamOf = (player) => {
    if (!own) return t('Team {number}', { number: player.initial_team_number === match.stats[0].initial_team_number ? 1 : 2 });
    if (player === own) return t('You');
    return player.initial_team_number === own.initial_team_number ? t('Your team') : t('Opponent');
  };
  const played = new Map(match.stats.map((player) => [player.steam64_id, {
    name: player.name,
    team: teamOf(player),
    kd: player.total_kills / Math.max(1, player.total_deaths),
    adr: player.dpr ?? 0,
    text: [`K/D ${player.total_kills}/${player.total_deaths}`, `ADR ${number(player.dpr ?? 0, 0)}`,
      ...(player.total_kills ? [`HS ${number((player.total_hs_kills / player.total_kills) * 100, 0)}%`] : [])].join(', '),
  }]));
  const score = own ? `${own.rounds_won} – ${own.rounds_lost}` : match.team_scores.map((team) => team.score).join(' – ');
  const title = `${mapName(match.map_name)}, ${score}, ${date(match.finished_at)}`;
  return el('div', { className: 'panels' }, teamView([...played.keys()], { title, played }), credit(own ? me : match.stats[0].steam64_id));
}

async function lastMatch(text) {
  const [id] = parsePlayers(text);
  if (!id) throw new Error('This is not a SteamID');
  const steamid = /^7656119\d{10}$/.test(id) ? id : (await loadPlayer(id)).steamid;
  const profile = await load(steamid, 'leetify');
  if (!profile) throw new Error('This player is not on Leetify, so the matches are unknown.');
  if (!profile.recent_matches?.length) throw new Error('Leetify has no recent CS2 matches of this player.');
  return { steamid, match: profile.recent_matches[0].id };
}

function saved() {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

/** Asks for the SteamID once and opens the check of the last match. */
export function lastMatchForm() {
  const input = el('input', { name: 'me', value: saved(), required: true, ariaLabel: t('Your SteamID or profile link'),
    placeholder: t('Your SteamID or profile link'), autocomplete: 'off', spellcheck: false });
  const button = el('button', { type: 'submit' }, t('Check my last match'));
  const text = el('p', { className: 'hint', role: 'status' }, t('Checks all 10 players, also those without a rating. You have to be on Leetify, and a match appears there some time after it ends.'));
  const form = el('form', { className: 'last' }, input, button);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    text.textContent = t('Checking…');
    try {
      const { steamid, match } = await lastMatch(input.value);
      try {
        localStorage.setItem(KEY, steamid);
      } catch {
        // Storage is forbidden: the field is empty the next time.
      }
      location.assign(matchLink(match, steamid));
    } catch (error) {
      text.textContent = tError(error.message);
      button.disabled = false;
    }
  });
  return el('section', { className: 'panel' }, el('h2', {}, t('My last match')), form, text);
}

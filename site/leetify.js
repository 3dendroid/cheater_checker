import { date, el, mapImage, mapName, note, panel, ring, tile } from './ui.js';

// Leetify's own names. Its rules ask to keep them, not to rescale the values and to credit the source.
const RATINGS = { aim: 'Aim', positioning: 'Positioning', utility: 'Utility' }; // 0 to 100
const SIGNED_RATINGS = { clutch: 'Clutching', opening: 'Opening duels', ct_leetify: 'CT rating', t_leetify: 'T rating' };
const STATS = {
  'Aim and movement': {
    preaim: ['Preaim', '°'],
    reaction_time_ms: ['Time to Damage', ' ms'],
    accuracy_head: ['Head Accuracy', '%'],
    accuracy_enemy_spotted: ['Accuracy, enemy spotted', '%'],
    spray_accuracy: ['Spray Accuracy', '%'],
    counter_strafing_good_shots_ratio: ['Counter-Strafing', '%'],
  },
  'Duels and trades': {
    ct_opening_duel_success_percentage: ['CT opening duels won', '%'],
    t_opening_duel_success_percentage: ['T opening duels won', '%'],
    ct_opening_aggression_success_rate: ['CT opening aggression', '%'],
    t_opening_aggression_success_rate: ['T opening aggression', '%'],
    trade_kills_success_percentage: ['Trade kills', '%'],
    traded_deaths_success_percentage: ['Traded deaths', '%'],
    trade_kill_opportunities_per_round: ['Trade chances per round', ''],
  },
  Utility: {
    flashbang_thrown: ['Flashbangs thrown', ''],
    flashbang_hit_foe_per_flashbang: ['Enemies per flashbang', ''],
    flashbang_hit_friend_per_flashbang: ['Teammates per flashbang', ''],
    flashbang_hit_foe_avg_duration: ['Blind time', ' s'],
    flashbang_leading_to_kill: ['Flashes leading to a kill', ''],
    he_foes_damage_avg: ['HE damage to enemies', ''],
    he_friends_damage_avg: ['HE damage to teammates', ''],
    utility_on_death_avg: ['Unused utility on death', '$', true],
  },
};
const SKILL_GROUPS = ['', 'Silver I', 'Silver II', 'Silver III', 'Silver IV', 'Silver Elite', 'Silver Elite Master',
  'Gold Nova I', 'Gold Nova II', 'Gold Nova III', 'Gold Nova Master', 'Master Guardian I', 'Master Guardian II',
  'Master Guardian Elite', 'Distinguished Master Guardian', 'Legendary Eagle', 'Legendary Eagle Master',
  'Supreme Master First Class', 'The Global Elite'];

const short = (value) => value.toLocaleString('en', { maximumFractionDigits: 2 });
export const signed = (value) => `${value < 0 ? '−' : '+'}${Math.abs(value * 100).toFixed(2)}`;
const has = (value) => value !== null && value !== undefined;

function rankBadge(rank) {
  const name = SKILL_GROUPS[rank] ?? `Rank ${rank}`;
  const image = SKILL_GROUPS[rank] ? [el('img', { src: `img/ranks/${rank}.webp`, alt: '', width: 80, height: 32, loading: 'lazy' })] : [];
  return el('p', { className: 'rank' }, ...image, name);
}

export function credit(steamid) {
  return el('p', { className: 'panel note' }, 'Data Provided by Leetify. ',
    el('a', { href: `https://leetify.com/app/profile/${steamid}`, target: '_blank', rel: 'noopener' }, 'View on Leetify'));
}

export function leetifyPanels(profile, steamid) {
  if (profile === null) return [note('This player is not on Leetify, so there are no aim stats.')];
  if (profile.privacy_mode && profile.privacy_mode !== 'public') return [note('The Leetify profile is private.')];
  const { ranks = {}, rating = {}, stats = {}, bans = [] } = profile;

  const overview = [];
  if (ranks.premier) overview.push(tile('Premier', short(ranks.premier), { note: 'CS Rating' }));
  if (ranks.wingman) overview.push(el('div', { className: 'tile' }, el('h4', {}, 'Wingman'), rankBadge(ranks.wingman)));
  if (has(profile.total_matches)) {
    overview.push(tile('Matches', short(profile.total_matches),
      { note: profile.first_match_date ? `Since ${date(profile.first_match_date)}` : '' }));
  }
  if (has(profile.winrate)) overview.push(tile('Win rate', `${short(profile.winrate * 100)}%`, { note: 'Recent matches', circle: ring(profile.winrate * 100) }));
  for (const [key, name] of Object.entries(RATINGS)) if (has(rating[key])) overview.push(tile(name, short(rating[key]), { note: 'Out of 100', circle: ring(rating[key]) }));
  for (const [key, name] of Object.entries(SIGNED_RATINGS)) if (has(rating[key])) overview.push(tile(name, signed(rating[key]), { note: '0 is average' }));

  const groups = Object.entries(STATS).map(([group, names]) => [group, Object.entries(names)
    .filter(([key]) => has(stats[key]))
    .map(([key, [name, unit, before]]) => tile(name, before ? `${unit}${short(stats[key])}` : `${short(stats[key])}${unit}`))]);
  return [
    ...bans.map((ban) => el('p', { className: 'panel note bad' },
      `Banned on ${ban.platform}${ban.banned_since ? ` since ${date(ban.banned_since)}` : ''}`)),
    ...[['Ratings', overview], ...groups].filter(([, tiles]) => tiles.length).map(([title, tiles]) => panel('Leetify', title, ...tiles)),
    credit(steamid),
  ];
}

export function competitiveRanks(profile) {
  const ranked = (profile?.ranks?.competitive ?? []).filter((map) => map.rank).sort((a, b) => b.rank - a.rank);
  if (!ranked.length) return [];
  return [panel('Leetify', 'Competitive ranks', ...ranked.map(({ map_name: map, rank }) =>
    el('div', { className: 'tile stat' }, mapImage(map), el('h4', {}, mapName(map)), rankBadge(rank))))];
}

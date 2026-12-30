import { estimateCreated } from './created.js';
import { t } from './i18n.js';

const DAY = 24 * 60 * 60 * 1000;
const YEAR = 365;
export const MIN_MATCHES = 20;
export const WARN_FROM = 30;
export const BAD_FROM = 60;
const HIGH_PREMIER = 20000;
const STRONG_AIM = 85;

const daysSince = (time, now) => (time ? (now - time) / DAY : null);
// Hidden values are null, and `null < 90` is true in JavaScript.
const has = (value) => value !== null && value !== undefined;
const under = (value, limit) => has(value) && value < limit;
const atLeast = (value, limit) => has(value) && value >= limit;

/** What Leetify tells about each match, `better` is the sign of an improvement. */
export const METRICS = {
  leetify_rating: { name: 'Leetify Rating', better: 1 },
  accuracy_head: { name: 'Hits to the head', better: 1 },
  reaction_time_ms: { name: 'Time to damage', better: -1 },
  preaim: { name: 'Preaim', better: -1 },
};
export const LAST = 10;
const MIN_OLDER = 20;
export const JUMP = 2.5; // standard errors, ordinary players stay under it

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
/** 0 is a rating of an average match, but means "nothing measured" in the other metrics. */
export const measured = (matches, key) => matches.filter((match) => has(match[key]) && (key === 'leetify_rating' || match[key] > 0));

/** The last matches against the older ones, `matches` start with the newest. Null when there are too few. */
export function trend(matches, key) {
  const values = measured(matches, key).map((match) => match[key]);
  const older = values.slice(LAST);
  if (older.length < MIN_OLDER) return null;
  const last = mean(values.slice(0, LAST));
  const before = mean(older);
  const spread = Math.sqrt(mean(older.map((value) => (value - before) ** 2)));
  const errors = ((last - before) * METRICS[key].better) / (spread / Math.sqrt(LAST));
  // One standard error is an ordinary difference between two sets of matches.
  return { last, before, errors, jump: errors >= JUMP, change: errors >= 1 ? 'better' : errors <= -1 ? 'worse' : 'same' };
}

/** Two or more whole years without a service medal that ended this year or the last one: the account was left, and maybe sold. */
function longBreak(years, now) {
  const thisYear = new Date(now).getUTCFullYear();
  const all = [...years, thisYear];
  const end = all.findLastIndex((year, i) => i && year - all[i - 1] > 2);
  return end > 0 && all[end] >= thisYear - 1 ? { from: all[end - 1], to: all[end] } : null;
}

/**
 * Verdict (ok, warn, bad or unknown), score 0-100 and the reasons with their points.
 * `match` is { kd, adr } of one match, when the player is checked as a part of it.
 * `leetify`, `friends`, `mates` (bans of recent teammates) and `medals` come later than the rest and may be missing.
 */
export function assess({ steamid, steam, faceit, comments, leetify, friends, mates, medals, match }, now = Date.now()) {
  const reasons = [];
  const add = (points, text) => reasons.push({ points, text });

  const hours = steam?.hours ?? null;
  const age = daysSince(steam?.created ?? (steam && steamid ? estimateCreated(steamid, now) : null), now);
  const hides = steam ? steam.private || hours === null : false; // a public profile can still hide the hours
  const stats = faceit?.matches >= MIN_MATCHES ? faceit : null;
  const profile = leetify?.total_matches >= MIN_MATCHES ? leetify : null;
  const premier = profile?.ranks?.premier;
  const aim = profile?.rating?.aim;
  const strongOnFaceit = stats !== null
    && (atLeast(stats.kd, 1.5) || (atLeast(stats.kd, 1.3) && atLeast(stats.winrate, 60)) || atLeast(stats.elo, 2001));
  const strong = strongOnFaceit || atLeast(premier, HIGH_PREMIER) || atLeast(aim, STRONG_AIM);

  if (steam?.vacBans || steam?.gameBans) add(30, t('VAC or game ban'));
  if (faceit?.bans?.some((ban) => /cheat|smurf/i.test(ban.reason))) add(40, t('Faceit ban for cheating or smurfing'));
  if (comments?.authors >= 10) add(30, t('{count} people wrote about cheats in the comments', { count: comments.authors }));
  // Each of these is enough for "Questionable", an old account and many hours do not outweigh it.
  let serious = reasons.some((reason) => reason.points >= 30);
  if (comments?.authors >= 5 && comments.authors < 10) add(15, t('{count} people wrote about cheats in the comments', { count: comments.authors }));

  if (under(age, 90)) add(5, t('Steam account is under 3 months old'));
  if (strong && under(age, 90)) add(25, t('Strong play on a brand new Steam account'));
  else if (strong && under(age, YEAR)) add(15, t('Strong play on a Steam account under a year old'));
  if (hides && under(age, 2 * YEAR)) {
    if (strong) add(30, t('Strong play on a Steam account under 2 years old that hides its data'));
    else {
      add(10, t('Steam account under 2 years old hides its data'));
      if (match?.kd >= 2 && match.adr >= 110) add(20, t('Such an account played this match outstandingly'));
    }
  }
  if (strongOnFaceit && under(daysSince(faceit.created, now), 90)) add(10, t('Strong play on a new Faceit account'));
  const rank = stats?.level >= 8 ? 'High Faceit level' : atLeast(premier, HIGH_PREMIER) ? 'High Premier rating' : null;
  if (rank && under(hours, 200)) add(20, t(`${rank} with under {hours} hours in CS2`, { hours: 200 }));
  else if (rank && under(hours, 500)) add(10, t(`${rank} with under {hours} hours in CS2`, { hours: 500 }));
  if (atLeast(stats?.kd, 1.8)) add(10, t('K/D far above average'));
  else if (atLeast(stats?.kd, 1.5)) add(5, t('K/D above average'));
  if (atLeast(stats?.winrate, 65)) add(5, t('Very high win rate'));
  if (atLeast(stats?.hs, 65)) add(5, t('Very high headshot percentage'));
  const reaction = profile?.stats?.reaction_time_ms;
  if (atLeast(aim, 95) || (reaction > 0 && reaction < 400)) add(10, t('Aim far above average on Leetify'));

  const pause = medals && longBreak(medals.years, now);
  if (pause && strong) add(15, t('Strong play after a break: no service medals between {from} and {to}', { from: String(pause.from), to: String(pause.to) }));

  const jumps = Object.keys(METRICS).filter((key) => trend(leetify?.recent_matches ?? [], key)?.jump);
  if (jumps.length >= 2) {
    add(15, t('Suddenly better in the last {count} matches: {names}', { count: LAST, names: jumps.map((key) => t(METRICS[key].name)).join(', ') }));
    serious = true; // an old account says nothing about who plays on it now
  }

  const banned = (list) => (list ?? []).filter((one) => one.vacBans || one.gameBans);
  const lastYear = (list) => banned(list).filter((one) => one.daysSinceLastBan < YEAR).length;
  const matesBanned = lastYear(mates);
  if (matesBanned) add(matesBanned > 1 ? 10 : 5, t(`{count} recent ${matesBanned > 1 ? 'teammates' : 'teammate'} banned in the last year`, { count: matesBanned }));
  if (friends?.length >= 10) {
    const share = banned(friends).length / friends.length;
    if (share >= 0.3) add(5, t('{share}% of friends have a ban', { share: Math.round(share * 100) }));
    else if (lastYear(friends) >= 3 && lastYear(friends) / friends.length >= 0.05) add(5, t('{count} friends banned in the last year', { count: lastYear(friends) }));
  }

  let trusted = false;
  if (!serious) {
    if (!steam?.private && atLeast(age, 5 * YEAR)) add(-15, t('Steam account is over 5 years old'));
    if (atLeast(hours, 2000)) add(-20, t('Over 2,000 hours in CS2'));
    if (medals?.years.length >= 5 && !pause) add(-10, t('Service medals for 5 or more years'));
    trusted = reasons.some((reason) => reason.points < 0);
  }

  const total = reasons.reduce((sum, reason) => sum + reason.points, 0);
  const score = Math.min(100, Math.max(0, total));
  const enoughData = (stats !== null || profile !== null) && (age !== null || hours !== null);
  let verdict = 'ok';
  if (score >= BAD_FROM) verdict = 'bad';
  else if (score >= WARN_FROM) verdict = 'warn';
  else if (!enoughData && !trusted) verdict = 'unknown';
  return { verdict, score, reasons };
}

const DAY = 24 * 60 * 60 * 1000;
const YEAR = 365;
export const MIN_MATCHES = 20;
export const WARN_FROM = 30;
export const BAD_FROM = 60;

const daysSince = (time, now) => (time ? (now - time) / DAY : null);
// Hidden values are null, and `null < 90` is true in JavaScript.
const under = (value, limit) => value !== null && value < limit;
const atLeast = (value, limit) => value !== null && value >= limit;

/** Verdict (ok, warn, bad or unknown), score 0-100 and the reasons with their points. */
export function assess({ steam, faceit, comments }, now = Date.now()) {
  const reasons = [];
  const add = (points, text) => reasons.push({ points, text });

  const age = daysSince(steam?.created, now);
  const hours = steam?.hours ?? null;
  const stats = faceit?.matches >= MIN_MATCHES ? faceit : null;
  const strong = stats !== null
    && (atLeast(stats.kd, 1.5) || (atLeast(stats.kd, 1.3) && atLeast(stats.winrate, 60)) || atLeast(stats.elo, 2001));

  if (steam?.vacBans || steam?.gameBans) add(30, 'VAC or game ban');
  if (faceit?.bans?.some((ban) => /cheat|smurf/i.test(ban.reason))) add(40, 'Faceit ban for cheating or smurfing');
  if (comments?.authors >= 10) add(30, `${comments.authors} people wrote about cheats in the comments`);
  // Each of these is enough for "Questionable", an old account and many hours do not outweigh it.
  const serious = reasons.some((reason) => reason.points >= 30);
  if (comments?.authors >= 5 && comments.authors < 10) add(15, `${comments.authors} people wrote about cheats in the comments`);

  if (under(age, 90)) add(5, 'Steam account is under 3 months old');
  if (strong && under(age, 90)) add(25, 'Strong play on a brand new Steam account');
  else if (strong && under(age, YEAR)) add(15, 'Strong play on a Steam account under a year old');
  if (strong && under(daysSince(faceit.created, now), 90)) add(10, 'Strong play on a new Faceit account');
  if (stats?.level >= 8 && under(hours, 200)) add(20, 'High Faceit level with under 200 hours in CS2');
  else if (stats?.level >= 8 && under(hours, 500)) add(10, 'High Faceit level with under 500 hours in CS2');
  if (atLeast(stats?.kd ?? null, 1.8)) add(10, 'K/D far above average');
  else if (atLeast(stats?.kd ?? null, 1.5)) add(5, 'K/D above average');
  if (atLeast(stats?.winrate ?? null, 65)) add(5, 'Very high win rate');
  if (atLeast(stats?.hs ?? null, 65)) add(5, 'Very high headshot percentage');

  let trusted = false;
  if (!serious) {
    if (atLeast(age, 5 * YEAR)) add(-15, 'Steam account is over 5 years old');
    if (atLeast(hours, 2000)) add(-20, 'Over 2,000 hours in CS2');
    trusted = reasons.some((reason) => reason.points < 0);
  }

  const total = reasons.reduce((sum, reason) => sum + reason.points, 0);
  const score = Math.min(100, Math.max(0, total));
  const enoughData = stats !== null && (age !== null || hours !== null);
  let verdict = 'ok';
  if (score >= BAD_FROM) verdict = 'bad';
  else if (score >= WARN_FROM) verdict = 'warn';
  else if (!enoughData && !trusted) verdict = 'unknown';
  return { verdict, score, reasons };
}

const DAY = 24 * 60 * 60 * 1000;
const YEAR = 365;
const MIN_MATCHES = 20;

const daysSince = (time, now) => (time ? (now - time) / DAY : null);
// Hidden values are null, and `null < 90` is true in JavaScript.
const under = (value, limit) => value !== null && value < limit;
const atLeast = (value, limit) => value !== null && value >= limit;

/** Verdict (ok, warn, bad or unknown), score 0-100 and the reasons with their points. */
export function assess({ steam, faceit }, now = Date.now()) {
  const reasons = [];
  const add = (points, text) => reasons.push({ points, text });

  const age = daysSince(steam?.created, now);
  const hours = steam?.hours ?? null;
  const stats = faceit?.matches >= MIN_MATCHES ? faceit : null;
  const strong = stats !== null
    && (atLeast(stats.kd, 1.5) || (atLeast(stats.kd, 1.3) && atLeast(stats.winrate, 60)) || atLeast(stats.elo, 2001));

  if (steam?.vacBans || steam?.gameBans) {
    if (steam.daysSinceLastBan < 3 * YEAR) add(30, 'Бан VAC или игровой бан за последние 3 года');
    else add(15, 'Старый бан VAC или игровой бан');
  }
  if (faceit?.bans.some((ban) => /cheat|smurf/i.test(ban.reason))) add(40, 'Бан на Faceit за читы или смурфинг');
  const seriousBan = reasons.some((reason) => reason.points >= 30);

  if (under(age, 90)) add(5, 'Аккаунту Steam меньше 3 месяцев');
  if (strong && under(age, 90)) add(25, 'Сильная игра на совсем новом аккаунте Steam');
  else if (strong && under(age, YEAR)) add(15, 'Сильная игра, а аккаунту Steam меньше года');
  if (strong && under(daysSince(faceit.created, now), 90)) add(10, 'Сильная игра на новом аккаунте Faceit');
  if (stats?.level >= 8 && under(hours, 200)) add(20, 'Высокий уровень Faceit, а в CS2 меньше 200 часов');
  else if (stats?.level >= 8 && under(hours, 500)) add(10, 'Высокий уровень Faceit, а в CS2 меньше 500 часов');
  if (atLeast(stats?.kd ?? null, 1.8)) add(10, 'K/D намного выше обычного');
  else if (atLeast(stats?.kd ?? null, 1.5)) add(5, 'K/D выше обычного');
  if (atLeast(stats?.winrate ?? null, 65)) add(5, 'Очень высокий винрейт');
  if (atLeast(stats?.hs ?? null, 65)) add(5, 'Очень высокий процент хедшотов');

  let trusted = false;
  if (!seriousBan) {
    if (atLeast(age, 5 * YEAR)) add(-15, 'Аккаунту Steam больше 5 лет');
    if (atLeast(hours, 2000)) add(-20, 'Больше 2000 часов в CS2');
    trusted = reasons.some((reason) => reason.points < 0);
  }

  const total = reasons.reduce((sum, reason) => sum + reason.points, 0);
  const score = Math.min(100, Math.max(0, total));
  const enoughData = stats !== null && (age !== null || hours !== null);
  let verdict = 'ok';
  if (score >= 60) verdict = 'bad';
  else if (score >= 30) verdict = 'warn';
  else if (!enoughData && !trusted) verdict = 'unknown';
  return { verdict, score, reasons };
}

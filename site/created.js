const BASE = 76561197960265728n;
const MILLION = 1000000;

// [accounts in millions, date], from the dates of public profiles in December 2026. Steam hands the numbers out in order.
const OLD = [[0, '2003-09-12'], [50, '2009-06-04'], [100, '2012-03-14'], [150, '2013-10-11'], [200, '2014-10-26'], [250, '2015-05-05'],
  [300, '2015-11-19'], [350, '2016-06-12'], [400, '2017-01-20'], [450, '2017-08-09'], [490, '2017-12-02'], [500, '2017-12-29']];
const LATER = [[840, '2017-12-29'], [850, '2018-01-31'], [900, '2018-09-20'], [950, '2019-02-11'], [1000, '2019-04-28'], [1050, '2019-12-15'],
  [1100, '2020-05-24'], [1150, '2020-11-26'], [1200, '2021-04-11'], [1250, '2021-09-29'], [1300, '2022-04-01'], [1350, '2022-06-02'],
  [1400, '2022-06-30'], [1450, '2022-10-15'], [1550, '2023-06-01'], [1600, '2023-10-09'], [1650, '2024-01-14'], [1700, '2024-03-30'],
  [1750, '2024-06-20'], [1800, '2024-08-17'], [1850, '2024-12-23'], [1900, '2025-05-28'], [1925, '2025-08-06']];
// Skipped at first, since September 2025 Steam fills this range from the top down.
const NEWEST = [[620, '2026-12-27'], [640, '2026-11-21'], [660, '2026-10-16'], [680, '2026-09-18'], [700, '2026-08-04'], [720, '2026-06-27'],
  [740, '2026-05-22'], [760, '2026-03-30'], [780, '2026-02-02'], [800, '2025-12-12'], [820, '2025-10-04'], [840, '2025-08-20']];

/** About when the account was made, by its number: Steam hides the date of a private profile, but not the number. */
export function estimateCreated(steamid, now = Date.now()) {
  const place = Number(BigInt(steamid) - BASE) / MILLION;
  if (place > 500 && place < NEWEST[0][0]) return now; // handed out after the table was made
  const table = place <= 500 ? OLD : place < 840 ? NEWEST : LATER;
  const next = table.findIndex(([from]) => from >= place);
  if (next === -1) return Date.parse(table.at(-1)[1]);
  if (next === 0) return Date.parse(table[0][1]);
  const [[from, start], [to, end]] = [table[next - 1], table[next]];
  return Date.parse(start) + ((place - from) / (to - from)) * (Date.parse(end) - Date.parse(start));
}

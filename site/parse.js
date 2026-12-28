const ID64_BASE = 76561197960265728n;
const ACCOUNTS = /STEAM_\d:([01]):(\d+)|U:1:(\d+)|(?<!\d)(7656119\d{10})(?!\d)|steamcommunity\.com\/id\/([\w-]+)/gi;
export const MAX_PLAYERS = 10;

/** SteamID64s and custom URL names from whatever was pasted, without repeats. Names without a link are separated by commas. */
export function parsePlayers(input) {
  const text = input.trim();
  const found = [...text.matchAll(ACCOUNTS)].map(([, odd, half, account, id64, name]) => {
    if (half) return String(ID64_BASE + BigInt(half) * 2n + BigInt(odd));
    return account ? String(ID64_BASE + BigInt(account)) : id64 ?? name;
  });
  if (!found.length && /^[\w-]{2,32}(\s*,\s*[\w-]{2,32})*$/.test(text)) found.push(...text.split(/\s*,\s*/));
  return [...new Set(found)].slice(0, MAX_PLAYERS);
}

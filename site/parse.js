const ID64_BASE = 76561197960265728n;

/** SteamID64 or custom URL name from whatever was pasted, null if it is neither. */
export function parsePlayer(input) {
  const text = input.trim();
  let match;
  if ((match = text.match(/STEAM_\d:([01]):(\d+)/i))) return String(ID64_BASE + BigInt(match[2]) * 2n + BigInt(match[1]));
  if ((match = text.match(/U:1:(\d+)/i))) return String(ID64_BASE + BigInt(match[1]));
  if ((match = text.match(/(?<!\d)7656119\d{10}(?!\d)/))) return match[0];
  if ((match = text.match(/steamcommunity\.com\/id\/([\w-]+)/i))) return match[1];
  return /^[\w-]{2,32}$/.test(text) ? text : null;
}

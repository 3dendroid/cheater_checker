# Cheater checker: design

**Why:** new accounts that play suspiciously well keep turning up in CS2 matches. During a match
Denis wants to copy a SteamID, paste it into a web page and see at once whether the player looks suspicious.

**Goals:** Steam age, hours and bans, the Faceit profile and its stats, and a verdict with its reasons, in Russian.

**Non-goals:** proving that someone cheats (a strong new account may be a smurf), history, accounts, demo analysis.

## Approaches

1. **GitHub Pages and a Cloudflare Worker (chosen).** The page is static. The worker holds the API keys.
2. A program on Denis's computer. Agreed first, then dropped: it has to be on the web.
3. GitHub Pages alone. Impossible: the Steam API does not answer pages of other sites, and the keys would be public.

## Parts

- `site/`: the page. `parse.js` reads the pasted text, `score.js` makes the verdict, `app.js` draws it.
- `worker/index.js`: `GET /?id=<SteamID64 or custom URL name>`, returns the player's data. One file, so that it can be
  pasted into the Cloudflare dashboard. It can only look up a player and only answers the page's own address.

## Rules

- Score 0-100: under 30 "не подозрительный", 30-59 "есть вопросы", 60 and more "подозрительный".
- Combinations give the points. A new account or a good K/D alone gives almost none.
- Faceit stats count from 20 matches.
- An old account and many hours lower the score, but never after a recent VAC or game ban or a cheating or smurfing
  ban on Faceit. Those give at least "есть вопросы".
- Hidden data is shown as "скрыто" and gives no points. Too little data gives "недостаточно данных".
- If Steam or Faceit fails, the rest is still shown with a note.

The thresholds are the builder's estimates, not measured on real cheaters. They are all in `score.js`.

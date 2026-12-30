# Cheater checker: design

**Why:** new accounts that play suspiciously well keep turning up in CS2 matches. During a match
Denis wants to copy a SteamID, paste it into a web page and see at once whether the player looks suspicious.

**Goals:** Steam age, hours and bans, the Faceit profile and its stats, and a verdict with its reasons, in English and Russian.

**Non-goals:** proving that someone cheats (a strong new account may be a smurf), saved history, accounts, demo analysis.

## Approaches

1. **GitHub Pages and a Cloudflare Worker (chosen).** The page is static. The worker holds the API keys.
2. A program on Denis's computer. Agreed first, then dropped: it has to be on the web.
3. GitHub Pages alone. Impossible: the Steam API does not answer pages of other sites, and the keys would be public.

## Parts

- `site/`: the page. `parse.js` reads the pasted text, `score.js` makes the verdict, `app.js` draws the player card,
  `dashboard.js` the summary, `form.js` the last 10 matches against the older ones, `tabs.js` the other tabs, `team.js` the table of several players, `match.js` the check of all players of a match, `history.js` the checked
  players in the browser's storage, `api.js` asks the worker, `ui.js` holds the shared elements, `i18n.js` picks the language
  and `ru.js` holds the Russian texts by the English ones.
- `worker/index.js`: `GET /?id=<SteamID64 or custom URL name>`, returns the player's data, and with
  `&view=matches|friends|stats|teammates|lobby|headshots|medals|leetify|cs2matches` the data of a tab, loaded when it is first opened. One file, so that it can be
  pasted into the Cloudflare dashboard. `GET /?bans=<up to 100 SteamID64s>` returns only bans. It can only look up a player and only answers the page's own address.

## Rules

- Score 0-100: under 30 "Not suspicious", 30-59 "Questionable", 60 and more "Suspicious".
- Combinations give the points. A new account or a good K/D alone gives almost none.
- Faceit and Leetify stats count from 20 matches.
- An old account and many hours lower the score, but never after a VAC or game ban, a cheating or smurfing ban on Faceit
  or 10 different people writing about cheats in the profile comments. Those give at least "Questionable".
- 5 to 9 such people add 15 points, which an old account can outweigh.
- A sudden improvement of the last 10 matches in two metrics adds 15 points, and an old account does not lower the score then.
- The age of an account without a public date comes from its number (`created.js`, a table of public profiles). An account
  under 2 years old that is private or hides its hours adds 30 points with strong play and 10 without; a private old account does not lower the score.
- Two or more years without a service medal, ended this year or the last one, add 15 points with strong play, medals for 5 or more years take 10 away.
- In the check of a whole match, a K/D of 2 and an ADR of 110 add 20 points to such a hiding account without a rating.
- Other hidden data is shown as "hidden" and gives no points. Too little data gives "Not enough data".
- If Steam or Faceit fails, the rest is still shown with a note.

The thresholds are the builder's estimates, not measured on real cheaters. They are all in `score.js`.

The Leetify thresholds were compared with 12 ordinary strong players: aim up to 90, time to damage from 466 ms, no sudden improvement in two metrics.

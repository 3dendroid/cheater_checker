# CS2 Player check

A page that helps to tell whether a CS2 player looks suspicious. Paste a SteamID or a profile link and see the account age, hours, bans,
medals, Faceit and Leetify stats, and a verdict with its reasons. It works on a phone, in English and in Russian.

**Open it: https://3dendroid.github.io/cheater_checker/**

The verdict is a rough estimate, not proof of cheating: a strong new account may be an experienced player's second account.

## How to use it

- **One player.** Paste `7656119…`, `STEAM_1:0:…`, `[U:1:…]`, a profile link or the name from an `/id/name` link. The check starts by itself.
- **Your last match.** *Check my last match* on the start page asks for your SteamID once and checks all 10 players of your last match.
  *Check* next to a match in the Matches tab does the same for that match. You have to be on Leetify, the other players do not.
  A match appears there some time after it ends.
- **Several players.** Paste up to 10 SteamIDs or links at once to get a table with the most suspicious player first.
- **From a Steam profile.** Drag the button *Check CS2 player* from the start page to the bookmarks bar and click it on the profile page.
- **Share.** The button *Share* sends the link to a check. Any SteamID or profile link also works after `?player=`:
  `https://3dendroid.github.io/cheater_checker/?player=https://steamcommunity.com/profiles/7656119…`

The start page lists the players you checked, with your notes, and tells who was banned after your check. This history is stored only in
your browser. The page starts in the language of the browser, and the button at the top switches it.

## What it shows

| Tab | Data | Source |
|---|---|---|
| Summary | Account, comments about cheating, form in the last 10 matches, K/D, aim, win rate, headshots, ADR, clutches, first duels, maps and weapons | Steam, Faceit, Leetify |
| Matches | Recent CS2 matches (Premier, Competitive, Wingman) and Faceit matches | Leetify, Faceit |
| Compare | Aim, kills, trades and utility against the other players of the last 8 matches | Leetify |
| Teammates | Recent teammates with their account age, hours, bans, ranks and play in the last matches together | Leetify, Steam, Faceit |
| Friends | Friends, with the banned ones first | Steam |
| Weapons | Kills and accuracy by weapon | Steam |
| Maps | Competitive ranks, Faceit stats and rounds won by map | Leetify, Faceit, Steam |

The side card holds the verdict with its reasons, bans, medals, ranks and your note.

Players can hide their hours, friends, inventory and stats on Steam, and Leetify does not know every player. The page says so when data
is missing.

## How the verdict is made

Each sign adds or takes points. Under 30 the player is *not suspicious*, from 30 *questionable*, from 60 *suspicious*. The page shows a
place on a scale, without the number. With too little data it says *not enough data*.

| Sign | Points |
|---|---|
| Faceit ban for cheating or smurfing | +40 |
| VAC or game ban, however old | +30 |
| 10 or more people wrote about cheats in the profile comments (5 to 9 people) | +30 (+15) |
| Steam account under 2 years old that is private or hides its hours, with strong play (without it) | +30 (+10) |
| The same hiding account without a rating, with an outstanding match: K/D from 2 and ADR from 110 | +20 more |
| Strong play on a Steam account under 3 months old (under a year) | +25 (+15) |
| Steam account under 3 months old | +5 |
| Faceit level from 8 or Premier from 20,000 with under 200 hours (under 500) | +20 (+10) |
| Sudden improvement in the last 10 matches in two of Leetify Rating, hits to the head, time to damage and preaim | +15 |
| Strong play right after two or more years without a service medal | +15 |
| Strong play on a Faceit account under 3 months old | +10 |
| Leetify aim from 95, or time to damage under 400 ms | +10 |
| K/D from 1.8 (from 1.5) | +10 (+5) |
| Two or more recent teammates banned in the last year (one) | +10 (+5) |
| Win rate from 65%, headshots from 65% | +5 each |
| Many banned friends | +5 |
| Over 2,000 hours in CS2 | −20 |
| Steam account over 5 years old, not private | −15 |
| Service medals for 5 or more years | −10 |

*Strong play* is any of: K/D from 1.5, K/D from 1.3 with a win rate from 60%, Faceit ELO from 2,001, Premier from 20,000 or Leetify aim
from 85. Faceit and Leetify count from 20 matches.

The last three signs do not count next to a ban, 10 accusing people or a sudden improvement: an old account says nothing about who plays
on it now. The points and thresholds are the author's estimates, not measured on real cheaters. They are in `site/score.js`.

- **Age of a private account.** Steam hides the date but not the SteamID, and the numbers are handed out in order. The page estimates
  the age from the number and marks it *about*. On 94 random public profiles the middle error was 5 days and the largest 110.
- **Medals.** They are seen only when the CS2 inventory is open. Service medals cannot be sold, so they show the history of the account.
- **Comments.** They are found by keywords among the last 100, if the profile leaves them open. Good players are accused too, so the page
  shows the latest ones.

## How it works

`site/` is a static page on GitHub Pages, without a build step. `worker/index.js` is a Cloudflare Worker that holds the API keys and asks
Steam, Faceit and Leetify for the data. The keys are stored only in Cloudflare. Do not add them to this repository: it is public.

## Set up your own copy

1. **Get the keys.**
   - Steam: https://steamcommunity.com/dev/apikey
   - Faceit: https://developers.faceit.com, create an app and in it a server-side key for the Data API
   - Leetify: https://leetify.com/app/developer (without it everything but the Leetify data works)
2. **Create the Worker.** On https://dash.cloudflare.com create a Worker, replace its code with `worker/index.js` and deploy it.
   In its settings add the keys as variables of the type Secret: `STEAM_KEY`, `FACEIT_KEY` and `LEETIFY_KEY`.
3. **Connect the page.** Put the Worker address in `site/config.js` and your page's address in `ORIGINS` in `worker/index.js`.
4. **Publish.** In the repository open Settings → Pages and set Source to GitHub Actions. Each push to `main` runs the tests and publishes the page.

The page is published after every push to `main`. The Worker is too, once the repository has the secret `CLOUDFLARE_API_TOKEN`
(Settings → Secrets and variables → Actions). Create the token in Cloudflare from the template *Edit Cloudflare Workers*. The name of
the Worker is in `worker/wrangler.toml`. Without the secret, paste `worker/index.js` into Cloudflare after each change.

## Development

```bash
npm test
python3 -m http.server -d site 8000
```

The page opens at http://localhost:8000. The Worker answers only this address and the published page.

The Russian texts are in `site/ru.js`, and a test fails when one is missing. The design is described in `docs/superpowers/specs/`.

## Credits

Data Provided by [Leetify](https://leetify.com). Rank icons come from
[csgo-rank-icons](https://github.com/itzarty/csgo-rank-icons), map pictures from [cs2-map-icons](https://github.com/MurkyYT/cs2-map-icons),
[csgo_images](https://github.com/realc0mpl3x/csgo_images), [HLstatsX](https://github.com/NomisCZ/hlstatsx-community-edition) and
[CSGOVetoMap](https://github.com/cedricmillet/CSGOVetoMap), weapon picture addresses from [CSGO-API](https://github.com/ByMykel/CSGO-API).
The pictures belong to Valve. This project is not affiliated with Valve, Faceit or Leetify.

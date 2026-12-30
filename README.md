# CS2 Player check

A page for checking a CS2 player during a match. Paste a SteamID or a profile link and see the account age, hours, bans,
Faceit and Leetify stats, and whether the player looks suspicious.

**Open it: https://3dendroid.github.io/cheater_checker/**

The verdict is a rough estimate, not proof of cheating: a strong new account may be an experienced player's second account.

## What it shows

| Tab | Data | Source |
|---|---|---|
| Summary | Score with its reasons, account, ranks, form in the last 10 matches, K/D, aim, win rate, ADR, clutches, maps and weapons | Steam, Faceit, Leetify |
| Matches | Recent CS2 matches (Premier, Competitive, Wingman) and Faceit matches | Leetify, Faceit |
| Compare | Aim, kills, trades and utility against the other players of the last 8 matches | Leetify |
| Teammates | Recent teammates with their account age, hours, bans, ranks and play in the last matches together | Leetify, Steam, Faceit |
| Friends | Friends, with the banned ones first | Steam |
| Weapons | Kills and accuracy by weapon | Steam |
| Maps | Competitive ranks, Faceit stats and rounds won by map | Leetify, Faceit, Steam |

It accepts `7656119…`, `STEAM_1:0:…`, `[U:1:…]`, a profile link and the name from an `/id/name` link.

A link can open a player at once, with any of these after `?player=`:
`https://3dendroid.github.io/cheater_checker/?player=https://steamcommunity.com/profiles/7656119…`

To check the Steam profile you are looking at, drag the button *Check CS2 player* from the start page to the bookmarks bar and click it
on the profile page.

Players can hide their hours, friends and stats on Steam, and Leetify does not know every player. The page says so when data is missing.

### Score

From 0 (nothing suspicious) to 100 (very suspicious). From 30 it is questionable, from 60 suspicious. The page shows it as a place on a
scale, without the number.

- Strong play on Faceit, in Premier or by Leetify aim counts when the Steam account is new or has few hours.
- Strong play on a Steam account under 2 years old that is private or hides its hours gives at least 30. Steam hides the date of a private account, so the page
  estimates it from the SteamID, usually to within days: the numbers are handed out in order.
- Service medals cannot be sold or moved, so they show the history of the account. Strong play right after two or more years without one
  adds points, medals for 5 or more years lower the score. They are seen only when the CS2 inventory is open.
- Any VAC or game ban, a Faceit ban for cheating, or 10 different people writing about cheats in the profile comments
  gives at least 30, whatever the age of the account.
- The last 10 matches are compared with the older ones: a sudden improvement in at least two of Leetify Rating, hits to the head,
  time to damage and preaim adds points.
- Banned friends and recent teammates add a little.
- An old account and many hours lower the score.

The comments are found by keywords among the last 100, if the player leaves them open. Good players are accused too, so the page shows them.

### A whole match

*Check my last match* on the start page asks for your SteamID once and checks all 10 players of your last match, with their K/D, ADR and
headshots in it. *Check* next to a match in the Matches tab does the same for that match. It works after the match, when Leetify has it, and
only for matches of a player who is on Leetify. The other players do not have to be there: this is the only data about someone without a
rating. An outstanding match adds points only on an account under 2 years old that is private or hides its hours.

### Several players and history

The page is in English and Russian: it starts in the language of the browser, and the button at the top switches it. *Share* sends the link to
the check of a player.

Paste up to 10 links or SteamIDs at once to get a table with the most suspicious player first. The start page lists the players you
checked, with your notes, and tells who was banned after your check. The history is stored only in your browser.

## How it works

`site/` is a static page on GitHub Pages. `worker/index.js` is a Cloudflare Worker that holds the API keys and asks Steam, Faceit
and Leetify for the data. The keys are stored only in Cloudflare. Do not add them to this repository: it is public.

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

The points and thresholds are in `site/score.js`.

## Credits

Data Provided by [Leetify](https://leetify.com). Rank icons come from
[csgo-rank-icons](https://github.com/itzarty/csgo-rank-icons), map pictures from [cs2-map-icons](https://github.com/MurkyYT/cs2-map-icons),
[csgo_images](https://github.com/realc0mpl3x/csgo_images), [HLstatsX](https://github.com/NomisCZ/hlstatsx-community-edition) and
[CSGOVetoMap](https://github.com/cedricmillet/CSGOVetoMap), weapon picture addresses from [CSGO-API](https://github.com/ByMykel/CSGO-API).
The pictures belong to Valve. This project is not affiliated with Valve, Faceit or Leetify.

# cheater_checker

Страница для проверки игрока CS2: вставляешь SteamID или ссылку на профиль и видишь возраст аккаунта, часы, баны,
статистику Faceit и вывод, подозрителен ли игрок. Вывод примерный и читы не доказывает.

Понимает `7656119…`, `STEAM_1:0:…`, `[U:1:…]`, ссылку на профиль и имя из ссылки `/id/имя`.

## Как запустить

1. **Ключи.** Steam: https://steamcommunity.com/dev/apikey (домен `3dendroid.github.io`).
   Faceit: https://developers.faceit.com, создать приложение и в нём ключ для Data API типа Server side.
2. **Сервер.** На https://dash.cloudflare.com создать Worker с именем `cheater-checker`, вставить в редактор весь
   `worker/index.js` и нажать Deploy. В настройках Worker добавить два секрета (тип Secret): `STEAM_KEY` и `FACEIT_KEY`.
3. **Адрес.** Вписать адрес Worker в `site/config.js`. Он не секретный.
4. **Сайт.** Settings → Pages → Source: GitHub Actions. После пуша в `main` страница откроется на
   https://3dendroid.github.io/cheater_checker/

Матчи CS2 и показатели прицеливания даёт Leetify. Ключ можно получить на https://leetify.com/app/developer и добавить третьим
секретом `LEETIFY_KEY`. Без него остальное работает.

Ключи хранятся только в Cloudflare. Не добавляй их в репозиторий: он открытый.

## Разработка

```bash
npm test
python3 -m http.server -d site 8000
```

Баллы и пороги находятся в `site/score.js`. После изменения `worker/index.js` его нужно снова вставить в Cloudflare.

## Источники

Data Provided by [Leetify](https://leetify.com). Картинки карт: [cs2-map-icons](https://github.com/MurkyYT/cs2-map-icons),
[csgo_images](https://github.com/realc0mpl3x/csgo_images), [HLstatsX](https://github.com/NomisCZ/hlstatsx-community-edition) и
[CSGOVetoMap](https://github.com/cedricmillet/CSGOVetoMap), адреса картинок
оружия: [CSGO-API](https://github.com/ByMykel/CSGO-API). Права на картинки принадлежат Valve. Проект не связан с Valve, Faceit и Leetify.

# Hoardoku: installable app and publishing

`build.mjs` joins the game with everything a phone needs to install it: manifest, icons, full-screen tags, offline support, updates and install help. The game's own files are never changed. Node 20 or newer is enough, with no packages to install.

    node build.mjs --game ../pirate-game --out /tmp/pirate-dist

| Path | What it is |
| --- | --- |
| `app.config.json` | App name, home screen name, colours and the visitor counter |
| `src/icon.svg`, `icons/` | Original icon and the sizes made from it |
| `splash/` | iPhone launch screens, one per screen size |
| `src/pwa.js`, `src/pwa.css` | A page about installing on a phone's first visit (after the map when it was opened by a challenge link), the install button and its steps. A new version is taken at the start or on the way back to the app, otherwise a message offers it |
| `src/sw.js` | Offline service worker |
| `src/count.js` | Counts visits, see below |
| `test/pwa.test.mjs` | Installability, offline and update checks |
| `.github/workflows/pages.yml` | Publishes on every push to `main` |

## What the game needs

- `index.html` at the top of its folder, with relative paths and nothing loaded from other websites.
- The styles `.sheet`, `.primary` and `.plain`, and `img/materials/paper.jpg`, which the install steps and messages share.
- A map screen with the id `game` that is `hidden` when closed. Messages wait until then.
- An install button anywhere: `<button data-pwa-install>Install app</button>`. It hides itself once the app is installed.
- `env(safe-area-inset-*)` padding on the edges of the screen.
- Level links on the game's own page, as `?query` or `#hash`.

The build warns about anything here that is missing.

## Publishing

1. Put this folder's contents at the top of the repository and the game in `game/`.
2. In the repository, open Settings, Pages, and set Source to **GitHub Actions**. On a free GitHub plan the repository must be public.
3. Push to `main`. The site appears at `https://<user>.github.io/<repository>/`.

## Updates

Players get a "new version is ready" message on the start screen and choose when to reload. Closing the game completely also applies it. A download that fails or mixes two versions is dropped, and the old version keeps working.

## Visitor counter

Visits are counted by [GoatCounter](https://www.goatcounter.com/), without cookies, at the address in `"counter"` in `app.config.json`. Remove that line to stop counting, and change it if you copy this project. The game appears there under its own path, `/hoardoku/`. Not counted: visits without internet, visitors who block counters, and test runs on `localhost`. To leave out your own visits, open the game once with `#toggle-goatcounter` at the end of the address in each browser you use.

## Good to know

- On iPhone, a link opened from a chat goes to Safari, not to the installed app. The two keep separate saved times.
- The status bar stays visible (`"display": "standalone"` in `build.mjs`). `"fullscreen"` would hide it on Android.

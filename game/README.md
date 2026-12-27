# Hoardoku

A pirate logic puzzle. Every row, column and coloured region hides one treasure, and treasures never touch. Maps are made in the browser, so there is always a new one.

Plain HTML, CSS and JavaScript, with no build step. To run it, serve this folder: `npx http-server .`

| File | What it does |
| --- | --- |
| `js/generator.js` | Levels, seeds and the logic solver, see [GENERATOR.md](GENERATOR.md) |
| `js/levels.js`, `js/worker.js` | Make levels in the background |
| `js/app.js` | Game rules, clock, screens |
| `js/board.js` | Draws the map, handles touch, mouse and keyboard |
| `js/chart.js` | Paints the coloured fields |
| `js/treasures.js` | Everything that can be dug up, and the ranks |
| `js/hints.js` | Puts solver steps into words |
| `js/progress.js` | How times and wrong digs change, for the log |
| `js/store.js` | Saved games, best times and settings |
| `js/training.js`, `js/notebook.js`, `js/drills.js` | The secret notebook: its screen, its lessons, and the logic that makes practice maps |
| `js/hooks.js` | Where add-ons connect: `js/social.js` (daily map, challenges) and `audio/` |
| `img/materials/` | Scans, engravings and museum pieces, with sources in `CREDITS.md` |

## Tests

    node tests/golden.mjs         # seeds still give the same levels
    node tests/verify.mjs 20      # every size and difficulty, one solution each
    node tests/play.mjs shots     # plays full games by touch, needs playwright
    node tests/blind.mjs shots    # ultra hard mode: no crosses, own records, challenge link
    node tests/log.mjs shots      # the numbers in the log, needs playwright
    node tests/drills.mjs         # every trick and practice map in the notebook is right
    node tests/training.mjs shots # finds the notebook and works through it by touch
    node tests/fit.mjs shots      # no screen scrolls, from 320 x 568 up

Fonts: Grenze Gotisch and Alegreya Sans, SIL Open Font License (`fonts/OFL.txt`).

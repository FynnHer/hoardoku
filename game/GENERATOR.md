# Level generator

`js/generator.js` has no dependencies and works in browsers, workers and Node.

    import { generateLevel } from './js/generator.js';
    const level = generateLevel({ size: 8, difficulty: 'hard', seed: 'K7QX2MP' });

| Field | Meaning |
| --- | --- |
| `version` | Generator version, currently 1 |
| `size`, `difficulty`, `seed` | What you asked for, with the seed cleaned up |
| `code` | `1-8-hard-K7QX2MP`: version, size, difficulty, seed |
| `regions` | `size * size` region numbers, row by row |
| `solution` | `solution[row]` is the column of that row's treasure |
| `steps` | `steps[tier]` counts the deductions of each tier needed |

- **Sizes:** 6 to 10, and 12 and 14 as ultra levels.
- **Difficulties:** `easy`, `medium`, `hard`, `expert`.
- **Seeds:** letters and digits, at most 24. Upper and lower case count as the same, and other characters are dropped. `randomSeed()` makes a new one.
- **Codes:** `formatLevelCode` and `parseLevelCode`. Parsing returns `null` for anything that is not playable, including codes from another version.

## Same level everywhere

The random numbers use 32-bit integer maths and start from the level code. There is no time limit or fallback, because a slow phone would then get a different board.

**Any change to the output breaks shared links and past daily levels.** If a change is really needed, raise `GENERATOR_VERSION`. `tests/golden.mjs` fails when the output changes.

## How a level is made

1. Place N treasures at random within the rules.
2. Grow a connected region out of each one. Most stay small.
3. Solve the map by logic. While the solver gets stuck, hand a border cell to a neighbouring region and try again.
4. Keep the map only if it needs the techniques of its difficulty.

A map that logic alone solves has exactly one solution. `tests/verify.mjs` confirms that with a separate brute-force search.

| Tier | Technique | Hardest tier in |
| --- | --- | --- |
| 1 | Only one free field left in a row, column or region | |
| 2 | A region lies in one line (or the reverse), or a field would block a whole unit | easy |
| 3 | Two regions share two lines, or the reverse | medium |
| 4 | The same with three | hard |
| 5 | Assume a treasure and reach a contradiction within three forced moves | expert, at least twice |

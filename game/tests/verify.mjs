/**
 * Generates levels of every size and difficulty and checks each one.
 *   node tests/verify.mjs [levels per combination, default 20] [size]
 */
import assert from 'node:assert/strict';
import * as G from '../js/generator.js';

const perCombo = Number(process.argv[2] ?? 20);
const sizes = process.argv[3] ? [Number(process.argv[3])] : G.ALL_SIZES;

function checkLevel(level) {
  const { size: n, regions, solution, difficulty, steps } = level;
  const cellsOf = Array.from({ length: n }, () => []);
  regions.forEach((g, a) => cellsOf[g].push(a));

  for (const cells of cellsOf) {
    assert(cells.length >= 2, 'region too small');
    const seen = new Set([cells[0]]);
    for (const a of seen) {
      for (const b of cells) {
        const gap = Math.abs(((a / n) | 0) - ((b / n) | 0)) + Math.abs((a % n) - (b % n));
        if (gap === 1) seen.add(b);
      }
    }
    assert.equal(seen.size, cells.length, 'region not connected');
  }

  assert.equal(new Set(solution).size, n, 'column used twice');
  assert.equal(new Set(solution.map((c, r) => regions[r * n + c])).size, n, 'region used twice');
  for (let r = 1; r < n; r++) assert(Math.abs(solution[r] - solution[r - 1]) > 1, 'treasures touch');

  assert.equal(G.countSolutions(n, regions, 2), 1, 'not exactly one solution');

  const hardest = steps.findLastIndex((x) => x > 0);
  const allowed = { easy: [1, 2], medium: [3], hard: [4], expert: [5] }[difficulty];
  assert(allowed.includes(hardest), `${difficulty} needs tier ${hardest}`);
}

for (const size of sizes) {
  for (const difficulty of G.DIFFICULTIES) {
    const times = [];
    for (let i = 0; i < perCombo; i++) {
      const options = { size, difficulty, seed: `TEST${i}` };
      const start = performance.now();
      const level = G.generateLevel(options);
      times.push(performance.now() - start);
      checkLevel(level);
      if (i === 0) assert.deepEqual(G.generateLevel(options), level, 'same seed, different level');
      assert.deepEqual(G.parseLevelCode(level.code), options);
    }
    times.sort((a, b) => a - b);
    const ms = (q) => `${Math.round(times[Math.floor(q * (times.length - 1))])} ms`;
    console.log(`${size}x${size} ${difficulty.padEnd(6)} ${perCombo} ok   median ${ms(0.5)}, slowest ${ms(1)}`);
  }
}

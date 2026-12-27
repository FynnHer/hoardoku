/**
 * Picks a good random level. The generator only promises that a level is fair, so this tries
 * several seeds and keeps the best: no single giant region, and enough steps of the hardest kind.
 * Shared links and dailies never come through here, because their seed is fixed.
 */
import { generateLevel, randomSeed } from './generator.js';

const TRIES = 12;
const BUDGET_MS = 1500;

/** 0 is perfect, more is worse. */
export function flaws({ size, difficulty, regions, steps }) {
  const fields = new Array(size).fill(0);
  for (const g of regions) fields[g]++;
  const tooBig = Math.max(0, Math.max(...fields) / regions.length - (size > 10 ? 0.4 : 0.32));
  const tiny = Math.max(0, fields.filter((n) => n < 3).length - 2);
  const missing =
    difficulty === 'medium' ? Math.max(0, 2 - steps[3])
    : difficulty === 'hard' ? Math.max(0, 3 - steps[4] * 1.5 - steps[3] * 0.5)
    : difficulty === 'expert' ? Math.max(0, 3 - steps[5])
    : 0;
  return tooBig * 12 + missing + tiny * 0.2;
}

export function chooseLevel({ size, difficulty }) {
  const start = Date.now();
  let best = null;
  let least = Infinity;
  for (let i = 0; i < TRIES && least > 0.05; i++) {
    if (best && Date.now() - start > BUDGET_MS) break;
    const level = generateLevel({ size, difficulty, seed: randomSeed() });
    const found = flaws(level);
    if (found < least) [best, least] = [level, found];
  }
  return best;
}

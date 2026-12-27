/**
 * Proves that the notebook only teaches what is true.
 *   node tests/drills.mjs [positions per drill]
 * Everything a trick rules out is checked by trying all ways to place the treasures, without the solver.
 */
import assert from 'node:assert/strict';
import { countSolutions, generateLevel, nextStep } from '../js/generator.js';
import { findings, makePosition, provable, read, roundLength, rulesOut, singles, suppose } from '../js/drills.js';
import { CHAPTERS, EXAMPLES, unpack } from '../js/notebook.js';

/** All complete maps that agree with the treasures and crosses of a position. Shares no code with the tricks. */
function worlds({ size, regions, treasures, crosses }) {
  const found = [];
  const given = new Map(treasures.map((t) => [Math.floor(t / size), t % size]));
  const crossed = new Set(crosses);
  const go = (row, cols) => {
    if (row === size) return void found.push(cols.map((c, r) => r * size + c));
    for (let c = 0; c < size; c++) {
      const a = row * size + c;
      if (given.has(row) ? given.get(row) !== c : crossed.has(a)) continue;
      if (cols.some((d, r) => rulesOut({ size, regions }, a, r * size + d))) continue;
      go(row + 1, [...cols, c]);
    }
  };
  go(0, []);
  return found;
}

const KIND = { last: 'single', bare: 'single', line: 'confined', close: 'blocker', pair: 'pair', triple: 'triple', suppose: 'deadend' };

function check(position, kind, what) {
  const { size, regions, solution, crosses, treasures } = position;
  const home = solution.map((c, r) => r * size + c);
  assert.equal(countSolutions(size, regions), 1, `${what}: one solution`);
  assert.deepEqual(worlds({ ...position, treasures: [], crosses: [] }), [home], `${what}: and it is the right one`);
  assert(treasures.every((t) => home.includes(t)), `${what}: treasures are right`);
  assert(!crosses.some((a) => home.includes(a)), `${what}: no cross on a treasure`);
  if (!kind) return [];
  const all = findings(position, kind);
  assert(all.length, `${what}: the trick works here`);
  for (const f of all) {
    assert(f.place === undefined ? f.remove.length : home.includes(f.place), what);
    assert(!f.remove.some((a) => home.includes(a)), `${what}: nothing ruled out holds a treasure`);
    assert(f.remove.every((a) => provable(position, a)), `${what}: a right cross is never called wrong`);
  }
  return all;
}

/*
 * A right level has one solution, so "never the treasure" could be luck. On maps with many solutions
 * a trick must hold in every one of them.
 */
let proven = 0;
const byKind = {};
for (let i = 0; i < 400; i++) {
  const { size, regions } = generateLevel({ size: 6 + (i % 2), difficulty: ['medium', 'hard', 'expert'][i % 3], seed: `LOOSE${i}` });
  const loose = [...regions];
  for (let k = 0; k < 6; k++) {
    const a = Math.floor(Math.random() * loose.length);
    const b = a % size ? a - 1 : a + 1;
    if (loose.filter((g) => g === loose[a]).length > 1) loose[a] = loose[b];
  }
  const crosses = loose.flatMap((_, a) => (Math.random() < 0.3 ? [a] : []));
  const position = { size, regions: loose, treasures: [], crosses };
  const all = worlds(position);
  if (all.length < 2) continue;
  for (const kind of ['single', 'confined', 'blocker', 'pair', 'triple', 'deadend']) {
    for (const f of findings(position, kind)) {
      assert(all.every((w) => (f.place === undefined ? !f.remove.some((a) => w.includes(a)) : w.includes(f.place))), `${kind} holds in every solution`);
      proven++;
      byKind[kind] = (byKind[kind] ?? 0) + 1;
    }
  }
}
assert(proven > 200, `enough findings to mean something: ${proven}`);
console.log(`${proven} findings hold on maps with many solutions: ${Object.entries(byKind).map((e) => e.join(' ')).join(', ')}.`);
assert(Object.keys(byKind).length === 6, 'every trick was tried');

// Every step the game's own solver takes can be explained in the notebook.
for (let i = 0; i < 30; i++) {
  const level = generateLevel({ size: 7, difficulty: 'expert', seed: `WAY${i}` });
  const treasures = [];
  const crosses = [];
  while (treasures.length < 7) {
    const step = nextStep(7, level.regions, treasures, crosses);
    if (step.kind === 'deadend') assert(suppose({ ...level, treasures, crosses }, step.remove[0]), 'a dead end can be followed');
    if (step.place === undefined) crosses.push(...step.remove);
    else treasures.push(step.place);
  }
}

const COUNT = Number(process.argv[2] ?? 40);
for (const { id } of CHAPTERS.filter((c) => c.drill)) {
  const start = performance.now();
  let slowest = 0;
  for (let i = 0; i < COUNT; i++) {
    const t = performance.now();
    const p = makePosition(id, i % roundLength(id));
    slowest = Math.max(slowest, performance.now() - t);
    const what = `${id} ${i}`;
    const found = check(p, KIND[id], what);
    if (id === 'bare') assert.equal(p.crosses.length, 0);
    if (id === 'finish') assert.equal(p.treasures.length, p.size - 3);
    if (id === 'suppose') {
      const wrong = p.frame.filter((a) => found.some((f) => f.remove.includes(a)));
      assert(wrong.length === 1 && p.frame.length === 2, `${what}: one of the two framed fields breaks`);
    }
    if (['pair', 'triple', 'suppose', 'becalmed'].includes(id)) {
      assert(!singles(p).length && !findings(p, 'confined').length && !findings(p, 'blocker').length, `${what}: nothing easier is left`);
    }
    assert(read(p).open.some(Boolean), what);
  }
  console.log(`${id}: ${COUNT} positions hold, ${Math.round((performance.now() - start) / COUNT)} ms each, slowest ${Math.round(slowest)} ms`);
}

for (const [id, list] of Object.entries(EXAMPLES)) list.forEach((packed, i) => check(unpack(packed), KIND[id], `example ${id} ${i}`));
console.log('Every example in the notebook holds.');

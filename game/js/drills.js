/**
 * Positions for the secret notebook: every trick by itself, taken from freshly made levels.
 * No DOM, so it also runs in a worker and in Node. tests/drills.mjs proves what it hands out.
 *
 * A position is { size, regions, solution, treasures, crosses, frame }.
 * A finding is { kind, units, targets, remove, place?, chain? }, like a step of the generator.
 * Units count rows, then columns, then regions, as in generator.js.
 */
import { generateLevel, nextStep, randomSeed } from './generator.js';

const bits = (x) => {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
};
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** True if a treasure on one field rules the other out. */
export function rulesOut({ size, regions }, a, b) {
  if (a === b) return false;
  const rows = Math.abs(Math.floor(a / size) - Math.floor(b / size));
  const cols = Math.abs((a % size) - (b % size));
  return rows === 0 || cols === 0 || regions[a] === regions[b] || (rows === 1 && cols === 1);
}

export function unitsOf({ size, regions }, a) {
  return [Math.floor(a / size), size + (a % size), 2 * size + regions[a]];
}

/** What a player can know at a glance: open fields, and the open fields of every unit without a treasure. */
export function read(position, treasures = position.treasures, crosses = position.crosses) {
  const { size, regions } = position;
  const open = regions.map((_, a) => !treasures.includes(a) && !crosses.includes(a) && !treasures.some((t) => rulesOut(position, t, a)));
  const done = new Set(treasures.flatMap((t) => unitsOf(position, t)));
  const units = new Map();
  for (let u = 0; u < 3 * size; u++) if (!done.has(u)) units.set(u, []);
  open.forEach((yes, a) => yes && unitsOf(position, a).forEach((u) => units.get(u).push(a)));
  return { open, units };
}

/** Units with one field left. */
export function singles(position, known = read(position)) {
  return [...known.units].filter(([, cells]) => cells.length === 1).map(([u, cells]) => ({ kind: 'single', units: [u], targets: [], remove: [], place: cells[0] }));
}

/** k units of one kind that fit only into k units of another kind. k = 1 is a unit inside another. */
export function lockedSets(position, k, known = read(position)) {
  const { size } = position;
  const found = [];
  const kindOf = (u) => Math.floor(u / size);
  for (let from = 0; from < 3; from++) {
    const own = [...known.units].filter(([u, cells]) => kindOf(u) === from && cells.length);
    for (let into = 0; into < 3; into++) {
      if (into === from) continue;
      const reach = own.map(([u, cells]) => {
        let mask = 0;
        for (const a of cells) mask |= 1 << (unitsOf(position, a)[into] % size);
        return { u, cells, mask };
      }).filter(({ mask }) => bits(mask) <= k);
      const grow = (start, chosen, mask) => {
        if (bits(mask) > k) return;
        if (chosen.length === k) {
          const inside = new Set(chosen.flatMap((c) => c.cells));
          const targets = [...known.units.keys()].filter((u) => kindOf(u) === into && (mask >> (u % size)) & 1);
          const remove = [...new Set(targets.flatMap((u) => known.units.get(u)))].filter((a) => !inside.has(a)).sort((a, b) => a - b);
          if (targets.length === k && remove.length) found.push({ kind: ['confined', 'pair', 'triple'][k - 1], units: chosen.map((c) => c.u), targets, remove });
          return;
        }
        for (let i = start; i < reach.length; i++) grow(i + 1, [...chosen, reach[i]], mask | reach[i].mask);
      };
      grow(0, [], 0);
    }
  }
  return found;
}

/** Fields that would block every open field of some unit. */
export function blockers(position, known = read(position)) {
  const found = [];
  for (const [u, cells] of known.units) {
    if (cells.length < 2) continue;
    const remove = known.open.flatMap((yes, a) => (yes && !cells.includes(a) && cells.every((b) => rulesOut(position, a, b)) ? [a] : []));
    // A unit inside a line empties that line too, but that is the trick before this one.
    const near = remove.filter((a) => !unitsOf(position, a).some((v) => cells.every((b) => unitsOf(position, b).includes(v))));
    if (near.length) found.push({ kind: 'blocker', units: [u], targets: [], remove: near });
  }
  return found;
}

/**
 * Supposes a treasure on a field and follows the forced ones. Returns { chain, empty } when a unit
 * runs out of fields: chain holds { cell, unit } for each treasure, empty the unit. Otherwise null.
 */
export function suppose(position, a, forced = 3, known = read(position)) {
  const crosses = position.regions.flatMap((_, b) => (known.open[b] ? [] : [b]));
  const chain = [{ cell: a, unit: null }];
  for (;;) {
    const now = read(position, [...position.treasures, ...chain.map((c) => c.cell)], crosses);
    const empty = [...now.units].filter(([, cells]) => !cells.length).map(([u]) => u);
    if (empty.length) return { chain, empty: empty.at(-1) };
    if (chain.length > forced) return null;
    const next = [...now.units].filter(([, cells]) => cells.length === 1).at(-1);
    if (!next) return null;
    chain.push({ cell: next[1][0], unit: next[0] });
  }
}

export function deadEnds(position, forced = 3, known = read(position)) {
  return known.open.flatMap((yes, a) => {
    const end = yes && suppose(position, a, forced, known);
    return end ? [{ kind: 'deadend', units: [end.empty], targets: [], remove: [a], chain: end.chain }] : [];
  });
}

/** Everything one trick shows in a position. */
export function findings(position, kind, known = read(position)) {
  switch (kind) {
    case 'single': return singles(position, known);
    case 'confined': return lockedSets(position, 1, known);
    case 'blocker': return blockers(position, known);
    case 'pair': return lockedSets(position, 2, known);
    case 'triple': return lockedSets(position, 3, known);
    default: return deadEnds(position, 3, known);
  }
}

const LADDER = ['single', 'confined', 'blocker', 'pair', 'triple', 'deadend'];
/** True if no easier trick than this one gets anywhere. */
const needs = (position, kind, known) => LADDER.slice(0, LADDER.indexOf(kind)).every((easier) => !findings(position, easier, known).length);

/** True if any of the tricks shows that this field is empty. */
export function provable(position, a, known = read(position)) {
  return known.open[a] && (Boolean(suppose(position, a, position.size, known))
    || ['confined', 'blocker', 'pair', 'triple'].some((kind) => findings(position, kind, known).some((f) => f.remove.includes(a))));
}

/* ------------------------------------------------------------------ */
/* Making positions                                                    */
/* ------------------------------------------------------------------ */

/** Solves a level from its blank map and returns every position on the way, with the step that follows. */
function wayThrough(level) {
  const { size, regions, solution } = level;
  const treasures = [];
  const crosses = [];
  const way = [];
  while (treasures.length < size) {
    const step = nextStep(size, regions, treasures, crosses);
    const ruledOut = regions.flatMap((_, a) => (treasures.some((t) => rulesOut(level, t, a)) ? [a] : []));
    way.push({ step, position: { size, regions, solution, treasures: [...treasures], crosses: [...new Set([...crosses, ...ruledOut])] } });
    if (step.place === undefined) crosses.push(...step.remove);
    else treasures.push(step.place);
  }
  return way;
}

/** Steps from place i of a way to the next treasure, that one included. */
const toTreasure = (way, i) => way.slice(i).findIndex(({ step }) => step.place !== undefined) + 1;

const someTreasures = ({ size, solution }, count) =>
  solution.map((c, r) => r * size + c).sort(() => Math.random() - 0.5).slice(0, count);

/* For each drill: the levels it takes, from the first map of a round to the last, and how it finds a position in one. */
const L = (size, difficulty) => ({ size, difficulty });
const byStep = (kind, good = () => true) => (level) =>
  pick(wayThrough(level).filter(({ step, position }) => step.kind === kind && good(position) && needs(position, kind)))?.position;

const MAKERS = {
  last: {
    levels: [L(6, 'easy'), L(7, 'easy'), L(7, 'medium'), L(8, 'medium'), L(8, 'medium')],
    find: byStep('single', (p) => read(p).open.filter(Boolean).length >= p.size),
  },
  bare: {
    levels: [L(6, 'easy'), L(7, 'easy'), L(7, 'medium'), L(8, 'medium'), L(8, 'hard')],
    find(level) {
      const position = { ...bareLevel(level), treasures: someTreasures(level, 2 + Math.floor(Math.random() * (level.size - 4))), crosses: [] };
      const known = read(position);
      const spots = new Set(singles(position, known).map((f) => f.place));
      return spots.size && spots.size < 3 && known.open.filter(Boolean).length > 5 ? position : null;
    },
  },
  line: {
    levels: [L(6, 'easy'), L(7, 'easy'), L(7, 'medium'), L(8, 'medium'), L(8, 'medium')],
    find: byStep('confined'),
  },
  close: {
    levels: [L(6, 'easy'), L(7, 'easy'), L(7, 'medium'), L(8, 'medium'), L(8, 'hard')],
    find: byStep('blocker'),
  },
  pair: {
    levels: [L(6, 'medium'), L(7, 'medium'), L(7, 'medium'), L(8, 'medium'), L(8, 'medium')],
    find: byStep('pair'),
  },
  triple: {
    levels: [L(7, 'hard'), L(7, 'hard'), L(7, 'hard'), L(8, 'hard'), L(8, 'hard')],
    find: byStep('triple'),
  },
  suppose: {
    levels: [L(6, 'expert'), L(6, 'expert'), L(7, 'expert'), L(7, 'expert'), L(8, 'expert')],
    find(level) {
      const spots = wayThrough(level).filter(({ step, position }) => step.kind === 'deadend' && needs(position, 'deadend'));
      const framed = spots.flatMap(({ position }) => {
        const known = read(position);
        const wrong = deadEnds(position, 3, known).map((f) => f.remove[0]);
        // Two fields of one unit, and following one of them breaks: the other holds the treasure.
        return [...known.units.values()].filter((cells) => cells.length === 2 && cells.some((a) => wrong.includes(a))).map((frame) => ({ ...position, frame }));
      });
      return pick(framed);
    },
  },
  opening: {
    levels: [L(7, 'medium'), L(7, 'hard'), L(8, 'hard')],
    find(level) {
      const way = wayThrough(level);
      const steps = toTreasure(way, 0);
      return steps >= 4 && steps <= 9 ? way[0].position : null;
    },
  },
  becalmed: {
    levels: [L(7, 'hard'), L(8, 'hard'), L(8, 'expert')],
    find(level) {
      const way = wayThrough(level);
      return pick(way.filter(({ step, position }, i) => step.tier >= 3 && toTreasure(way, i) <= 6 && needs(position, 'pair')))?.position;
    },
  },
  finish: {
    levels: [L(7, 'medium'), L(8, 'medium'), L(8, 'hard'), L(9, 'hard'), L(9, 'hard')],
    find: (level) => ({ ...bareLevel(level), treasures: someTreasures(level, level.size - 3), crosses: [] }),
  },
};
const bareLevel = ({ size, regions, solution }) => ({ size, regions, solution });

export const roundLength = (drill) => MAKERS[drill].levels.length;

/** A new position for a drill. `at` is its place in the round. */
export function makePosition(drill, at) {
  const { levels, find } = MAKERS[drill];
  for (;;) {
    const position = find(generateLevel({ ...levels[at % levels.length], seed: randomSeed() }));
    if (position) return position;
  }
}

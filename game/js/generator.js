/**
 * Level generator and logic solver. No DOM, no clock, no Math.random inside
 * generateLevel: the same { size, difficulty, seed } gives the same level on
 * every device. See GENERATOR.md before changing anything here.
 *
 * Rules of a level: an N x N grid is split into N connected regions. Exactly
 * one treasure lies in every row, column and region, and no two treasures
 * touch, not even diagonally.
 *
 * Cells are numbered row by row: cell = row * size + col.
 */

export const GENERATOR_VERSION = 1;

export const SIZES = [6, 7, 8, 9, 10];
export const ULTRA_SIZES = [12, 14];
export const ALL_SIZES = [...SIZES, ...ULTRA_SIZES];
export const DIFFICULTIES = ['easy', 'medium', 'hard', 'expert'];

/**
 * maxTier: hardest solving technique the level may need (see nextStep).
 * accept:  whether a solved level's technique counts really are that hard.
 */
const PROFILES = {
  easy: { maxTier: 2, accept: () => true },
  medium: { maxTier: 3, accept: (u) => u[3] >= 1 },
  hard: { maxTier: 4, accept: (u) => u[4] >= 1 },
  expert: { maxTier: 5, accept: (u) => u[5] >= 2 },
};

/* ------------------------------------------------------------------ */
/* Random numbers: integer maths only, so every JS engine agrees       */
/* ------------------------------------------------------------------ */

function hashString(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Returns a function: below(n) gives an integer from 0 to n - 1. */
function createRandom(text) {
  let a = hashString(text);
  return function below(n) {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

function shuffle(list, below) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = below(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/* ------------------------------------------------------------------ */
/* Seeds and level codes                                               */
/* ------------------------------------------------------------------ */

/** Upper case, letters and digits only, at most 24 characters. */
export function normalizeSeed(seed) {
  return String(seed).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
}

/** A fresh seed for a new level. The only function here that is random. */
export function randomSeed(length = 7) {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O or 1/I
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => alphabet[b % 32]).join('');
}

/** { size: 8, difficulty: 'hard', seed: 'K7QX2MP' } -> "1-8-hard-K7QX2MP" */
export function formatLevelCode({ size, difficulty, seed }) {
  return `${GENERATOR_VERSION}-${size}-${difficulty}-${normalizeSeed(seed)}`;
}

/** Reverse of formatLevelCode. Returns null for anything not playable. */
export function parseLevelCode(code) {
  const m = /^(\d+)-(\d+)-([a-z]+)-([A-Z0-9]{1,24})$/i.exec(String(code).trim());
  if (!m) return null;
  const size = Number(m[2]);
  const difficulty = m[3].toLowerCase();
  if (Number(m[1]) !== GENERATOR_VERSION) return null;
  if (!ALL_SIZES.includes(size) || !DIFFICULTIES.includes(difficulty)) return null;
  return { size, difficulty, seed: normalizeSeed(m[4]) };
}

/* ------------------------------------------------------------------ */
/* Board geometry                                                      */
/* ------------------------------------------------------------------ */

const geometryCache = new Map();

function geometry(n) {
  let g = geometryCache.get(n);
  if (g) return g;
  const sides = []; // orthogonal neighbours, for connected regions
  const sees = []; // same row, same column or touching
  for (let a = 0; a < n * n; a++) {
    const r = (a / n) | 0;
    const c = a % n;
    const side = [];
    if (r > 0) side.push(a - n);
    if (c > 0) side.push(a - 1);
    if (c < n - 1) side.push(a + 1);
    if (r < n - 1) side.push(a + n);
    sides.push(side);
    const seen = [];
    for (let b = 0; b < n * n; b++) {
      if (a === b) continue;
      const br = (b / n) | 0;
      const bc = b % n;
      if (br === r || bc === c || (Math.abs(br - r) === 1 && Math.abs(bc - c) === 1)) seen.push(b);
    }
    sees.push(seen);
  }
  g = { sides, sees };
  geometryCache.set(n, g);
  return g;
}

/* ------------------------------------------------------------------ */
/* Solving state                                                       */
/*                                                                     */
/* Units are numbered 0..n-1 rows, n..2n-1 columns, 2n..3n-1 regions.  */
/* open[cell] is 1 while the cell could still hold a treasure.         */
/* ------------------------------------------------------------------ */

function createState(n, regions) {
  const count = new Int16Array(3 * n).fill(n);
  for (let g = 0; g < n; g++) count[2 * n + g] = 0;
  for (let a = 0; a < n * n; a++) count[2 * n + regions[a]]++;
  return {
    n,
    regions,
    open: new Uint8Array(n * n).fill(1),
    count,
    done: new Uint8Array(3 * n),
    placed: 0,
  };
}

function closeCell(s, a) {
  if (!s.open[a]) return;
  s.open[a] = 0;
  s.count[(a / s.n) | 0]--;
  s.count[s.n + (a % s.n)]--;
  s.count[2 * s.n + s.regions[a]]--;
}

function placeTreasure(s, a) {
  const { n, regions } = s;
  const g = regions[a];
  for (const b of geometry(n).sees[a]) closeCell(s, b);
  for (let b = 0; b < n * n; b++) if (b !== a && regions[b] === g) closeCell(s, b);
  s.done[(a / n) | 0] = 1;
  s.done[n + (a % n)] = 1;
  s.done[2 * n + g] = 1;
  s.placed++;
}

function openCellsOf(s, unit) {
  const { n, open, regions } = s;
  const cells = [];
  if (unit < n) {
    for (let a = unit * n; a < unit * n + n; a++) if (open[a]) cells.push(a);
  } else if (unit < 2 * n) {
    for (let a = unit - n; a < n * n; a += n) if (open[a]) cells.push(a);
  } else {
    for (let a = 0; a < n * n; a++) if (open[a] && regions[a] === unit - 2 * n) cells.push(a);
  }
  return cells;
}

function isStuck(s) {
  for (let u = 0; u < 3 * s.n; u++) if (s.count[u] === 0) return true;
  return false;
}

function findSingle(s) {
  for (let u = 3 * s.n - 1; u >= 0; u--) {
    if (!s.done[u] && s.count[u] === 1) return u;
  }
  return -1;
}

function copyState(s) {
  return { ...s, open: s.open.slice(), count: s.count.slice(), done: s.done.slice() };
}

/* ------------------------------------------------------------------ */
/* Logic steps                                                         */
/* ------------------------------------------------------------------ */

/**
 * k units of one family whose open cells all lie in k units of another
 * family use those k up, so everything else there can be ruled out.
 */
function findLockedSet(s, k) {
  const { n, open, regions, done } = s;
  const rowInReg = new Int32Array(n); // which regions row r can still use
  const colInReg = new Int32Array(n);
  const regInRow = new Int32Array(n); // which rows region g can still use
  const regInCol = new Int32Array(n);
  for (let a = 0; a < n * n; a++) {
    if (!open[a]) continue;
    const r = (a / n) | 0;
    const c = a % n;
    const g = regions[a];
    rowInReg[r] |= 1 << g;
    colInReg[c] |= 1 << g;
    regInRow[g] |= 1 << r;
    regInCol[g] |= 1 << c;
  }
  const families = [
    [regInRow, 2 * n, 0],
    [regInCol, 2 * n, n],
    [rowInReg, 0, 2 * n],
    [colInReg, n, 2 * n],
  ];
  for (const [masks, from, into] of families) {
    const free = [];
    let unsolved = 0;
    for (let i = 0; i < n; i++) {
      if (done[from + i]) continue;
      unsolved++;
      if (bitCount(masks[i]) <= k) free.push(i);
    }
    if (unsolved <= k) continue;
    for (const pick of combinations(free, k)) {
      let union = 0;
      let inside = 0;
      for (const i of pick) {
        union |= masks[i];
        inside |= 1 << i;
      }
      if (bitCount(union) > k) continue;
      const remove = [];
      for (let a = 0; a < n * n; a++) {
        if (!open[a]) continue;
        const line = from === n || into === n ? a % n : (a / n) | 0;
        const owner = from === 2 * n ? regions[a] : line;
        const target = into === 2 * n ? regions[a] : line;
        if ((union >> target) & 1 && !((inside >> owner) & 1)) remove.push(a);
      }
      if (!remove.length) continue;
      const targets = [];
      for (let i = 0; i < n; i++) if ((union >> i) & 1) targets.push(into + i);
      return { units: pick.map((i) => from + i), targets, remove };
    }
  }
  return null;
}

/** All ways to pick k (1 to 3) items, in order. */
function combinations(list, k) {
  const out = [];
  for (let x = 0; x < list.length; x++) {
    if (k === 1) {
      out.push([list[x]]);
      continue;
    }
    for (let y = x + 1; y < list.length; y++) {
      if (k === 2) {
        out.push([list[x], list[y]]);
        continue;
      }
      for (let z = y + 1; z < list.length; z++) out.push([list[x], list[y], list[z]]);
    }
  }
  return out;
}

function bitCount(x) {
  let c = 0;
  for (; x; x &= x - 1) c++;
  return c;
}

/** Cells that would block every remaining spot of some unit. */
function findBlocker(s) {
  const { n, open, regions, count, done } = s;
  const { sees } = geometry(n);
  const hits = new Uint8Array(n * n);
  for (let want = 2; want <= 4; want++) {
    for (let u = 3 * n - 1; u >= 0; u--) {
      if (done[u] || count[u] !== want) continue;
      const cells = openCellsOf(s, u);
      hits.fill(0);
      for (const a of cells) for (const b of sees[a]) hits[b]++;
      const remove = [];
      for (let b = 0; b < n * n; b++) {
        if (!open[b]) continue;
        const inUnit = u < n ? ((b / n) | 0) === u : u < 2 * n ? b % n === u - n : regions[b] === u - 2 * n;
        if (!inUnit && hits[b] === want) remove.push(b);
      }
      if (remove.length) return { units: [u], targets: [], remove };
    }
  }
  return null;
}

const MAX_DEAD_END_DEPTH = 3; // forced moves to look ahead; more is no fun by hand

/** A cell that, if it held a treasure, would soon leave some unit empty. */
function findDeadEnd(s) {
  const { n, open } = s;
  for (let depth = 0; depth <= MAX_DEAD_END_DEPTH; depth++) {
    let deeper = false;
    for (let a = 0; a < n * n; a++) {
      if (!open[a] || s.done[(a / n) | 0]) continue;
      const t = copyState(s);
      placeTreasure(t, a);
      let used = 0;
      let stuck = isStuck(t);
      while (!stuck && used < depth) {
        const u = findSingle(t);
        if (u < 0) break;
        placeTreasure(t, openCellsOf(t, u)[0]);
        used++;
        stuck = isStuck(t);
      }
      if (stuck) {
        const empty = [];
        for (let u = 0; u < 3 * n; u++) if (t.count[u] === 0) empty.push(u);
        return { units: [empty[empty.length - 1]], targets: [], remove: [a], depth };
      }
      if (used === depth && findSingle(t) >= 0) deeper = true;
    }
    if (!deeper) return null;
  }
  return null;
}

/**
 * The easiest next deduction, or null if none exists up to maxTier.
 *   tier 1 'single'   a unit has one open cell left: place a treasure there
 *   tier 2 'confined' a unit's open cells all lie in one other unit
 *   tier 2 'blocker'  a cell would block every open cell of a unit
 *   tier 3 'pair'     two units share the same two lines or regions
 *   tier 4 'triple'   the same with three units
 *   tier 5 'deadend'  assuming a treasure leads to a contradiction
 */
function findStep(s, maxTier) {
  const u = findSingle(s);
  if (u >= 0) return { tier: 1, kind: 'single', units: [u], targets: [], place: openCellsOf(s, u)[0], remove: [] };
  let hit;
  if (maxTier >= 2) {
    if ((hit = findLockedSet(s, 1))) return { tier: 2, kind: 'confined', ...hit };
    if ((hit = findBlocker(s))) return { tier: 2, kind: 'blocker', ...hit };
  }
  if (maxTier >= 3 && (hit = findLockedSet(s, 2))) return { tier: 3, kind: 'pair', ...hit };
  if (maxTier >= 4 && (hit = findLockedSet(s, 3))) return { tier: 4, kind: 'triple', ...hit };
  if (maxTier >= 5 && (hit = findDeadEnd(s))) return { tier: 5, kind: 'deadend', ...hit };
  return null;
}

/**
 * Hint support: the next deduction from what a player already knows.
 * treasures: cells with a correct treasure. ruledOut: cells correctly marked
 * empty. Returns a step { tier, kind, units, targets, remove, place? } or null.
 */
export function nextStep(size, regions, treasures, ruledOut) {
  const s = createState(size, regions);
  for (const a of treasures) placeTreasure(s, a);
  for (const a of ruledOut) closeCell(s, a);
  return findStep(s, 5);
}

/** Solves by logic alone. `left` counts wrong cells it could not rule out. */
export function solveByLogic(size, regions, maxTier = 5) {
  const s = createState(size, regions);
  const used = [0, 0, 0, 0, 0, 0];
  while (s.placed < size) {
    const step = findStep(s, maxTier);
    if (!step) break;
    used[step.tier]++;
    if (step.place !== undefined) placeTreasure(s, step.place);
    else for (const a of step.remove) closeCell(s, a);
    if (isStuck(s)) break;
  }
  let left = -size;
  for (const o of s.open) left += o;
  return { solved: s.placed === size && left === 0, used, left, open: s.open };
}

/* ------------------------------------------------------------------ */
/* Building a level                                                    */
/* ------------------------------------------------------------------ */

function randomSolution(n, below) {
  const cols = [];
  const used = new Uint8Array(n);
  const fill = (row) => {
    if (row === n) return true;
    const options = [];
    for (let c = 0; c < n; c++) {
      if (!used[c] && (row === 0 || Math.abs(c - cols[row - 1]) > 1)) options.push(c);
    }
    for (const c of shuffle(options, below)) {
      used[c] = 1;
      cols[row] = c;
      if (fill(row + 1)) return true;
      used[c] = 0;
    }
    return false;
  };
  fill(0);
  return cols;
}

/** Grows one region out of each treasure, at uneven speeds. */
function growRegions(n, solution, below) {
  const { sides } = geometry(n);
  const regions = new Uint8Array(n * n).fill(255);
  const names = shuffle(Array.from({ length: n }, (_, i) => i), below);
  const tickets = [];
  // Most regions stay small and the rest fill the map. Small regions are what
  // gives the logic a place to start, and big grids need more of them.
  const smallShare = n <= 8 ? 55 : n <= 10 ? 75 : 95;
  const room = Array.from({ length: n }, () =>
    below(100) < smallShare ? 2 + below(4) : n * n,
  );
  room[below(n)] = n * n;
  const cells = Array.from({ length: n }, () => []);
  for (let r = 0; r < n; r++) {
    const g = names[r];
    const a = r * n + solution[r];
    regions[a] = g;
    cells[g].push(a);
    for (let i = 1 + below(5); i > 0; i--) tickets.push(g);
  }
  let left = n * n - n;
  let blocked = 0;
  while (left > 0) {
    const g = tickets[below(tickets.length)];
    const from = cells[g][below(cells[g].length)];
    const free = sides[from].filter((b) => regions[b] === 255);
    if (!free.length) continue;
    if (cells[g].length >= room[g] && ++blocked < 40) continue;
    blocked = 0;
    const b = free[below(free.length)];
    regions[b] = g;
    cells[g].push(b);
    left--;
  }
  return regions;
}

/** True if region g has at least two cells and stays connected without `a`. */
function canLeave(n, regions, a) {
  const { sides } = geometry(n);
  const g = regions[a];
  let size = 0;
  for (let b = 0; b < n * n; b++) if (regions[b] === g) size++;
  if (size <= 2) return false;
  const start = sides[a].find((b) => regions[b] === g);
  const seen = new Set([a, start]);
  const queue = [start];
  while (queue.length) {
    for (const b of sides[queue.pop()]) {
      if (regions[b] === g && !seen.has(b)) {
        seen.add(b);
        queue.push(b);
      }
    }
  }
  return seen.size === size;
}

/** Hands cell `a` to a neighbouring region, often the biggest. Null if illegal. */
function moveCell(n, regions, a, below) {
  const others = [];
  for (const b of geometry(n).sides[a]) {
    if (regions[b] !== regions[a] && !others.includes(regions[b])) others.push(regions[b]);
  }
  if (!others.length || !canLeave(n, regions, a)) return null;
  let to = others[below(others.length)];
  if (others.length > 1 && below(2) === 0) {
    const sizes = new Uint8Array(n);
    for (const g of regions) sizes[g]++;
    for (const g of others) if (sizes[g] > sizes[to]) to = g;
  }
  const next = regions.slice();
  next[a] = to;
  return next;
}

function minRegionSize(n, regions) {
  const sizes = new Uint8Array(n);
  for (const g of regions) sizes[g]++;
  return Math.min(...sizes);
}

/**
 * Starts from random regions and keeps moving border cells until logic alone
 * solves the level. A level solved by logic has exactly one solution.
 */
function tryBuild(n, profile, below) {
  const solution = randomSolution(n, below);
  const treasure = new Uint8Array(n * n);
  solution.forEach((c, r) => (treasure[r * n + c] = 1));
  let regions = growRegions(n, solution, below);
  if (minRegionSize(n, regions) < 2) return null;
  // Dead ends are slow to search for, so the cheaper techniques come first and
  // tier 5 only has to finish off what they leave open.
  let tier = Math.min(profile.maxTier, 4);
  let result = solveByLogic(n, regions, tier);

  for (let tries = 0; !result.solved && tries < 25 * n; tries++) {
    if (tier < profile.maxTier && result.left <= n) {
      tier = profile.maxTier;
      result = solveByLogic(n, regions, tier);
      continue;
    }
    const loose = [];
    for (let a = 0; a < n * n; a++) if (result.open[a] && !treasure[a]) loose.push(a);
    const next = moveCell(n, regions, loose[below(loose.length)], below);
    if (!next) continue;
    const r = solveByLogic(n, next, tier);
    if (r.solved || r.left <= result.left) {
      regions = next;
      result = r;
    }
  }
  if (!result.solved) return null;

  for (let tries = 0; !profile.accept(result.used) && tries < 12 * n; tries++) {
    const a = below(n * n);
    if (treasure[a]) continue;
    const next = moveCell(n, regions, a, below);
    if (!next) continue;
    const r = solveByLogic(n, next, profile.maxTier);
    if (r.solved) {
      regions = next;
      result = r;
    }
  }
  if (!profile.accept(result.used)) return null;
  return { regions, solution, used: result.used };
}

/**
 * Generates a level.
 *
 * @param {{ size: number, difficulty: string, seed: string }} options
 * @returns {{
 *   version: number, size: number, difficulty: string, seed: string,
 *   code: string,        // "1-8-hard-K7QX2MP", see parseLevelCode
 *   regions: number[],   // size * size region numbers, row by row
 *   solution: number[],  // solution[row] = column of the treasure
 *   steps: number[],     // steps[tier] = deductions of that tier needed
 * }}
 */
export function generateLevel({ size, difficulty, seed }) {
  if (!ALL_SIZES.includes(size)) throw new RangeError(`Unknown size: ${size}`);
  if (!DIFFICULTIES.includes(difficulty)) throw new RangeError(`Unknown difficulty: ${difficulty}`);
  const cleanSeed = normalizeSeed(seed);
  if (!cleanSeed) throw new RangeError('Seed needs at least one letter or digit');
  const code = formatLevelCode({ size, difficulty, seed: cleanSeed });
  const below = createRandom(code);
  for (;;) {
    const built = tryBuild(size, PROFILES[difficulty], below);
    if (!built) continue;
    return {
      version: GENERATOR_VERSION,
      size,
      difficulty,
      seed: cleanSeed,
      code,
      regions: Array.from(built.regions),
      solution: built.solution,
      steps: built.used,
    };
  }
}

/**
 * Counts solutions by plain search, stopping at `limit`. Shares no code with
 * the logic solver, so tests can use it as an independent check.
 */
export function countSolutions(size, regions, limit = 2) {
  let found = 0;
  const search = (row, cols, regs, last) => {
    if (row === size) {
      found++;
      return;
    }
    for (let c = 0; c < size && found < limit; c++) {
      const g = regions[row * size + c];
      if ((cols >> c) & 1 || (regs >> g) & 1 || Math.abs(c - last) <= 1) continue;
      search(row + 1, cols | (1 << c), regs | (1 << g), c);
    }
  };
  search(0, 0, 0, -9);
  return found;
}

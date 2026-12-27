/** Saves everything the game keeps to a file, and reads such a file back after checking it. */

const isKey = (key) => /^hoardoku[.:][\w.:-]{1,40}$/.test(key);
const MARK = 'Hoardoku progress';

const isCount = (n) => Number.isFinite(n) && n >= 0;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const allCounts = (v) => Object.values(v).every(isCount);
const isDayOrNull = (v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v);
const STAT_FIELDS = ['won', 'lost', 'timed', 'ms', 'mistakes', 'hints'];
const isStat = (v) => isObject(v) && STAT_FIELDS.every((what) => isCount(v[what]));

/* What the game trusts most must have the right shape. */
const SHAPES = {
  'hoardoku.wins': isCount,
  'hoardoku.bests': (v) => isObject(v) && allCounts(v),
  'hoardoku.voyage': (v) => isObject(v) && isCount(v.done) && isObject(v.stars) && allCounts(v.stars),
  'hoardoku.sea': (v) => isObject(v) && isCount(v.sailed) && Array.isArray(v.stars) && allCounts(v.stars),
  'hoardoku.flawless': (v) => isObject(v) && allCounts(v),
  'hoardoku.stats': (v) => isObject(v) && isObject(v.kinds) && Object.values(v.kinds).every(isStat)
    && isDayOrNull(v.since),
  'hoardoku.playtime': (v) => isObject(v) && isCount(v.ms) && isDayOrNull(v.since),
  'hoardoku.runs': (v) => Array.isArray(v) && v.every((r) => Array.isArray(r) && r.length === 4 && /^\d+-[a-z-]+$/.test(r[1]) && [r[0], r[2], r[3]].every(isCount)),
  'hoardoku.hoard': (v) => isObject(v) && isCount(v.worth) && isObject(v.counts)
    && Object.values(v.counts).every((c) => isCount(c) || (Array.isArray(c) && c.every((n) => n === null || isCount(n)))),
  'hoardoku.notebook': (v) => isObject(v) && isObject(v.chapters) && Object.values(v.chapters).every((c) => isObject(c) && allCounts(c)),
  'hoardoku.settings': isObject,
  'hoardoku.audio': isObject,
  'hoardoku.won': Array.isArray,
  'hoardoku.told': Array.isArray,
  'hoardoku.played': Array.isArray,
  'hoardoku.choice': isObject,
  'hoardoku:daily:v1': isObject,
};
/* Unfinished maps stay behind: they are large, and drawn anew in a second. */
const LEFT_OUT = ['hoardoku.saves', 'hoardoku.open'];

export function makeBackup(storage) {
  const data = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (isKey(key) && !LEFT_OUT.includes(key)) data[key] = storage.getItem(key);
  }
  return JSON.stringify({ what: MARK, version: 1, data });
}

/** Returns what to store as { key: text }, or null if this is not a sound copy. */
export function readBackup(text) {
  try {
    const file = JSON.parse(text);
    if (file.what !== MARK || file.version !== 1 || !isObject(file.data)) return null;
    const good = {};
    for (const [key, shape] of Object.entries(SHAPES)) {
      if (!(key in file.data)) continue;
      if (typeof file.data[key] !== 'string' || !shape(JSON.parse(file.data[key]))) return null;
      good[key] = file.data[key];
    }
    return Object.keys(good).length ? good : null;
  } catch {
    return null;
  }
}

export function restoreBackup(good, storage) {
  for (const key of [...LEFT_OUT, ...Object.keys(SHAPES)]) storage.removeItem(key);
  for (const [key, value] of Object.entries(good)) storage.setItem(key, value);
  storage.setItem('hoardoku.seenRules', 'true');
}

/** Everything kept in the browser. All keys start with "hoardoku.". */
const PREFIX = 'hoardoku.';

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Private mode or full storage: the game still works, it just forgets.
  }
}

export const settings = { letters: false, performance: false, ...read('settings', {}) };
export const saveSettings = () => write('settings', settings);

export const getChoice = () => read('choice', { size: 8, difficulty: 'easy' });
export const setChoice = (choice) => write('choice', choice);

export const seenRules = () => read('seenRules', false);
export const markRulesSeen = () => write('seenRules', true);

/* Unfinished games, newest first. */
const MAX_SAVES = 6;
export const getSaves = () => read('saves', []);
export const findSave = (code) => getSaves().find((s) => s.level.code === code);
export function putSave(save) {
  write('saves', [save, ...getSaves().filter((s) => s.level.code !== save.level.code)].slice(0, MAX_SAVES));
}
export function dropSave(code) {
  write('saves', getSaves().filter((s) => s.level.code !== code));
}

/* How often a level was finished or lost, so replays do not set records. */
const MAX_PLAYED = 500;
export const triesOf = (code) => read('played', []).filter((c) => c === code).length;
export const addTry = (code) => write('played', [code, ...read('played', [])].slice(0, MAX_PLAYED));

/* Best times: { "8-easy": 83500 } */
export const getBests = () => read('bests', {});
export const getWins = () => read('wins', 0);

/** Records a win. Returns { best, previous, isRecord }. */
export function recordWin(size, difficulty, timeMs, counts) {
  write('wins', getWins() + 1);
  const bests = getBests();
  const key = `${size}-${difficulty}`;
  const previous = bests[key] ?? null;
  const isRecord = counts && (previous === null || timeMs < previous);
  if (isRecord) {
    bests[key] = timeMs;
    write('bests', bests);
  }
  return { best: bests[key] ?? null, previous, isRecord };
}

/* The hoard: how many of each kind were brought home, and their total worth. */
export const getHoard = () => ({ counts: {}, worth: 0, ...read('hoard', {}) });
export function addToHoard(kinds, worth) {
  const hoard = getHoard();
  for (const kind of kinds) hoard.counts[kind] = (hoard.counts[kind] ?? 0) + 1;
  hoard.worth += worth;
  write('hoard', hoard);
  return hoard;
}

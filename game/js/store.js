/** Everything kept in the browser. All keys start with "hoardoku.". */
const PREFIX = 'hoardoku.';

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

let forgets = false;
/** True when the browser blocks saving. The game still works, it just forgets. */
export const cannotSave = () => forgets;

function write(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    forgets = false;
  } catch {
    forgets = true;
  }
}

export const settings = { letters: false, performance: false, digButton: false, autoCross: false, look: 'voyage', ...read('settings', {}) };
export const saveSettings = () => write('settings', settings);

export const getChoice = () => read('choice', { size: 8, difficulty: 'easy' });
export const setChoice = (choice) => write('choice', choice);

export const seenRules = () => read('seenRules', false);
export const markRulesSeen = () => write('seenRules', true);

/** True the first time it is asked about something. */
export function once(what) {
  const told = read('told', []);
  if (told.includes(what)) return false;
  write('told', [...told, what]);
  return true;
}

/* The map on screen, to come back to after a reload within the hour. */
export const setOpenMap = (key) => write('open', key && { code: key, at: Date.now() });
export function getOpenMap() {
  const open = read('open', null);
  return open && Date.now() - open.at < 3_600_000 ? open.code : null;
}

/* Unfinished games, newest first. Dailies, challenges and the voyage outlive random maps. */
const MAX_RANDOM_SAVES = 6;
const MAX_LINKED_SAVES = 20;
/* A map in ultra hard mode is a game of its own, next to the same map with crosses. */
export const saveKey = ({ level, blind }) => level.code + (blind ? '!' : '');
const isLinked = (s) => s.mode === 'daily' || s.mode === 'challenge' || s.stage !== undefined;
export const getSaves = () => read('saves', []);
export const findSave = (key) => getSaves().find((s) => saveKey(s) === key);
export function putSave(save) {
  const room = { true: MAX_LINKED_SAVES, false: MAX_RANDOM_SAVES };
  write('saves', [save, ...getSaves().filter((s) => saveKey(s) !== saveKey(save))].filter((s) => room[isLinked(s)]-- > 0));
}
export function dropSave(key) {
  write('saves', getSaves().filter((s) => saveKey(s) !== key));
}

/* How often a level was finished or lost, so replays do not set records. */
const MAX_PLAYED = 500;
export const triesOf = (code) => read('played', []).filter((c) => c === code).length;
export const addTry = (code) => write('played', [code, ...read('played', [])].slice(0, MAX_PLAYED));

/* Only the first win of a level brings treasure home. */
export function isFirstWin(code) {
  const won = read('won', []);
  if (won.includes(code)) return false;
  write('won', [code, ...won].slice(0, MAX_PLAYED));
  return true;
}

/* Best times: { "8-easy": 83500, "8-easy-blind": 91200 }. blind is ultra hard mode, without crosses. */
export const kindKey = ({ size, difficulty, blind }) => `${size}-${difficulty}${blind ? '-blind' : ''}`;
export const getBests = () => read('bests', {});
export const getWins = () => read('wins', 0);

/** Records a win. Returns { best, previous, isRecord }. */
export function recordWin(kind, timeMs, counts) {
  write('wins', getWins() + 1);
  const bests = getBests();
  const key = kindKey(kind);
  const previous = bests[key] ?? null;
  const isRecord = counts && (previous === null || timeMs < previous);
  if (isRecord) {
    bests[key] = timeMs;
    write('bests', bests);
  }
  return { best: bests[key] ?? null, previous, isRecord };
}

/* Maps solved without a wrong dig or a hint, in total and in a row. */
export const getFlawless = () => ({ total: 0, run: 0, best: 0, ...read('flawless', {}) });
export function recordFlawless(yes) {
  const f = getFlawless();
  f.run = yes ? f.run + 1 : 0;
  f.total += yes ? 1 : 0;
  f.best = Math.max(f.best, f.run);
  write('flawless', f);
  return f;
}

/* The voyage: how many of its maps are done, and the most stars earned on each. */
export function getVoyage() {
  // Players from before there was a voyage start where their experience puts them.
  return read('voyage', null) ?? { done: Math.min(10, Math.floor(getWins() / 3) * 5), stars: {} };
}
export function recordVoyage(map, stars) {
  const voyage = getVoyage();
  voyage.done = Math.max(voyage.done, map + 1);
  voyage.stars[map] = Math.max(voyage.stars[map] ?? 0, stars);
  write('voyage', voyage);
  return voyage;
}

/* Maps won on the open sea, with the stars of each. */
export const getSea = () => read('sea', { sailed: 0, stars: [] });
export function addToSea(stars) {
  const sea = getSea();
  sea.sailed++;
  sea.stars.push(stars);
  write('sea', sea);
  return sea;
}

/* The hoard: how many of each variant of each kind were brought home, and their total worth. */
export function getHoard() {
  const hoard = { counts: {}, worth: 0, ...read('hoard', {}) };
  // Before there were variants, a count was one number.
  for (const [kind, n] of Object.entries(hoard.counts)) if (typeof n === 'number') hoard.counts[kind] = [n];
  return hoard;
}
/** finds: [[kind, variant], ...] */
export function addToHoard(finds, worth) {
  const hoard = getHoard();
  for (const [kind, variant] of finds) {
    const counts = (hoard.counts[kind] ??= []);
    for (let v = 0; v <= variant; v++) counts[v] ??= 0;
    counts[variant]++;
  }
  hoard.worth += worth;
  write('hoard', hoard);
  return hoard;
}

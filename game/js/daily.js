// Level of the day: which level belongs to a date, saved daily times, and the streak.
// No interface code here. Storage and dates are passed in, so it can be tested.

// GUESS: size and difficulty rise through the week, with an ultra level on Sunday.
// Changing this list also changes past daily levels, so add a start date if it must change.
const WEEK = [
  { size: 12, difficulty: 'hard' }, // Sunday
  { size: 7, difficulty: 'easy' },
  { size: 8, difficulty: 'easy' },
  { size: 8, difficulty: 'medium' },
  { size: 9, difficulty: 'medium' },
  { size: 9, difficulty: 'hard' },
  { size: 10, difficulty: 'hard' }, // Saturday
];

// GUESS: the day changes at midnight on the player's own device (local calendar date).
// Everyone on the same calendar date gets the same level, whatever their time zone.
export function dateKey(date = new Date()) {
  const p = (n, w) => String(n).padStart(w, '0');
  return `${p(date.getFullYear(), 4)}-${p(date.getMonth() + 1, 2)}-${p(date.getDate(), 2)}`;
}

function parseKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return new Date(t).toISOString().slice(0, 10) === key ? t : null; // rejects 2026-02-31
}

export function previousKey(key) {
  return new Date(parseKey(key) - 86400000).toISOString().slice(0, 10);
}

// The level of that date, ready for generateLevel.
export function dailySpec(key) {
  const t = parseKey(key);
  if (t === null) throw new Error(`Not a date: ${key}`);
  return { ...WEEK[new Date(t).getUTCDay()], seed: `DAILY${key.replaceAll('-', '')}` };
}

// The date of a daily level, or null when the level is not a daily one.
export function dailyDateOf({ seed, size, difficulty }) {
  const m = /^DAILY(\d{4})(\d{2})(\d{2})$/.exec(seed);
  if (!m) return null;
  const key = `${m[1]}-${m[2]}-${m[3]}`;
  if (parseKey(key) === null) return null;
  const real = dailySpec(key);
  return real.size === size && real.difficulty === difficulty ? key : null;
}

// All github.io project pages of one owner share localStorage, hence the long name.
const STORE = 'hoardoku:daily:v1';

export function createDailyLog(storage) {
  let memory = {}; // used when the browser refuses to store anything

  function load() {
    try {
      const saved = JSON.parse(storage.getItem(STORE) || '{}');
      const clean = {};
      for (const [key, r] of Object.entries(saved)) {
        if (parseKey(key) !== null && r && Number.isFinite(r.ms) && r.ms > 0) {
          const count = (n) => (Number.isInteger(n) && n >= 0 ? n : 0);
          clean[key] = {
            ms: r.ms,
            onDay: r.onDay === true,
            tries: count(r.tries) || 1,
            mistakes: count(r.mistakes),
            hints: count(r.hints),
          };
        }
      }
      return { ...clean, ...memory };
    } catch {
      return { ...memory };
    }
  }

  return {
    get: (key) => load()[key] || null,

    // GUESS: the first finish is kept and counts for the streak, also after a loss. But only
    // a first try is a competitive time, so `tries` is stored and must be shown with the time.
    // run: { ms, tries, mistakes, hints }
    // startedKey is the date on which play began, so finishing after midnight still counts.
    // Earlier is fine too: a friend further east may share a level before it is your day.
    record(key, { ms, tries, mistakes, hints }, startedKey) {
      const all = load();
      if (all[key]) return { result: all[key], first: false, saved: true };
      const result = { ms: Math.round(ms), onDay: startedKey <= key, tries, mistakes, hints };
      all[key] = result;
      let saved = true;
      try {
        storage.setItem(STORE, JSON.stringify(all));
      } catch {
        memory[key] = result;
        saved = false;
      }
      return { result, first: true, saved };
    },

    // Days in a row, ending today, or yesterday while today's level is still open.
    streak(today) {
      const all = load();
      const done = (k) => Boolean(all[k] && all[k].onDay);
      let key = done(today) ? today : previousKey(today);
      let days = 0;
      while (done(key)) {
        days += 1;
        key = previousKey(key);
      }
      return days;
    },

    // The last seven days, oldest first: [{ key, result }], result null when not found.
    week(today) {
      const all = load();
      const out = [];
      for (let key = today; out.length < 7; key = previousKey(key)) out.unshift({ key, result: all[key] || null });
      return out;
    },

    bestStreak() {
      const all = load();
      let best = 0;
      let run = 0;
      let last = null;
      for (const key of Object.keys(all).filter((k) => all[k].onDay).sort()) {
        run = last !== null && previousKey(key) === last ? run + 1 : 1;
        best = Math.max(best, run);
        last = key;
      }
      return best;
    },
  };
}

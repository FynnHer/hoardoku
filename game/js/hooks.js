/**
 * Meeting point for add-ons (daily level, challenges). They import startLevel
 * and onWin from here and never touch app.js.
 */
let starter = null;
const winListeners = [];

/** Opens a level. `mode`, `title` and `meta` are optional; meta must be JSON. */
export function startLevel({ size, difficulty, seed, mode = 'free', title = '', meta = null }) {
  starter?.({ size, difficulty, seed, mode, title, meta });
}

/**
 * fn receives { code, size, difficulty, seed, mode, meta, timeMs, hintsUsed,
 * mistakes, attempt }. timeMs includes hint penalties. attempt is 1 the first
 * time a level is played on this device, 2 for the next try, and so on.
 */
export function onWin(fn) {
  winListeners.push(fn);
}

export function setStarter(fn) {
  starter = fn;
}

export function announceWin(result) {
  for (const fn of winListeners) {
    try {
      fn(result);
    } catch (error) {
      console.error(error);
    }
  }
}

/**
 * Game events for sound, music and vibration. fn receives (name, detail) and
 * runs inside the touch that caused it, as phones require for sound.
 *
 * tap (any button), start { size, difficulty }, mark, unmark, treasure,
 * region { done, total }, mistake { livesLeft }, undo, hint, win { timeMs },
 * loss, pause, resume, home. One touch can cause several, in that order.
 */
const eventListeners = [];

export function onEvent(fn) {
  eventListeners.push(fn);
}

export function emitEvent(name, detail = {}) {
  for (const fn of eventListeners) {
    try {
      fn(name, detail);
    } catch (error) {
      console.error(error);
    }
  }
}

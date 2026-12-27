/**
 * Meeting point for add-ons (daily level, challenges). They import startLevel
 * and onWin from here and never touch app.js.
 */
let starter = null;
const winListeners = [];

/** Opens a level. `mode`, `title`, `meta` and `blind` (ultra hard, no crosses) are optional; meta must be JSON. */
export function startLevel({ size, difficulty, seed, mode = 'free', title = '', meta = null, blind = false }) {
  starter?.({ size, difficulty, seed, mode, title, meta, blind });
}

/**
 * fn receives { code, size, difficulty, seed, mode, meta, timeMs, hintsUsed,
 * mistakes, attempt, blind }. timeMs includes hint penalties. attempt is 1 the first
 * time a level is played on this device, 2 for the next try, and so on.
 */
export function onWin(fn) {
  winListeners.push(fn);
}

/** Like onWin, for a map that was lost. meta and attempt are the same. */
const lossListeners = [];
export function onLoss(fn) {
  lossListeners.push(fn);
}

export function setStarter(fn) {
  starter = fn;
}

export const announceWin = (result) => announce(winListeners, result);
export const announceLoss = (result) => announce(lossListeners, result);

function announce(listeners, result) {
  for (const fn of listeners) {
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
 * treasure carries { kind, rare, name }: kind is the sound that suits it (coins,
 * gem, goblet, pearl, relic, bell). In performance mode, when <html> has the
 * attribute data-performance, it carries nothing.
 *
 * tap (any button), start { size, difficulty, special }, clear, rank, record, unlock (all three right after win), mark, unmark, treasure,
 * region { done, total }, mistake { livesLeft }, undo, hint, win { timeMs },
 * loss, pause, resume, home, blocked (a field that a found treasure rules out), secret. One touch can cause several, in that order.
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

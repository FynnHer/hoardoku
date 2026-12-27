/**
 * Vibration. Patterns are [buzz, pause, buzz, ...] in milliseconds.
 *
 * Android browsers have the Vibration API. Safari on iPhone has none, but it gives one
 * light tick when a finger taps a real switch control. So on an iPhone we lay invisible
 * switches over the map, the buttons and the settings (see setTicks). Scripts could trigger extra ticks
 * up to about iOS 26.4; newer versions ignore them, which is harmless.
 */
const PATTERNS = {
  tap: [10],
  mark: [14],
  unmark: [10],
  blocked: [18, 40, 18],
  undo: [10, 35, 10],
  clear: [8, 30, 10, 30, 12, 30, 14],
  hint: [22, 98, 12, 118, 14, 116, 20], // the cork, then the three notes
  pause: [16, 60, 16, 60, 30],
  treasure: ({ rare }) => climb(0, rare),
  region: ({ done = 1, total = 8, rare }) => climb(done / total, rare),
  mistake: ({ livesLeft }) => (livesLeft === 1 ? [120, 40, 45, 30, 190, 380, 35, 110, 75] : [120, 40, 45, 30, 190]), // last coin: a heartbeat follows
  start: ({ special }) => [35, 295, 45, ...(SPECIAL_MAPS[special] ?? [])],
  win: () => WIN,
  loss: [280, 420, 130, 870, 95, 905, 60],
  rank: [30, 60, 30, 60, 30, 60, 60, 70, 60, 70, 320],
  record: [20, 45, 30, 45, 40, 45, 140],
  unlock: [25, 60, 45, 60, 70, 60, 200],
  secret: [30, 220, 30, 220, 30, 130, 30, 130, 70, 180, 70],
};
const QUICK = { mark: [10], unmark: [10], blocked: [12], treasure: [28], mistake: [90], win: [60], loss: [120] };

/** After the two bell strokes of a new map, in time with the special map's own sound. */
const SPECIAL_MAPS = {
  golden: [325, ...Array.from({ length: 10 }, (_, i) => [10 + i * 2, 42]).flat(), 60],
  giant: [325, 170, 580, 240],
  cursed: [325, 45, 110, 80, 560, 45, 110, 80],
};

/** Finding a treasure: a run of knocks that gets longer and stronger the fuller the map. Rare finds end in a shimmer. */
function climb(share, rare) {
  const knocks = 2 + Math.round(share * 3);
  const run = Array.from({ length: knocks }, (_, i) => [20 + Math.round(((i + 1) / knocks) * (30 + 50 * share)), 48]).flat();
  return rare ? [...run, 40, 12, 34, 12, 34, 14, 34, 16, 34, 20, 34, 90] : run.slice(0, -1);
}

/** The last treasure, then the rhythm of the winning tune. Its first note sounds 550 ms after the dig. */
const WIN = (() => {
  const last = climb(1);
  const eighth = 135;
  const pattern = [...last, 550 - last.reduce((sum, ms) => sum + ms, 0)];
  let place = 0;
  for (const length of [2, 1, 2, 1, 3, 2, 1, 2, 1, 2, 1, 2, 1, 3, 1, 1, 1, 7]) {
    const on = length === 7 ? 420 : place % 3 === 0 ? 65 : 28;
    pattern.push(on, length * eighth - on);
    place += length;
  }
  return pattern.slice(0, -1);
})();

export const isAppleTouch =
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const hasApi = typeof navigator.vibrate === 'function' && matchMedia('(any-pointer: coarse)').matches;
const hasSwitch = isAppleTouch && 'switch' in HTMLInputElement.prototype;

/** 'full' (patterns), 'limited' (iPhone, a light tick per tap) or 'none'. */
export const support = hasApi ? 'full' : hasSwitch ? 'limited' : 'none';

function tick() {
  const label = document.createElement('label');
  label.hidden = true;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  label.append(input);
  document.head.append(label);
  label.click();
  label.remove();
}

/* ---------- invisible switches for iPhone ---------- */

const COVER = 'haptic-switch';
let ticksOn = false;
let queued = false;

function cover(host) {
  if (host.querySelector(`:scope > .${COVER}`)) return;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.className = COVER;
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  // Pass the tap on once the switch has ticked. The host's own click also submits forms.
  const target = host.matches('label') ? host.querySelector('input') : host;
  input.addEventListener('click', (e) => {
    e.stopPropagation();
    setTimeout(() => target.click());
  });
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.append(input);
}

function coverAll() {
  queued = false;
  if (ticksOn) {
    document.querySelectorAll('button, summary, label.switch').forEach(cover);
    document.querySelectorAll('[role="grid"]').forEach(coverMap);
  }
}

const watcher = new MutationObserver(() => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(coverAll);
});

/* ---------- one tick per field while a finger swipes over the map (iPhone) ---------- */

/**
 * A finger resting on a switch drags its thumb. Safari ticks each time the thumb changes
 * sides. So for every field we slide the whole invisible switch sideways under the finger:
 * the finger is then on the other side of it, and the thumb has to follow.
 * It is four maps wide, so that the swipe itself never crosses its middle.
 * The idea and the sizes come from ios-haptics (MIT License, Copyright (c) 2025 tijn).
 */
const DRAG_READY = 225; // Safari ignores the first moments of a touch
const MAX_OWED = 3;
let touch = null; // { input, since, on, owed, flipped, up }

function place(input, on) {
  input.style.left = on ? '-286%' : '-14%';
}

function coverMap(map) {
  if (map.querySelector(':scope > .haptic-map')) return;
  const frame = document.createElement('div');
  frame.className = 'haptic-map';
  frame.setAttribute('aria-hidden', 'true');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  place(input, false);
  input.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) {
      touch = null; // two thumbs tap, they don't swipe
      return;
    }
    touch = { input, since: performance.now(), on: input.checked, owed: 0, flipped: false, up: false };
    place(input, touch.on);
  }, { passive: true });
  // The game has already marked the field here: pointermove comes before touchmove.
  input.addEventListener('touchmove', payTick, { passive: true });
  const end = () => {
    const { flipped } = touch ?? {};
    touch = null;
    requestAnimationFrame(() => {
      if (touch) return;
      if (flipped) {
        input.removeAttribute('switch'); // forget the drag
        input.setAttribute('switch', '');
      }
      place(input, input.checked);
    });
  };
  input.addEventListener('touchend', end, { passive: true });
  input.addEventListener('touchcancel', end, { passive: true });
  frame.append(input);
  map.append(frame);
}

/** Safari can tick once per finger movement, so ticks still owed wait for the next one. */
function payTick() {
  if (!touch?.owed || performance.now() - touch.since < DRAG_READY) return;
  touch.owed--;
  touch.flipped = true;
  touch.on = !touch.on;
  place(touch.input, touch.on);
  touch.input.getBoundingClientRect(); // makes the move count before Safari looks at this touch
}

if (support === 'limited') {
  // Lifting the finger is a tap, which ticks by itself.
  window.addEventListener('pointerup', () => touch && (touch.up = true), true);
}

/* ---------- one buzz per field on Android ---------- */

const FIELD_BUZZ = 14;
const FIELD_GAP = 26;
let fieldsUntil = 0;

/** A fast finger marks several fields at once. They buzz one after the other instead of as one. */
function buzzField() {
  const now = performance.now();
  const step = FIELD_BUZZ + FIELD_GAP;
  fieldsUntil = Math.min(Math.max(now, fieldsUntil) + step, now + 8 * step);
  const fields = Math.max(1, Math.round((fieldsUntil - now) / step));
  const pattern = Array.from({ length: fields }, () => [FIELD_BUZZ, FIELD_GAP]).flat().slice(0, -1);
  navigator.vibrate(pattern);
  return pattern;
}

/** Turns the iPhone ticks on or off. Does nothing on other devices. */
export function setTicks(on) {
  if (support !== 'limited' || on === ticksOn) return;
  ticksOn = on;
  if (!on) {
    watcher.disconnect();
    document.querySelectorAll(`.${COVER}, .haptic-map`).forEach((cover) => cover.remove());
    touch = null;
    return;
  }
  if (!document.getElementById(`${COVER}-style`)) {
    const style = document.createElement('style');
    style.id = `${COVER}-style`;
    style.textContent = `.${COVER}{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;margin:0!important;padding:0!important;opacity:0!important;z-index:5;touch-action:manipulation;cursor:pointer;-webkit-tap-highlight-color:transparent}
.haptic-map{position:absolute;inset:0;overflow:hidden;overflow:clip;opacity:.01;z-index:5;pointer-events:none}
.haptic-map input{position:absolute;top:0;width:400%;height:100%;margin:0;padding:0;direction:ltr;touch-action:none;pointer-events:auto;cursor:pointer;-webkit-tap-highlight-color:transparent}
button:disabled>.${COVER}{display:none}`;
    document.head.append(style);
  }
  coverAll();
  watcher.observe(document.body, { childList: true, subtree: true });
}

let ticking = [];

/**
 * Plays the vibration for a game event and returns its pattern, or null if there is none.
 * A later call replaces the one still running.
 */
export function vibrate(name, quick = false, detail = {}) {
  const entry = (quick ? QUICK : PATTERNS)[name];
  if (!entry || support === 'none') return null;
  if (name === 'mark' || name === 'unmark') {
    if (support === 'full') return buzzField();
    if (touch && !touch.up) touch.owed = Math.min(MAX_OWED, touch.owed + 1);
    return entry;
  }
  const pattern = typeof entry === 'function' ? entry(detail) : entry;
  if (support === 'full') navigator.vibrate(pattern);
  else tickAlong(pattern);
  return pattern;
}

/** Older iPhones: one extra tick for each later buzz, within the second Safari allows after a tap. */
function tickAlong(pattern) {
  ticking.forEach(clearTimeout);
  ticking = [];
  let at = 0;
  let last = 0;
  pattern.forEach((ms, i) => {
    if (i % 2 === 0 && at - last >= 80 && at < 900) {
      ticking.push(setTimeout(tick, at));
      last = at;
    }
    at += ms;
  });
}

export function stopVibration() {
  if (support === 'full') navigator.vibrate(0);
  ticking.forEach(clearTimeout);
}

/* ---------- bumps: what the hand can't feel, the eye can ---------- */

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const MOVES = {
  region: ({ done = 1, total = 8, rare }) => {
    const size = 1 + 0.008 + 0.014 * (done / total) + (rare ? 0.01 : 0);
    return [[{ transform: 'scale(.988)' }, { transform: `scale(${size})`, offset: 0.35 }, { transform: 'none' }], 260];
  },
  mistake: () => [[0, -7, 6, -4, 3, 0].map((x) => ({ transform: `translate(${x}px, ${Math.abs(x) / 2}px)` })), 340],
  loss: () => [[{ transform: 'none' }, { transform: 'translateY(6px) rotate(-1.2deg)', offset: 0.3 }, { transform: 'translateY(3px) rotate(.8deg)', offset: 0.7 }, { transform: 'none' }], 1600],
};

/** Moves the map a little with the big moments. */
export function bump(name, detail = {}) {
  const map = document.querySelector('[role="grid"]')?.parentElement;
  if (!MOVES[name] || support === 'none' || calm.matches || !map?.animate) return;
  const [frames, duration] = MOVES[name](detail);
  map.animate(frames, { duration, easing: 'ease-out' });
}

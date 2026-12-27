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
  if (!host.matches('[role="grid"]')) {
    // Pass the tap on once the switch has ticked. The host's own click also submits forms.
    const target = host.matches('label') ? host.querySelector('input') : host;
    input.addEventListener('click', (e) => {
      e.stopPropagation();
      setTimeout(() => target.click());
    });
  }
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.append(input);
}

function coverAll() {
  queued = false;
  if (ticksOn) document.querySelectorAll('button, summary, label.switch, [role="grid"]').forEach(cover);
}

const watcher = new MutationObserver(() => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(coverAll);
});

/** While a finger swipes, turning the switch around under it can make it tick once per field. */
function flipMapSwitch() {
  const input = document.querySelector(`[role="grid"] > .${COVER}`);
  if (input) input.style.direction = input.style.direction === 'rtl' ? 'ltr' : 'rtl';
}

/** Turns the iPhone ticks on or off. Does nothing on other devices. */
export function setTicks(on) {
  if (support !== 'limited' || on === ticksOn) return;
  ticksOn = on;
  if (!on) {
    watcher.disconnect();
    document.querySelectorAll(`.${COVER}`).forEach((input) => input.remove());
    return;
  }
  if (!document.getElementById(`${COVER}-style`)) {
    const style = document.createElement('style');
    style.id = `${COVER}-style`;
    style.textContent = `.${COVER}{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;margin:0!important;padding:0!important;opacity:0!important;z-index:5;touch-action:manipulation;cursor:pointer;-webkit-tap-highlight-color:transparent}
[role="grid"]>.${COVER}{touch-action:none}
button:disabled>.${COVER}{display:none}`;
    document.head.append(style);
  }
  coverAll();
  watcher.observe(document.body, { childList: true, subtree: true });
}

let lastLight = 0;

let ticking = [];

/**
 * Plays the vibration for a game event and returns its pattern, or null if there is none.
 * A later call replaces the one still running.
 */
export function vibrate(name, quick = false, detail = {}) {
  const entry = (quick ? QUICK : PATTERNS)[name];
  if (!entry || support === 'none') return null;
  if (name === 'mark' || name === 'unmark') {
    // a swipe marks many fields: keep it to separate light ticks
    const now = performance.now();
    if (now - lastLight < 90) return null;
    lastLight = now;
    if (support === 'limited') flipMapSwitch();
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

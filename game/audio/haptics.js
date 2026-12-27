/**
 * Vibration. Patterns are [buzz, pause, buzz, ...] in milliseconds.
 *
 * Android browsers have the Vibration API. Safari on iPhone has none, but it gives one
 * light tick when a finger taps a real switch control. So on an iPhone we lay invisible
 * switches over the map and the buttons (see setTicks). Scripts could trigger extra ticks
 * up to about iOS 26.4; newer versions ignore them, which is harmless.
 */
const PATTERNS = {
  tap: [10],
  mark: [14],
  unmark: [10],
  blocked: [18, 40, 18],
  undo: [10, 35, 10],
  hint: [14, 50, 22],
  start: [30, 110, 30],
  treasure: [25, 45, 70],
  rare: [25, 40, 35, 40, 50, 40, 130],
  mistake: [110, 50, 170],
  win: [40, 60, 40, 60, 40, 60, 90, 70, 240],
  loss: [260, 90, 360],
  secret: [30, 60, 30, 60, 70, 60, 30, 60, 120],
};
const QUICK = { mark: [10], unmark: [10], blocked: [12], treasure: [28], mistake: [90], win: [60], loss: [120] };
/** Extra ticks for the big moments on older iPhones, on top of the one from the finger. */
const EXTRA_TICKS = { treasure: 1, rare: 2, mistake: 2, win: 3, loss: 2, secret: 3 };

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
  if (host.matches('button')) {
    // Pass the tap on once the switch has ticked. The button's own click also submits forms.
    input.addEventListener('click', (e) => {
      e.stopPropagation();
      setTimeout(() => host.click());
    });
  }
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.append(input);
}

function coverAll() {
  queued = false;
  if (ticksOn) document.querySelectorAll('button, [role="grid"]').forEach(cover);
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

/** A later call replaces the one still running, so the strongest event should come last. */
export function vibrate(name, quick = false) {
  const pattern = (quick ? QUICK : PATTERNS)[name];
  if (!pattern) return;
  if (name === 'mark' || name === 'unmark') {
    // a swipe marks many fields: keep it to separate light ticks
    const now = performance.now();
    if (now - lastLight < 90) return;
    lastLight = now;
  }
  if (support === 'full') {
    navigator.vibrate(pattern);
  } else if (support === 'limited') {
    if (name === 'mark' || name === 'unmark') flipMapSwitch();
    const extra = quick ? 0 : EXTRA_TICKS[name] ?? 0;
    for (let i = 1; i <= extra; i++) setTimeout(tick, i * 120);
  }
}

export function stopVibration() {
  if (support === 'full') navigator.vibrate(0);
}

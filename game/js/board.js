import { paintChart } from './chart.js';
import { sprite } from './treasures.js';

/** Draws the map and turns touches into cell actions. Knows no game rules. */

export const EMPTY = 0;
export const MARK = 1;
export const CHEST = 2;
export const SKULL = 3;

const SYMBOL = { [MARK]: 'cross', [SKULL]: 'wrong' };
const STATE_NAME = ['unknown', 'marked empty', 'treasure', 'wrong dig'];

/* Flat, and at least 15 apart (CIELAB) for normal and for red-green colour-blind eyes. */
const PALETTE = [
  ['red', '#e04058'],
  ['yellow', '#ebc42f'],
  ['dark blue', '#27519f'],
  ['green', '#86dd7c'],
  ['pink', '#f5b9b8'],
  ['light blue', '#5eb3ea'],
  ['brown', '#713418'],
  ['magenta', '#9b447b'],
  ['orange', '#ec8c3c'],
  ['teal', '#17997a'],
  ['grey', '#999cac'],
  ['violet', '#8f6ade'],
  ['black', '#3b3a44'],
  ['olive', '#876a20'],
];

/* How the colours look with normal sight, without red cones and without green cones. */
const EYES = [
  [1, 0, 0, 0, 1, 0, 0, 0, 1],
  [0.152, 1.053, -0.205, 0.115, 0.786, 0.099, -0.004, -0.048, 1.052],
  [0.367, 0.861, -0.228, 0.28, 0.673, 0.047, -0.012, 0.043, 0.969],
];
const SEEN = PALETTE.map(([, hex]) => {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return EYES.map((m) => [0, 3, 6].map((r) => m[r] * rgb[0] + m[r + 1] * rgb[1] + m[r + 2] * rgb[2]));
});
const colourGap = (a, b) => Math.min(...EYES.map((_, e) => Math.hypot(...SEEN[a][e].map((v, i) => v - SEEN[b][e][i]))));

/** Swaps colours until neighbouring regions look as different as possible. */
const DARK = { 'dark blue': 0.6, brown: 1, magenta: 0.4, black: 1, olive: 0.5 };

function assignColours(size, regions) {
  const fields = new Array(size).fill(0);
  for (const g of regions) fields[g]++;
  const borders = new Set();
  regions.forEach((g, a) => {
    if (a % size < size - 1 && regions[a + 1] !== g) borders.add([g, regions[a + 1]].sort((x, y) => x - y).join());
    if (a + size < regions.length && regions[a + size] !== g) borders.add([g, regions[a + size]].sort((x, y) => x - y).join());
  });
  const pairs = [...borders].map((b) => b.split(',').map(Number));
  const colour = Array.from({ length: size }, (_, i) => i);
  const clash = () => pairs.reduce((sum, [a, b]) => sum + 1e6 / colourGap(colour[a], colour[b]) ** 2, 0)
    // Dark colours go to small regions, so that no map looks gloomy.
    + colour.reduce((sum, k, g) => sum + (DARK[PALETTE[k][0]] ?? 0) * fields[g] * (900 / regions.length), 0);
  let now = clash();
  for (let improved = true; improved; ) {
    improved = false;
    for (let i = 0; i < size; i++) {
      for (let j = i + 1; j < size; j++) {
        [colour[i], colour[j]] = [colour[j], colour[i]];
        const next = clash();
        if (next < now - 1e-9) {
          now = next;
          improved = true;
        } else {
          [colour[i], colour[j]] = [colour[j], colour[i]];
        }
      }
    }
  }
  return colour;
}

/**
 * handlers: tap(cell, time of touch), dig(cell) from the keyboard or a held field, stroke(cell, value, first) while dragging,
 * strokeEnd(), stateOf(cell). treasureArt(cell) gives the
 * drawing of what was found there.
 */
export function createBoard(root, handlers) {
  let size = 0;
  let regions = [];
  let colours = [];
  let cells = [];
  let flat = false;
  let letters = false;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');

  function redraw() {
    if (cells.length) paintChart(canvas, size, regions, colourOf, flat ? null : (g) => colours[g]);
  }

  function show(level, options) {
    letGoAll();
    ({ size, regions } = level);
    ({ letters, flat = false } = options);
    colours = assignColours(size, regions);
    root.style.setProperty('--n', size);
    root.classList.remove('won', 'hinting');
    root.classList.toggle('letters', options.letters);
    cells = regions.map((g, a) => {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.setAttribute('role', 'gridcell');
      cell.tabIndex = a === 0 ? 0 : -1;
      if (DARK[PALETTE[colours[g]][0]]) cell.classList.add('dark');
      cell.dataset.letter = String.fromCharCode(65 + colours[g]);
      return cell;
    });
    const rows = Array.from({ length: size }, (_, r) => {
      const row = document.createElement('div');
      row.className = 'row';
      row.setAttribute('role', 'row');
      row.append(...cells.slice(r * size, (r + 1) * size));
      return row;
    });
    root.replaceChildren(canvas, ...rows);
    redraw();
    cells.forEach((_, a) => paint(a, EMPTY));
  }

  function paint(a, state) {
    const cell = cells[a];
    cell.dataset.state = state;
    cell.innerHTML = state === EMPTY ? '' : state === CHEST ? handlers.treasureArt(a) || sprite('chest0') : `<svg aria-hidden="true"><use href="#${SYMBOL[state]}"/></svg>`;
    const row = Math.floor(a / size) + 1;
    cell.setAttribute('aria-label', `Row ${row}, column ${(a % size) + 1}, ${colourName(regions[a])}, ${STATE_NAME[state]}`);
  }

  const colourName = (g) => `the ${PALETTE[colours[g]][0]} region${letters ? ` (${String.fromCharCode(65 + colours[g])})` : ''}`;
  const colourOf = (g) => PALETTE[colours[g]][1];

  function highlight(area = [], focus = []) {
    root.classList.toggle('hinting', area.length > 0);
    const inArea = new Set(area);
    const inFocus = new Set(focus);
    cells.forEach((cell, a) => {
      cell.classList.toggle('area', inArea.has(a));
      cell.classList.toggle('focus', inFocus.has(a));
    });
  }

  function shake(a, how = 'shake') {
    cells[a].classList.remove(how);
    void cells[a].offsetWidth;
    cells[a].classList.add(how);
    cells[a].addEventListener('animationend', () => cells[a]?.classList.remove(how), { once: true });
  }

  /** The moment a treasure comes out of the ground. */
  function unearth(a, rarity) {
    const cell = cells[a];
    cell.classList.add('fresh', `r${rarity}`);
    const dirt = Array.from({ length: 9 }, (_, i) => {
      const angle = Math.PI * (1.08 + (i / 8) * 0.84);
      const far = 70 + Math.random() * 70;
      return `<i style="--x:${Math.round(Math.cos(angle) * far)}%;--y:${Math.round(Math.sin(angle) * far)}%"></i>`;
    });
    cell.insertAdjacentHTML('beforeend', `<span class="dirt">${dirt.join('')}</span>`);
    setTimeout(() => {
      cell.classList.remove('fresh');
      cell.querySelector('.dirt')?.remove();
    }, 1000);
  }

  /** Treasures hop one after the other, top to bottom. */
  function celebrate() {
    let i = 0;
    for (const cell of cells) if (cell.dataset.state === String(CHEST)) cell.style.setProperty('--hop', `${i++ * 70}ms`);
    root.classList.add('won');
  }

  /* Touch, mouse and pen */

  const DRIFT = 10; // a finger may slip this far, in pixels, and still tap
  const HOLD_MS = 480; // holding a field digs, for hands that find a double tap hard
  const presses = new Map(); // two thumbs may tap at once, but only one finger swipes
  let lastPointer = -Infinity;

  function cellAt(x, y) {
    const box = root.getBoundingClientRect();
    const c = Math.floor(((x - box.left - root.clientLeft) / root.clientWidth) * size);
    const r = Math.floor(((y - box.top - root.clientTop) / root.clientHeight) * size);
    return r >= 0 && c >= 0 && r < size && c < size ? r * size + c : -1;
  }

  /** Ends a press and returns it, if there was one. */
  function letGo(id) {
    const press = presses.get(id);
    if (!press) return null;
    stopHolding(press);
    presses.delete(id);
    return press;
  }

  /**
   * Phones do not always say that a finger left, for example when the app closes under it.
   * A press left behind would count as a second finger and stop all sliding and holding.
   */
  function letGoAll(ids = [...presses.keys()]) {
    let slid = false;
    for (const id of ids) if ((letGo(id)?.value ?? null) !== null) slid = true;
    if (slid) handlers.strokeEnd();
  }

  function stopHolding({ ring, hold, start }) {
    clearTimeout(ring);
    clearTimeout(hold);
    cells[start]?.classList.remove('holding');
  }

  root.addEventListener('pointerdown', (e) => {
    lastPointer = e.timeStamp;
    if (e.isPrimary) letGoAll(); // the first finger on the glass, so no other can still be there
    if (e.button > 0 || presses.size > 1) return;
    const cell = cellAt(e.clientX, e.clientY);
    if (cell < 0) return;
    try {
      root.setPointerCapture(e.pointerId);
    } catch {
      // The finger is already gone again. Its tap still counts.
    }
    const ring = setTimeout(() => cells[cell]?.classList.add('holding'), 160);
    const hold = setTimeout(() => {
      const press = presses.get(e.pointerId);
      if (!press || press.value !== null || presses.size > 1) return;
      letGo(e.pointerId);
      handlers.dig(cell);
    }, HOLD_MS);
    presses.set(e.pointerId, { ring, hold, start: cell, at: e.timeStamp, from: [e.clientX, e.clientY], x: e.clientX, y: e.clientY, last: cell, value: null });
  });

  root.addEventListener('pointermove', (e) => {
    const press = presses.get(e.pointerId);
    if (!press) return;
    if (press.value === null) {
      if (presses.size > 1) return;
      const far = Math.hypot(e.clientX - press.from[0], e.clientY - press.from[1]);
      if (far < Math.max(DRIFT, root.clientWidth / size / 3)) return;
      stopHolding(press);
    }
    // Walk along the line so that a fast swipe does not skip cells.
    const steps = Math.ceil(Math.hypot(e.clientX - press.x, e.clientY - press.y) / 8);
    for (let i = 1; i <= steps; i++) {
      const cell = cellAt(press.x + ((e.clientX - press.x) * i) / steps, press.y + ((e.clientY - press.y) * i) / steps);
      if (cell < 0 || cell === press.last) continue;
      if (press.value === null) {
        press.value = handlers.stateOf(press.start) === MARK ? EMPTY : MARK;
        handlers.stroke(press.start, press.value, true);
      }
      handlers.stroke(cell, press.value, false);
      press.last = cell;
    }
    press.x = e.clientX;
    press.y = e.clientY;
  });

  root.addEventListener('pointerup', (e) => {
    lastPointer = e.timeStamp;
    const press = letGo(e.pointerId);
    if (!press) return;
    if (press.value === null) handlers.tap(press.start, press.at);
    else handlers.strokeEnd();
  });

  root.addEventListener('pointercancel', (e) => {
    if ((letGo(e.pointerId)?.value ?? null) !== null) handlers.strokeEnd();
  });

  // Whatever the phone kept to itself: without a finger on the glass, or in the background, nothing is pressed.
  for (const type of ['touchend', 'touchcancel']) {
    addEventListener(type, (e) => {
      const ids = [...presses.keys()];
      if (!e.touches.length && ids.length) setTimeout(letGoAll, 0, ids); // pointerup goes first
    }, { capture: true, passive: true });
  }
  addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) letGoAll([...presses.keys()].slice(0, -1));
  }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => letGoAll());
  addEventListener('pagehide', () => letGoAll());
  addEventListener('blur', () => letGoAll());
  root.addEventListener('lostpointercapture', (e) => {
    if ((letGo(e.pointerId)?.value ?? null) !== null) handlers.strokeEnd();
  });

  // Screen readers and switch controls click without touching.
  root.addEventListener('click', (e) => {
    const a = cells.indexOf(e.target.closest('.cell'));
    if (a < 0 || e.timeStamp - lastPointer <= 700) return;
    handlers.tap(a);
    handlers.assist();
  });
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  /* Keyboard */

  root.addEventListener('keydown', (e) => {
    const a = cells.indexOf(document.activeElement);
    if (a < 0) return;
    const move = { ArrowUp: -size, ArrowDown: size, ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (move) {
      const sameRow = Math.floor((a + move) / size) === Math.floor(a / size);
      if (cells[a + move] && (Math.abs(move) > 1 || sameRow)) {
        cells[a].tabIndex = -1;
        cells[a + move].tabIndex = 0;
        cells[a + move].focus();
      }
    } else if (e.key === ' ') {
      handlers.tap(a);
    } else if (e.key === 'Enter') {
      handlers.dig(a);
    } else {
      return;
    }
    e.preventDefault();
  });

  let width = 0; // repaint when the board changes size
  new ResizeObserver(() => {
    if (root.clientWidth && root.clientWidth !== width) redraw();
    width = root.clientWidth;
  }).observe(root);

  /** Gives the keyboard the field it last had. */
  const focus = () => cells.find((cell) => cell.tabIndex === 0)?.focus({ preventScroll: true });

  /** Shows a finger doing something at a field: 'tap', 'double' or 'swipe'. null takes it away. */
  function point(a, how) {
    root.querySelector('.finger')?.remove();
    if (a === null) return;
    const finger = document.createElement('span');
    finger.className = `finger ${how}`;
    finger.innerHTML = '<svg viewBox="0 0 40 48" aria-hidden="true"><path d="M14 4c3 0 4 2 4 5v12l1-3c1-3 6-2 6 1v2c1-3 6-2 6 1v3c1-2 5-1 5 2v9c0 7-4 11-11 11h-3c-5 0-8-3-10-7L4 30c-2-4 3-6 5-3l1 2V9c0-3 1-5 4-5z" fill="#fff6dc" stroke="#2b170d" stroke-width="2.4" stroke-linejoin="round"/></svg>';
    cells[a].append(finger);
  }

  const boxOf = (a) => cells[a].getBoundingClientRect();

  return { focus, point, boxOf, show, paint, highlight, shake, unearth, celebrate, colourName, colourOf };
}

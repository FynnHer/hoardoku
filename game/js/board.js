import { paintChart } from './chart.js';

/** Draws the map and turns touches into cell actions. Knows no game rules. */

export const EMPTY = 0;
export const MARK = 1;
export const CHEST = 2;
export const SKULL = 3;

const SYMBOL = { [MARK]: 'cross', [CHEST]: 'chest', [SKULL]: 'wrong' };
const STATE_NAME = ['unknown', 'marked empty', 'treasure', 'wrong dig'];

/* Flat and far apart, and all dark enough for a white cross. */
const PALETTE = [
  ['red', '#d8504c'],
  ['yellow', '#e9b92f'],
  ['dark blue', '#4a5f9e'],
  ['green', '#6cbf5b'],
  ['pink', '#f79cc0'],
  ['light blue', '#5fb9ef'],
  ['brown', '#9a6844'],
  ['magenta', '#b8529f'],
  ['orange', '#f0893a'],
  ['teal', '#1f8f86'],
  ['grey', '#8d99a3'],
  ['violet', '#8f6fe0'],
  ['black', '#3b3a44'],
  ['olive', '#94943a'],
];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function colourGap(a, b) {
  const x = rgb(PALETTE[a][1]);
  const y = rgb(PALETTE[b][1]);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** Swaps colours until neighbouring regions look as different as possible. */
function assignColours(size, regions) {
  const borders = new Set();
  regions.forEach((g, a) => {
    if (a % size < size - 1 && regions[a + 1] !== g) borders.add([g, regions[a + 1]].sort((x, y) => x - y).join());
    if (a + size < regions.length && regions[a + size] !== g) borders.add([g, regions[a + size]].sort((x, y) => x - y).join());
  });
  const pairs = [...borders].map((b) => b.split(',').map(Number));
  const colour = Array.from({ length: size }, (_, i) => i);
  const clash = () => pairs.reduce((sum, [a, b]) => sum + 1e6 / colourGap(colour[a], colour[b]) ** 2, 0);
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
 * handlers: tap(cell), dig(cell) from the keyboard, stroke(cell, value, first) while dragging,
 * strokeEnd(), stateOf(cell). treasureArt(cell) gives the
 * drawing of what was found there.
 */
export function createBoard(root, handlers) {
  let size = 0;
  let regions = [];
  let colours = [];
  let cells = [];
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');

  function redraw() {
    if (cells.length) paintChart(canvas, size, regions, colourOf);
  }

  function show(level, options) {
    ({ size, regions } = level);
    colours = assignColours(size, regions);
    root.style.setProperty('--n', size);
    root.classList.remove('won');
    root.classList.toggle('letters', options.letters);
    cells = regions.map((g, a) => {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.setAttribute('role', 'gridcell');
      cell.tabIndex = a === 0 ? 0 : -1;
      cell.dataset.letter = String.fromCharCode(65 + colours[g]);
      return cell;
    });
    root.replaceChildren(canvas, ...cells);
    redraw();
    cells.forEach((_, a) => paint(a, EMPTY));
  }

  function paint(a, state) {
    const cell = cells[a];
    cell.dataset.state = state;
    cell.innerHTML = state === EMPTY ? '' : (state === CHEST && handlers.treasureArt(a)) || `<svg aria-hidden="true"><use href="#${SYMBOL[state]}"/></svg>`;
    const row = Math.floor(a / size) + 1;
    cell.setAttribute('aria-label', `Row ${row}, column ${(a % size) + 1}, ${colourName(regions[a])}, ${STATE_NAME[state]}`);
  }

  const colourName = (g) => `the ${PALETTE[colours[g]][0]} region`;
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

  let press = null;

  function cellAt(x, y) {
    const box = root.getBoundingClientRect();
    const c = Math.floor(((x - box.left - root.clientLeft) / root.clientWidth) * size);
    const r = Math.floor(((y - box.top - root.clientTop) / root.clientHeight) * size);
    return r >= 0 && c >= 0 && r < size && c < size ? r * size + c : -1;
  }

  root.addEventListener('pointerdown', (e) => {
    if (press || e.button > 0) return;
    const cell = cellAt(e.clientX, e.clientY);
    if (cell < 0) return;
    root.setPointerCapture(e.pointerId);
    press = { id: e.pointerId, start: cell, x: e.clientX, y: e.clientY, last: cell, value: null };
  });

  root.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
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
    if (!press || e.pointerId !== press.id) return;
    const { start, value } = press;
    press = null;
    if (value === null) handlers.tap(start);
    else handlers.strokeEnd();
  });

  root.addEventListener('pointercancel', () => {
    if (press && press.value !== null) handlers.strokeEnd();
    press = null;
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

  return { show, paint, highlight, shake, unearth, celebrate, colourName, colourOf };
}

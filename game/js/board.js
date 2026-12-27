/** Draws the map and turns touches into cell actions. Knows no game rules. */

export const EMPTY = 0;
export const MARK = 1;
export const CHEST = 2;
export const SKULL = 3;

const SYMBOL = { [MARK]: 'pit', [CHEST]: 'chest', [SKULL]: 'skull' };
const STATE_NAME = ['unknown', 'marked empty', 'treasure', 'wrong dig'];
const HOLD_MS = 450;

const PALETTE = [
  ['red', '#e0604f'],
  ['yellow', '#f5cf52'],
  ['blue', '#5a9be0'],
  ['green', '#67b86a'],
  ['pink', '#f5a6c4'],
  ['purple', '#8a6fc9'],
  ['orange', '#ef9440'],
  ['white', '#f3ecdc'],
  ['turquoise', '#5fcfc4'],
  ['brown', '#9c7153'],
  ['grey', '#93a3ac'],
  ['lime', '#c3dc6a'],
  ['magenta', '#c057a0'],
  ['navy', '#40618f'],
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

/** Outline between regions as one SVG path, in cell units. */
function borderPath(size, regions) {
  let d = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const a = r * size + c;
      if (c < size - 1 && regions[a] !== regions[a + 1]) d += `M${c + 1} ${r}v1`;
      if (r < size - 1 && regions[a] !== regions[a + size]) d += `M${c} ${r + 1}h1`;
    }
  }
  return d;
}

/**
 * handlers: tap(cell), stroke(cell, value, first) while dragging,
 * strokeEnd(), erase(cell) on hold, stateOf(cell).
 */
export function createBoard(root, handlers) {
  let size = 0;
  let regions = [];
  let colours = [];
  let cells = [];

  function show(level, letters) {
    ({ size, regions } = level);
    colours = assignColours(size, regions);
    root.style.setProperty('--n', size);
    root.classList.toggle('letters', letters);
    cells = regions.map((g, a) => {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.setAttribute('role', 'gridcell');
      cell.tabIndex = a === 0 ? 0 : -1;
      cell.style.backgroundColor = PALETTE[colours[g]][1];
      cell.dataset.letter = String.fromCharCode(65 + colours[g]);
      return cell;
    });
    root.replaceChildren(...cells);
    const lines = Array.from({ length: size - 1 }, (_, i) => `M0 ${i + 1}h${size}M${i + 1} 0v${size}`).join('');
    root.insertAdjacentHTML(
      'beforeend',
      `<svg class="lines" viewBox="0 0 ${size} ${size}" aria-hidden="true"><path class="thin" d="${lines}"/><path class="thick" d="${borderPath(size, regions)}"/></svg>`,
    );
    cells.forEach((_, a) => paint(a, EMPTY));
  }

  function paint(a, state) {
    const cell = cells[a];
    cell.dataset.state = state;
    cell.innerHTML = state === EMPTY ? '' : `<svg aria-hidden="true"><use href="#${SYMBOL[state]}"/></svg>`;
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

  function shake(a) {
    cells[a].classList.remove('shake');
    void cells[a].offsetWidth;
    cells[a].classList.add('shake');
  }

  /* Touch, mouse and pen */

  let press = null;

  function cellAt(x, y) {
    const box = root.getBoundingClientRect();
    const c = Math.floor(((x - box.left - root.clientLeft) / root.clientWidth) * size);
    const r = Math.floor(((y - box.top - root.clientTop) / root.clientHeight) * size);
    return r >= 0 && c >= 0 && r < size && c < size ? r * size + c : -1;
  }

  function endPress() {
    clearTimeout(press?.timer);
    press = null;
  }

  root.addEventListener('pointerdown', (e) => {
    if (press || e.button > 0) return;
    const cell = cellAt(e.clientX, e.clientY);
    if (cell < 0) return;
    root.setPointerCapture(e.pointerId);
    press = { id: e.pointerId, start: cell, x: e.clientX, y: e.clientY, last: cell, value: null };
    press.timer = setTimeout(() => {
      if (!press || press.value !== null || handlers.stateOf(cell) !== MARK) return;
      handlers.erase(cell);
      endPress();
    }, HOLD_MS);
  });

  root.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    // Walk along the line so that a fast swipe does not skip cells.
    const steps = Math.ceil(Math.hypot(e.clientX - press.x, e.clientY - press.y) / 8);
    for (let i = 1; i <= steps; i++) {
      const cell = cellAt(press.x + ((e.clientX - press.x) * i) / steps, press.y + ((e.clientY - press.y) * i) / steps);
      if (cell < 0 || cell === press.last) continue;
      if (press.value === null) {
        clearTimeout(press.timer);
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
    endPress();
    if (value === null) handlers.tap(start);
    else handlers.strokeEnd();
  });

  root.addEventListener('pointercancel', () => {
    if (press && press.value !== null) handlers.strokeEnd();
    endPress();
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
    } else if (e.key === 'Enter' || e.key === ' ') {
      handlers.tap(a);
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      if (handlers.stateOf(a) === MARK) handlers.erase(a);
    } else {
      return;
    }
    e.preventDefault();
  });

  return { show, paint, highlight, shake, colourName, colourOf };
}

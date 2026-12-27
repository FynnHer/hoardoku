import { SIZES, ULTRA_SIZES, DIFFICULTIES, formatLevelCode, nextStep } from './generator.js';
import { getLevel, prepareNext, takeNext } from './levels.js';
import { createBoard, EMPTY, MARK, CHEST, SKULL } from './board.js';
import { describeStep, cellsOfUnits } from './hints.js';
import { announceWin, emitEvent, setStarter } from './hooks.js';
import * as store from './store.js';

const LIVES = 3;
const HINTS = 3;
const HINT_PENALTY_MS = 20_000;

const $ = (id) => document.getElementById(id);
const capital = (text) => text[0].toUpperCase() + text.slice(1);

function formatTime(ms) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/* ------------------------------------------------------------------ */
/* Start screen                                                        */
/* ------------------------------------------------------------------ */

const choice = store.getChoice();

const DIFFICULTY_NOTES = {
  easy: 'Short, clear steps. A good place to learn.',
  medium: 'You will need to compare two colours at once.',
  hard: 'Three colours or lines can depend on each other.',
  expert: 'Think a few digs ahead. Never a guess, though.',
};

function chips(root, values, key, label) {
  root.replaceChildren(
    ...values.map((value) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.textContent = label(value);
      chip.setAttribute('aria-pressed', choice[key] === value);
      chip.onclick = () => {
        choice[key] = value;
        store.setChoice(choice);
        renderSetup();
      };
      return chip;
    }),
  );
}

function renderSetup() {
  const sizeLabel = (n) => `${n}×${n}`;
  chips($('sizes'), SIZES, 'size', sizeLabel);
  chips($('ultra-sizes'), ULTRA_SIZES, 'size', sizeLabel);
  chips($('difficulties'), DIFFICULTIES, 'difficulty', capital);
  const best = store.getBests()[`${choice.size}-${choice.difficulty}`];
  $('setup-note').textContent = DIFFICULTY_NOTES[choice.difficulty] + (best ? ` Your best: ${formatTime(best)}.` : '');
  if (!game) prepareNext(choice.size, choice.difficulty);
}

function showHome() {
  emitEvent('home');
  stopGame();
  $('game').hidden = true;
  $('home').hidden = false;
  const [save] = store.getSaves();
  $('continue').hidden = !save;
  if (save) {
    const { size, difficulty } = save.level;
    $('continue-info').textContent = `${save.title || `${size}×${size} ${difficulty}`}, ${formatTime(save.timeMs)} so far`;
    $('continue').onclick = () => openGame({ ...save.level, mode: save.mode, title: save.title, meta: save.meta });
  }
  renderSetup();
  scrollTo(0, 0);
}

/* ------------------------------------------------------------------ */
/* Playing                                                             */
/* ------------------------------------------------------------------ */

let game = null;
let opening = 0; // counts openGame calls, so that a slow one can be dropped

const board = createBoard($('board'), {
  tap,
  stroke,
  strokeEnd: save,
  erase,
  stateOf: (a) => game?.cells[a] ?? EMPTY,
});

async function openGame({ size, difficulty, seed, mode = 'free', title = '', meta = null }) {
  stopGame();
  emitEvent('start', { size, difficulty });
  const ticket = ++opening;
  const code = formatLevelCode({ size, difficulty, seed });
  $('home').hidden = true;
  $('game').hidden = false;
  $('level-title').textContent = title || `${size}×${size} ${difficulty}`;
  $('clock').textContent = '0:00';
  $('board').replaceChildren();
  $('tracker').replaceChildren();
  $('lives').replaceChildren();
  say('');
  renderTools();
  cover('Drawing your map…', false);
  scrollTo(0, 0);

  const saved = store.findSave(code);
  const level = saved?.level ?? (await getLevel({ size, difficulty, seed }));
  if (ticket !== opening) return;

  game = saved ?? {
    level,
    cells: new Array(size * size).fill(EMPTY),
    history: [],
    lives: LIVES,
    hintsUsed: 0,
    timeMs: 0,
    attempt: store.triesOf(code) + 1,
  };
  Object.assign(game, { mode, title, meta: meta ?? saved?.meta ?? null });

  board.show(level, store.settings.letters);
  game.cells.forEach((state, a) => state !== EMPTY && board.paint(a, state));
  renderStatus();
  cover(null);
  startClock();
  save();
  if (!store.seenRules()) {
    store.markRulesSeen();
    stopClock();
    $('rules').showModal();
  }
}

function stopGame() {
  opening++;
  if (game) {
    stopClock();
    save();
  }
  game = null;
}

const treasureAt = (a) => {
  const { size, solution } = game.level;
  return solution[Math.floor(a / size)] === a % size;
};

const cellsWith = (state) => game.cells.flatMap((s, a) => (s === state ? [a] : []));

function canPlay() {
  return game && clockStart !== null;
}

/** Changes cells and remembers how to undo it. */
function change(entries) {
  const undo = [];
  for (const [a, state] of entries) {
    if (game.cells[a] === state) continue;
    undo.push([a, game.cells[a]]);
    game.cells[a] = state;
    board.paint(a, state);
  }
  return undo;
}

function tap(a) {
  if (!canPlay()) return;
  clearHint();
  const state = game.cells[a];
  if (state === EMPTY) {
    game.history.push(change([[a, MARK]]));
    emitEvent('mark');
  } else if (state === MARK) {
    dig(a);
  }
  afterMove();
}

function erase(a) {
  if (!canPlay()) return;
  clearHint();
  game.history.push(change([[a, EMPTY]]));
  emitEvent('unmark');
  afterMove();
}

function stroke(a, value, first) {
  if (!canPlay()) return;
  if (first) {
    clearHint();
    game.history.push([]);
  }
  if (game.cells[a] !== EMPTY && game.cells[a] !== MARK) return;
  const changed = change([[a, value]]);
  game.history.at(-1).push(...changed);
  if (changed.length) emitEvent(value === MARK ? 'mark' : 'unmark');
  renderTools();
}

function undo() {
  if (!canPlay()) return;
  clearHint();
  let entries;
  do entries = game.history.pop();
  while (entries && !entries.length);
  // Digs stay: only cells that are still marked or empty go back.
  for (const [a, before] of (entries ?? []).reverse()) {
    if (game.cells[a] <= MARK) change([[a, before]]);
  }
  emitEvent('undo');
  afterMove();
}

function clearMarks() {
  if (!canPlay()) return;
  clearHint();
  const keep = new Set(store.settings.autoMark ? cellsWith(CHEST).flatMap(ruledOutBy) : []);
  game.history.push(change(cellsWith(MARK).filter((a) => !keep.has(a)).map((a) => [a, EMPTY])));
  afterMove();
}

function dig(a) {
  if (!treasureAt(a)) {
    change([[a, SKULL]]);
    board.shake(a);
    game.lives--;
    emitEvent('mistake', { livesLeft: game.lives });
    say(game.lives === 1 ? 'Nothing here. One coin left.' : 'Nothing here. That dig cost a coin.');
    if (game.lives === 0) lose();
    return;
  }
  change([[a, CHEST]]);
  const done = cellsWith(CHEST).length;
  emitEvent('treasure');
  emitEvent('region', { done, total: game.level.size });
  if (store.settings.autoMark) {
    game.history.push(change(ruledOutBy(a).filter((b) => game.cells[b] === EMPTY).map((b) => [b, MARK])));
  }
  if (done === game.level.size) win();
}

function ruledOutBy(a) {
  const { size, regions } = game.level;
  const r = Math.floor(a / size);
  const c = a % size;
  return regions.flatMap((g, b) => {
    if (a === b) return [];
    const dr = Math.abs(Math.floor(b / size) - r);
    const dc = Math.abs((b % size) - c);
    return dr === 0 || dc === 0 || g === regions[a] || (dr === 1 && dc === 1) ? [b] : [];
  });
}

/* Hints */

function hint() {
  if (!canPlay()) return;
  if (game.pendingHint) {
    applyHint();
    return;
  }
  if (game.hintsUsed >= HINTS) return;

  const { size, regions } = game.level;
  const wrongMark = cellsWith(MARK).find(treasureAt);
  let step;
  let text;
  if (wrongMark !== undefined) {
    step = { place: wrongMark, remove: [], units: [], targets: [] };
    text = 'This mark is wrong. There is a treasure under it.';
  } else {
    step = nextStep(size, regions, cellsWith(CHEST), [...cellsWith(MARK), ...cellsWith(SKULL)]);
    if (step) {
      text = describeStep(step, size, board.colourName);
    } else {
      const place = game.level.solution.map((c, r) => r * size + c).find((a) => game.cells[a] !== CHEST);
      step = { place, remove: [], units: [], targets: [] };
      text = 'There is a treasure here.';
    }
  }
  game.hintsUsed++;
  game.timeMs += HINT_PENALTY_MS;
  game.pendingHint = step;
  const focus = step.place === undefined ? step.remove : [step.place];
  board.highlight([...cellsOfUnits([...step.units, ...step.targets], size, regions), ...focus], focus);
  say(text);
  emitEvent('hint');
  afterMove();
}

function applyHint() {
  const { place, remove } = game.pendingHint;
  clearHint();
  if (place !== undefined) dig(place);
  else game.history.push(change(remove.filter((a) => game.cells[a] === EMPTY).map((a) => [a, MARK])));
  afterMove();
}

function clearHint() {
  if (!game) return;
  game.pendingHint = null;
  board.highlight();
  say('');
}

/* End of a game */

function finish() {
  stopClock();
  store.dropSave(game.level.code);
  store.addTry(game.level.code);
  const done = game;
  game = null;
  renderToolsFor(done);
  return done;
}

function win() {
  renderStatus();
  const done = finish();
  emitEvent('win', { timeMs: done.timeMs });
  const { size, difficulty, seed, code } = done.level;
  const { best, previous, isRecord } = store.recordWin(size, difficulty, done.timeMs, done.attempt === 1);
  const kind = `${size}×${size} ${difficulty}`;
  $('win-time').textContent = formatTime(done.timeMs);
  let info = `${capital(kind)}. `;
  if (isRecord) info += previous ? `New best time, ${formatTime(previous)} before.` : 'Your first best time for this kind of map.';
  else if (done.attempt > 1) info += 'You played this map before, so this time is not a record.';
  else info += `Your best is ${formatTime(best)}.`;
  if (done.hintsUsed) info += ` ${done.hintsUsed} ${done.hintsUsed === 1 ? 'hint' : 'hints'} included.`;
  $('win-info').textContent = info;
  document.querySelector('[data-slot="win"]').replaceChildren();
  announceWin({
    code,
    size,
    difficulty,
    seed,
    mode: done.mode,
    meta: done.meta,
    timeMs: done.timeMs,
    hintsUsed: done.hintsUsed,
    mistakes: LIVES - done.lives,
    attempt: done.attempt,
  });
  $('win-next').onclick = () => nextMap(done);
  $('board').classList.add('won');
  const ticket = opening;
  setTimeout(() => {
    $('board').classList.remove('won');
    if (ticket !== opening) return;
    rainCoins();
    $('win').showModal();
  }, 900);
  prepareNext(size, difficulty);
}

function lose() {
  renderStatus();
  const done = finish();
  emitEvent('loss');
  $('lose-retry').onclick = () => {
    $('lose').close();
    openGame({ ...done.level, mode: done.mode, title: done.title, meta: done.meta });
  };
  $('lose-next').onclick = () => nextMap(done);
  const ticket = opening;
  setTimeout(() => ticket === opening && $('lose').showModal(), 700);
  prepareNext(done.level.size, done.level.difficulty);
}

function nextMap({ level: { size, difficulty } }) {
  $('win').close();
  $('lose').close();
  openGame(takeNext(size, difficulty));
}

function rainCoins() {
  const coins = Array.from({ length: 16 }, (_, i) => {
    const x = (i * 37) % 100;
    return `<svg style="left:${x}%;animation-delay:${(i % 6) * 0.12}s"><use href="#coin"/></svg>`;
  });
  $('win').querySelector('.coins').innerHTML = coins.join('');
}

/* Status, tools and messages */

function say(text) {
  $('message').textContent = text;
}

function renderStatus() {
  if (!game) return;
  const { size, regions } = game.level;
  const found = new Set(cellsWith(CHEST).map((a) => regions[a]));
  $('tracker').innerHTML = Array.from({ length: size }, (_, g) => {
    const chest = found.has(g) ? '<svg><use href="#chest"/></svg>' : '';
    return `<i style="background:${board.colourOf(g)}" class="${found.has(g) ? 'found' : ''}">${chest}</i>`;
  }).join('');
  $('lives').innerHTML = Array.from(
    { length: LIVES },
    (_, i) => `<svg class="${i < game.lives ? '' : 'lost'}"><use href="#coin"/></svg>`,
  ).join('');
  $('lives').setAttribute('aria-label', `${game.lives} of ${LIVES} coins left`);
  renderClock();
  renderTools();
}

function renderTools() {
  renderToolsFor(game);
}

function renderToolsFor(g) {
  const live = g !== null && g === game;
  const left = HINTS - (g?.hintsUsed ?? 0);
  $('undo').disabled = !live || !g.history.some((h) => h.length);
  $('clear').disabled = !live || !g.cells.includes(MARK);
  $('hint').disabled = !live || (left === 0 && !g.pendingHint);
  $('hint').querySelector('span').textContent = live && g.pendingHint ? 'Do it' : 'Hint';
  $('hint').classList.toggle('active', Boolean(live && g.pendingHint));
  $('hint-count').textContent = left;
  $('pause').disabled = !live;
}

function afterMove() {
  if (!game) return;
  renderStatus();
  save();
}

function save() {
  if (!game) return;
  syncClock();
  const { pendingHint, ...rest } = game;
  store.putSave({ ...rest, history: game.history.filter((h) => h.length).slice(-60) });
}

/* Clock: runs only while the map is visible */

let clockStart = null;
let clockTimer = 0;

function syncClock() {
  if (clockStart === null) return;
  const now = performance.now();
  game.timeMs += Math.round(now - clockStart);
  clockStart = now;
}

function renderClock() {
  if (!game) return;
  syncClock();
  $('clock').textContent = formatTime(game.timeMs);
}

function startClock() {
  if (!game || clockStart !== null) return;
  clockStart = performance.now();
  clockTimer = setInterval(renderClock, 250);
  renderClock();
}

function stopClock() {
  renderClock();
  clockStart = null;
  clearInterval(clockTimer);
}

/** Hides the board. text null uncovers it again. */
function cover(text, canResume = true) {
  $('cover').hidden = text === null;
  $('cover').classList.toggle('loading', !canResume);
  $('cover-text').textContent = text ?? '';
  $('resume').hidden = !canResume;
}

function pause() {
  if (!canPlay()) return;
  stopClock();
  save();
  cover('Anchor dropped. The clock is stopped.');
  emitEvent('pause');
  $('resume').focus();
}

function resume() {
  cover(null);
  startClock();
  emitEvent('resume');
}

/* ------------------------------------------------------------------ */
/* Dialogs and buttons                                                 */
/* ------------------------------------------------------------------ */

function renderLog() {
  const bests = store.getBests();
  const head = `<tr><th></th>${DIFFICULTIES.map((d) => `<th scope="col">${capital(d)}</th>`).join('')}</tr>`;
  const rows = [...SIZES, ...ULTRA_SIZES].map((n) => {
    const times = DIFFICULTIES.map((d) => (bests[`${n}-${d}`] ? formatTime(bests[`${n}-${d}`]) : '·'));
    return `<tr><th scope="row">${n}×${n}</th>${times.map((t) => `<td>${t}</td>`).join('')}</tr>`;
  });
  $('log-table').innerHTML = head + rows.join('');
  const wins = store.getWins();
  $('log-info').textContent = wins
    ? `${wins} ${wins === 1 ? 'hoard' : 'hoards'} found so far. Times are kept in this browser only.`
    : 'No hoards found yet. Times are kept in this browser only.';
}

function renderRuleDemo() {
  const map = 'aabbabbbcccdccdd'; // a solved 4 x 4 map
  const chests = [2, 4, 11, 13];
  const colour = { a: '#e0604f', b: '#f5cf52', c: '#5a9be0', d: '#67b86a' };
  $('rule-demo').innerHTML = [...map]
    .map((g, a) => `<i style="background:${colour[g]}"><svg><use href="#${chests.includes(a) ? 'chest' : 'pit'}"/></svg></i>`)
    .join('');
}

$('start').onclick = () => openGame(takeNext(choice.size, choice.difficulty));
$('leave').onclick = showHome;
$('pause').onclick = pause;
$('resume').onclick = resume;
$('undo').onclick = undo;
$('hint').onclick = hint;
$('clear').onclick = clearMarks;
$('help').onclick = () => {
  stopClock();
  $('rules').showModal();
};
$('open-help').onclick = () => $('rules').showModal();
$('open-log').onclick = () => {
  renderLog();
  $('log').showModal();
};
$('open-settings').onclick = () => $('settings').showModal();

$('rules').addEventListener('close', () => {
  if (game && $('cover').hidden) startClock();
});

for (const id of ['win', 'lose']) {
  // Escape or the Android back gesture leads to the start screen.
  $(id).addEventListener('cancel', (e) => {
    e.preventDefault();
    $(id).close();
    showHome();
  });
  $(`${id}-home`).onclick = () => {
    $(id).close();
    showHome();
  };
}

for (const box of document.querySelectorAll('[data-setting]')) {
  box.checked = store.settings[box.dataset.setting];
  box.onchange = () => {
    store.settings[box.dataset.setting] = box.checked;
    store.saveSettings();
  };
}

document.addEventListener(
  'click',
  (e) => e.target.closest('button, summary') && emitEvent('tap'),
  true,
);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
addEventListener('pagehide', save);

setStarter(openGame);
renderRuleDemo();
showHome();

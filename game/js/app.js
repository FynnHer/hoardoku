import { SIZES, ULTRA_SIZES, DIFFICULTIES, formatLevelCode, nextStep } from './generator.js';
import { getLevel, prepareNext, takeNext } from './levels.js';
import { createBoard, EMPTY, MARK, CHEST, SKULL } from './board.js';
import { describeStep, cellsOfUnits } from './hints.js';
import { announceLoss, announceWin, emitEvent, setStarter } from './hooks.js';
import { KINDS, RARITY, SECRET_KIND, drawTreasure, drawingOf, kindOf, nameOf, rankOf, worthOf } from './treasures.js';
import { describeRun } from './challenge.js';
import * as store from './store.js';

const LIVES = 3;
const DOUBLE_TAP_MS = 350;
const HINTS = 3;
const HINT_PENALTY_MS = 20_000;

const HAUL_FACTOR = { easy: 1, medium: 1.5, hard: 2, expert: 3 };

const SPECIAL_SHARE = 1 / 6;
const SPECIALS = {
  golden: {
    name: 'Golden map',
    text: 'A golden map! Every treasure here is rare.',
    maps: [{ size: 7, difficulty: 'medium' }, { size: 8, difficulty: 'medium' }],
    factor: 1,
  },
  giant: {
    name: 'Giant map',
    text: 'A giant map, and its hoard counts double.',
    maps: [{ size: 12, difficulty: 'easy' }, { size: 12, difficulty: 'medium' }],
    factor: 2,
  },
  cursed: {
    name: 'Cursed map',
    text: 'A cursed map! One wrong dig ends it, but its hoard counts triple.',
    maps: [{ size: 7, difficulty: 'easy' }, { size: 8, difficulty: 'easy' }, { size: 8, difficulty: 'medium' }],
    factor: 3,
  },
};

/* A small map whose first treasure follows from two easy steps. */
const FIRST_MAP = { size: 6, difficulty: 'easy', seed: 'FIRST177', mode: 'tutorial', title: 'Your first map' };

const $ = (id) => document.getElementById(id);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const capital = (text) => text[0].toUpperCase() + text.slice(1);

function formatTime(ms, tenths = false) {
  if (tenths) return `${formatTime(ms)}.${Math.floor((ms % 1000) / 100)}`;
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
        prepareNext(choice.size, choice.difficulty);
      };
      return chip;
    }),
  );
}

function renderSetup() {
  const sizeLabel = (n) => String(n);
  chips($('sizes'), SIZES, 'size', sizeLabel);
  chips($('ultra-sizes'), ULTRA_SIZES, 'size', sizeLabel);
  chips($('difficulties'), DIFFICULTIES, 'difficulty', capital);
  const best = store.getBests()[`${choice.size}-${choice.difficulty}`];
  $('setup-note').textContent = DIFFICULTY_NOTES[choice.difficulty] + (best ? ` Your best: ${formatTime(best)}.` : '');
  $('start').textContent = `Play ${choice.size}×${choice.size}, ${choice.difficulty}`;
}

/** Leaves a map the way the phone's back button does. */
function goHome() {
  if (history.state?.map) history.back();
  else showHome();
}

addEventListener('popstate', () => {
  if ($('game').hidden) return;
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  showHome();
});

function showHome() {
  emitEvent('home');
  stopGame();
  $('game').hidden = true;
  $('home').hidden = false;
  const [save] = store.getSaves();
  newcomer = store.getWins() === 0 && !save;
  $('sail').textContent = newcomer ? 'Dig your first treasure' : 'Set sail';
  $('continue').hidden = !save;
  if (save) {
    const { size, difficulty } = save.level;
    $('continue-info').textContent = `${save.title || `${size}×${size} ${difficulty}`}, ${formatTime(save.timeMs)} so far`;
    $('continue').onclick = () => openGame({ ...save.level, mode: save.mode, title: save.title, meta: save.meta });
  }
  renderSetup();
  renderHoard();
  renderLog();
  prepareVoyage();
}

let newcomer = false;

function showTab(name) {
  for (const tab of document.querySelectorAll('[data-tab]')) {
    const on = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', on);
    $(`view-${tab.dataset.tab}`).hidden = !on;
  }
  $('home').dataset.view = name;
}

/* The main button picks the map: tougher as you win more, sometimes special. */

let voyage = null;

function planVoyage() {
  const wins = store.getWins();
  if (wins >= 3 && Math.random() < SPECIAL_SHARE) {
    const special = pick(Object.keys(SPECIALS));
    return { ...pick(SPECIALS[special].maps), special };
  }
  if (wins < 3) return { size: pick([6, 7]), difficulty: 'easy' };
  if (wins < 10) return { size: pick([6, 7, 8, 8]), difficulty: pick(['easy', 'easy', 'medium']) };
  return {
    size: pick([7, 8, 8, 9, 9, 10]),
    difficulty: pick(['easy', 'easy', 'medium', 'medium', 'medium', 'hard', 'hard', 'expert']),
  };
}

function prepareVoyage() {
  voyage ??= planVoyage();
  prepareNext(voyage.size, voyage.difficulty);
}

function takeVoyage() {
  const { size, difficulty, special } = voyage ?? planVoyage();
  voyage = null;
  return { ...takeNext(size, difficulty), special, title: special ? SPECIALS[special].name : '' };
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
  dig: (a) => tryDig(a),
  treasureArt: (a) => !store.settings.performance && game?.finds[a] && drawingOf(game.finds[a]),
  stateOf: (a) => game?.cells[a] ?? EMPTY,
});

async function openGame(options) {
  if (!history.state?.map) history.pushState({ map: true }, '');
  await play(options);
}

async function play({ size, difficulty, seed, mode = 'free', title = '', meta = null, special = null }) {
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
  cover('Unrolling your map…', false);

  const saved = store.findSave(code);
  const level = saved?.level ?? (await getLevel({ size, difficulty, seed }));
  if (ticket !== opening) return;

  game = saved ? { finds: {}, ...saved } : {
    level,
    cells: new Array(size * size).fill(EMPTY),
    history: [],
    finds: {}, // cell: what was dug up there
    special,
    lives: special === 'cursed' ? 1 : LIVES,
    hintsUsed: 0,
    timeMs: 0,
    attempt: store.triesOf(code) + 1,
  };
  Object.assign(game, { mode, title, meta: meta ?? saved?.meta ?? null });

  board.show(level, { letters: store.settings.letters });
  game.cells.forEach((state, a) => state !== EMPTY && board.paint(a, state));
  renderStatus();
  cover(null);
  startClock();
  save();
  if (game.special && !game.cells.some(Boolean)) say(SPECIALS[game.special].text);
  if (mode === 'tutorial') {
    store.markRulesSeen();
    guide();
  } else if (!store.seenRules()) {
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

/** True if a treasure that was already found rules this field out. */
const knownEmpty = (a) => cellsWith(CHEST).some((t) => ruledOutBy(t).includes(a));

/** What an undo step would still change. Digs stay. */
const undoable = (entries) => entries.filter(([a, before]) => game.cells[a] <= MARK && game.cells[a] !== before);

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

let lastTap = { cell: -1, at: 0 };

/** One tap sets or removes a mark. A quick second tap on the same field digs. */
function tap(a) {
  if (!canPlay()) return;
  const now = performance.now();
  if (lastTap.cell === a && now - lastTap.at < DOUBLE_TAP_MS) {
    lastTap.cell = -1;
    tryDig(a);
    return;
  }
  lastTap = { cell: a, at: now };
  if (game.cells[a] > MARK) return;
  clearHint();
  const marking = game.cells[a] === EMPTY;
  game.history.push(change([[a, marking ? MARK : EMPTY]]));
  emitEvent(marking ? 'mark' : 'unmark');
  afterMove();
}

function tryDig(a) {
  if (!canPlay() || game.cells[a] > MARK) return;
  if (knownEmpty(a)) {
    change([[a, MARK]]);
    board.shake(a, 'nudge');
    emitEvent('blocked');
  } else {
    clearHint();
    dig(a);
  }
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
  let entries = [];
  while (game.history.length && !entries.length) entries = undoable(game.history.pop());
  change(entries.reverse());
  emitEvent('undo');
  afterMove();
}

function clearMarks() {
  if (!canPlay()) return;
  clearHint();
  game.history.push(change(cellsWith(MARK).map((a) => [a, EMPTY])));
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
  const onThisMap = Object.values(game.finds).map((f) => f.kind);
  const owned = store.getHoard().counts;
  const last = onThisMap.length === game.level.size - 1;
  const find = drawTreasure(onThisMap, owned, game.level.difficulty, game.special === 'golden' || (last && !game.hintsUsed && !game.cells.includes(SKULL)));
  game.finds[a] = find;
  change([[a, CHEST]]);
  const done = cellsWith(CHEST).length;
  if (store.settings.performance) {
    emitEvent('treasure');
  } else {
    const { rarity, sound, id } = kindOf(find);
    board.unearth(a, rarity);
    sayFind(find, !owned[id] && !onThisMap.includes(id));
    emitEvent('treasure', { kind: sound, rare: rarity > 1, name: id });
  }
  emitEvent('region', { done, total: game.level.size });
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

/** Walks a new player through the first treasure, one step at a time. */
function guide() {
  if (!game || game.mode !== 'tutorial') return;
  if (cellsWith(CHEST).length) {
    if (!game.guided) say('Now cross out its row, its column and every field around it. Swipe to mark many at once. Stuck? Tap Hint.');
    game.guided = true;
    return;
  }
  const { size, regions } = game.level;
  const step = nextStep(size, regions, [], [...cellsWith(MARK).filter((a) => !treasureAt(a)), ...cellsWith(SKULL)]);
  const focus = step.place === undefined ? step.remove : [step.place];
  board.highlight([...cellsOfUnits([...step.units, ...step.targets], size, regions), ...focus], focus);
  const todo = step.place === undefined ? 'Tap the framed fields once to cross them out.' : 'Double tap it to dig.';
  say(`${describeStep(step, size, board.colourName)} ${todo}`);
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
  const { size, difficulty } = done.level;
  const { best, previous, isRecord } = store.recordWin(size, difficulty, done.timeMs, done.attempt === 1 && done.mode !== 'tutorial');
  const kind = `${size}×${size} ${difficulty}`;
  $('win-time').textContent = formatTime(done.timeMs, store.settings.performance);
  let info = `${capital(kind)}. `;
  if (done.mode === 'tutorial') info = 'Your first hoard. Now pick any map you like.';
  else if (isRecord) info += previous ? `New best time, ${formatTime(previous)} before.` : 'Your first best time for this kind of map.';
  else if (done.attempt > 1) info += 'You played this map before, so this time is not a record.';
  else info += `Your best is ${formatTime(best)}.`;
  if (done.hintsUsed) info += ` ${done.hintsUsed} ${done.hintsUsed === 1 ? 'hint' : 'hints'} included.`;
  $('win-info').textContent = info;
  renderHaul(done);
  document.querySelector('[data-slot="win"]').replaceChildren();
  announceWin(resultOf(done));
  $('win-next').onclick = () => nextMap(done);
  const up = done.mode === 'custom' ? harder(done.level) : null;
  $('win-harder').hidden = !up;
  if (up) {
    $('win-harder').textContent = `Something harder: ${up.size}×${up.size}, ${up.difficulty}`;
    $('win-harder').onclick = () => {
      Object.assign(choice, up);
      store.setChoice(choice);
      nextMap({ level: up, mode: 'custom' });
    };
  }
  const fast = store.settings.performance;
  if (!fast) board.celebrate();
  const ticket = opening;
  setTimeout(() => {
    if (ticket !== opening) return;
    if (!fast) rainCoins();
    $('win').showModal();
    $('win-next').focus();
  }, fast ? 0 : 1500);
  prepareAfter(done);
}

function resultOf(done) {
  const { code, size, difficulty, seed } = done.level;
  const { mode, meta, timeMs, hintsUsed, attempt } = done;
  return { code, size, difficulty, seed, mode, meta, timeMs, hintsUsed, mistakes: done.cells.filter((c) => c === SKULL).length, attempt };
}

/** The next step up from a kind of map, or null at the very top. */
function harder({ size, difficulty }) {
  const d = DIFFICULTIES.indexOf(difficulty);
  if (d < DIFFICULTIES.length - 1) return { size, difficulty: DIFFICULTIES[d + 1] };
  const bigger = [...SIZES, ...ULTRA_SIZES].find((n) => n > size);
  return bigger ? { size: bigger, difficulty: 'hard' } : null;
}

function lose() {
  renderStatus();
  const done = finish();
  const target = done.meta?.target;
  $('lose-reason').textContent = done.special === 'cursed' ? 'The curse struck, and the crew has fled without the treasure.' : 'Three wrong digs, and the crew has turned back without the treasure.';
  $('lose-target').textContent = target ? `Time to beat: ${describeRun(target)}.` : '';
  emitEvent('loss');
  announceLoss(resultOf(done));
  $('lose-retry').onclick = () => {
    $('lose').close();
    openGame({ ...done.level, mode: done.mode, title: done.title, meta: done.meta, special: done.special });
  };
  $('lose-next').onclick = () => nextMap(done);
  const ticket = opening;
  setTimeout(() => ticket === opening && $('lose').showModal(), 700);
  prepareAfter(done);
}

function nextMap({ level: { size, difficulty }, mode }) {
  $('win').close();
  $('lose').close();
  openGame(mode === 'custom' ? { ...takeNext(size, difficulty), mode } : takeVoyage());
}

function prepareAfter({ level: { size, difficulty }, mode }) {
  if (mode === 'custom') prepareNext(size, difficulty);
  else prepareVoyage();
}

function rainCoins() {
  const coins = Array.from({ length: 16 }, (_, i) => {
    const x = (i * 37) % 100;
    return `<svg style="left:${x}%;animation-delay:${(i % 6) * 0.12}s"><use href="#coin"/></svg>`;
  });
  $('win').querySelector('.coins').innerHTML = coins.join('');
}

/** Brings the finds of a won map home and shows them on the win sheet. */
function renderHaul({ finds, level, special }) {
  const list = Object.values(finds);
  const before = store.getHoard();
  const worth = Math.round(list.reduce((sum, f) => sum + worthOf(f), 0) * HAUL_FACTOR[level.difficulty] * (SPECIALS[special]?.factor ?? 1));
  const after = store.addToHoard(list.map((f) => f.kind), worth);
  const isNew = (f) => !before.counts[f.kind];
  $('haul').innerHTML = list
    .sort((a, b) => kindOf(b).rarity - kindOf(a).rarity)
    .map((f) => `<li class="r${kindOf(f).rarity}${isNew(f) ? ' new' : ''}" title="${nameOf(f)}">${drawingOf(f)}</li>`)
    .join('');
  const rank = rankOf(after.worth);
  const promoted = rank.name !== rankOf(before.worth).name;
  $('haul-text').textContent = promoted
    ? `Worth ${worth}. You are now ${rank.name}!`
    : `Worth ${worth}.${rank.next ? ` ${rank.missing} more to become ${rank.next}.` : ''}`;
  $('haul-text').classList.toggle('promoted', promoted);
  $('haul-bar').style.setProperty('--share', rank.share);
}

function renderHoard() {
  const { counts, worth } = store.getHoard();
  const rank = rankOf(worth);
  const seen = KINDS.filter((k) => counts[k.id]).length;
  $('rank-name').textContent = rank.name;
  $('rank-bar').style.setProperty('--share', rank.share);
  $('hoard-info').textContent = `${seen} of ${KINDS.length} treasures. ${rank.next ? `${rank.missing} more in worth to become ${rank.next}.` : 'No rank stands above yours.'}`;
  $('hoard-note').textContent = 'Harder maps hold rarer finds. The last treasure of a map solved without hints or wrong digs is always rare.';
  $('hoard-grid').replaceChildren(
    ...[...KINDS]
      .sort((a, b) => a.rarity - b.rarity)
      .map((k) => {
        const count = counts[k.id] ?? 0;
        const secret = k.id === SECRET_KIND;
        const name = capital(k.name.replace('cut {gem}', 'cut gem').replace(/\{\w+\} /, ''));
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.className = `r${k.rarity}${count ? '' : ' unknown'}`;
        button.innerHTML = drawingOf({ kind: k.id, metal: 0, gem: secret ? 3 : 0 });
        const text = count
          ? `${name}, ${RARITY[k.rarity]}. Found ${count === 1 ? 'once' : `${count} times`}.`
          : secret
            ? 'A legend. No map leads to it.'
            : `Not found yet. ${capital(RARITY[k.rarity])}.`;
        button.setAttribute('aria-label', text);
        button.onclick = () => ($('hoard-note').textContent = text);
        item.append(button);
        return item;
      }),
  );
}

/* Status, tools and messages */

function sayFind(find, isNew) {
  const { rarity } = kindOf(find);
  const note = [rarity > 1 && `${RARITY[rarity]} find`, isNew && 'new to your hoard'].filter(Boolean).join(', ');
  $('message').innerHTML = `<strong class="r${rarity}">${nameOf(find)}</strong>${note ? `<span>${capital(note)}</span>` : ''}`;
}

function say(text) {
  $('message').textContent = text;
}

function renderStatus() {
  if (!game) return;
  const { size, regions } = game.level;
  const found = new Map(cellsWith(CHEST).map((a) => [regions[a], a]));
  const art = (a) => (!store.settings.performance && game.finds[a] && drawingOf(game.finds[a])) || '<svg><use href="#chest"/></svg>';
  $('tracker').innerHTML = Array.from({ length: size }, (_, g) => {
    const chest = found.has(g) ? art(found.get(g)) : '';
    return `<i style="background-color:${board.colourOf(g)}" class="${found.has(g) ? 'found' : ''}">${chest}</i>`;
  }).join('');
  const coins = game.special === 'cursed' ? 1 : LIVES;
  $('lives').innerHTML = Array.from(
    { length: coins },
    (_, i) => `<svg class="${i < game.lives ? '' : 'lost'}"><use href="#coin"/></svg>`,
  ).join('');
  $('lives').setAttribute('aria-label', `${game.lives} of ${coins} coins left`);
  renderClock();
  renderTools();
}

function renderTools() {
  renderToolsFor(game);
}

function renderToolsFor(g) {
  const live = g !== null && g === game;
  const left = HINTS - (g?.hintsUsed ?? 0);
  $('undo').disabled = !live || !g.history.some((h) => undoable(h).length);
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
  if (!game.pendingHint) guide();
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
  $('clock').textContent = formatTime(game.timeMs, store.settings.performance);
}

function startClock() {
  if (!game || clockStart !== null) return;
  clockStart = performance.now();
  clockTimer = setInterval(renderClock, store.settings.performance ? 100 : 250);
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
  const colour = { a: '#d8504c', b: '#e9b92f', c: '#4a5f9e', d: '#6cbf5b' };
  $('rule-demo').innerHTML = [...map]
    .map((g, a) => `<i style="background-color:${colour[g]}"><svg><use href="#${chests.includes(a) ? 'chest' : 'cross'}"/></svg></i>`)
    .join('');
}

for (const tab of document.querySelectorAll('[data-tab]')) tab.onclick = () => showTab(tab.dataset.tab);
$('sail').onclick = () => openGame(newcomer ? FIRST_MAP : takeVoyage());
$('open-custom').onclick = () => {
  $('custom').showModal();
  prepareNext(choice.size, choice.difficulty);
};
$('start').onclick = () => {
  $('custom').close();
  openGame({ ...takeNext(choice.size, choice.difficulty), mode: 'custom' });
};
$('leave').onclick = goHome;
$('pause').onclick = pause;
$('resume').onclick = resume;
$('undo').onclick = undo;
$('hint').onclick = hint;
$('clear').onclick = clearMarks;
for (const id of ['open-help', 'settings-help']) {
  $(id).onclick = () => {
    stopClock();
    $('rules').showModal();
  };
}
for (const id of ['open-settings', 'game-settings']) {
  $(id).onclick = () => {
    stopClock();
    $('settings').showModal();
  };
}

for (const id of ['rules', 'settings']) {
  $(id).addEventListener('close', () => {
    if (game && $('cover').hidden && !document.querySelector('dialog[open]')) startClock();
  });
}

for (const id of ['win', 'lose']) {
  // Escape or the Android back gesture leads to the start screen.
  $(id).addEventListener('cancel', (e) => {
    e.preventDefault();
    $(id).close();
    goHome();
  });
  $(`${id}-home`).onclick = () => {
    $(id).close();
    goHome();
  };
}

for (const box of document.querySelectorAll('[data-setting]')) {
  box.checked = store.settings[box.dataset.setting];
  box.onchange = () => {
    store.settings[box.dataset.setting] = box.checked;
    store.saveSettings();
    applySettings();
  };
}

function applySettings() {
  document.documentElement.toggleAttribute('data-performance', store.settings.performance);
  if (!game) return;
  board.show(game.level, { letters: store.settings.letters });
  game.cells.forEach((state, a) => state !== EMPTY && board.paint(a, state));
  renderStatus();
}

/** A torn paper edge for sheets and the map, as a CSS polygon. */
function tearEdges() {
  const points = [];
  const side = (at) => {
    for (let i = 1; i < 34; i++) points.push(at((i / 34) * 100, (Math.random() * 4).toFixed(1)));
  };
  side((p, d) => `${p}% ${d}px`);
  side((p, d) => `calc(100% - ${d}px) ${p}%`);
  side((p, d) => `${100 - p}% calc(100% - ${d}px)`);
  side((p, d) => `${d}px ${100 - p}%`);
  document.documentElement.style.setProperty('--torn', `polygon(${points.join(',')})`);
}

/* Something lives under the ship */
let knocks = 0;
$('ship').onclick = () => {
  const hero = document.querySelector('.hero');
  if (hero.classList.contains('kraken') || ++knocks < 5) return;
  knocks = 0;
  hero.classList.add('kraken');
  emitEvent('secret');
  setTimeout(() => {
    if (!store.getHoard().counts[SECRET_KIND]) {
      store.addToHoard([SECRET_KIND], 150);
      renderHoard();
    }
    $('secret-art').innerHTML = drawingOf({ kind: SECRET_KIND, metal: 0, gem: 3 });
    if (!$('home').hidden && !document.querySelector('dialog[open]')) $('secret').showModal();
  }, 3600);
  setTimeout(() => hero.classList.remove('kraken'), 5200);
};

document.addEventListener(
  'click',
  (e) => e.target.closest('button, summary') && emitEvent('tap'),
  true,
);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
addEventListener('pagehide', save);

if (history.state?.map) history.replaceState(null, '');
applySettings();
tearEdges();
showTab(location.hash.includes('level=') ? 'daily' : 'play');
addEventListener('hashchange', () => location.hash.includes('level=') && showTab('daily'));
// Safari ignores touch-action for pinching.
addEventListener('gesturestart', (e) => e.preventDefault());
setStarter((options) => openGame(options.title === FIRST_MAP.title ? FIRST_MAP : options));
renderRuleDemo();
showHome();

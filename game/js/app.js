import { SIZES, ULTRA_SIZES, DIFFICULTIES, formatLevelCode, nextStep } from './generator.js';
import { getLevel, prepareNext, takeNext } from './levels.js';
import { createBoard, EMPTY, MARK, CHEST, SKULL } from './board.js';
import { describeStep, shortStep, unitNames, cellsOfUnits } from './hints.js';
import { announceLoss, announceWin, emitEvent, setStarter } from './hooks.js';
import {
  KINDS, RARITY, SECRET_KIND, SETS, drawTreasure, drawingOf, foundIn, keyOf, kindOf, liesOn, nameOf, plainName, rankOf, sprite, worthOf,
} from './treasures.js';
import {
  ISLANDS, LOOKS, MAPS_PER_ROUTE, PER_ISLAND, ROUTES, TOTAL_MAPS, allStars, isUnlocked, mapOf, parMs, pageOf, placeOf, routeName, routeOf, ruleOf, starsFor, starsOn,
} from './voyage.js';
import { drawSeaChart, signUrl } from './seachart.js';
import { makeBackup, readBackup, restoreBackup } from './backup.js';
import { describeRun } from './challenge.js';
import { kindsToShow, progressOf, stillMissing } from './progress.js';
import * as store from './store.js';

const LIVES = 3;
const DOUBLE_TAP_MS = 280; // longer, and quickly correcting a mark would dig
const HINTS = 3; // more are possible, but they cost the star for time
const HINT_PENALTY_MS = 20_000;
const DIG_PENALTY_MS = 20_000;

const HAUL_FACTOR = { easy: 1, medium: 1.5, hard: 2, expert: 3 };

const SPECIAL_SHARE = 1 / 6;
const SPECIALS = {
  golden: {
    name: 'Golden map',
    badge: 'Golden map: only rare finds',
    text: 'A golden map! Every treasure here is rare.',
    maps: [{ size: 7, difficulty: 'medium' }, { size: 8, difficulty: 'medium' }],
    factor: 1,
  },
  giant: {
    name: 'Giant map',
    badge: 'Giant map: hoard ×2',
    text: 'A giant map, and its hoard counts double.',
    maps: [{ size: 12, difficulty: 'easy' }, { size: 12, difficulty: 'medium' }],
    factor: 2,
  },
  cursed: {
    name: 'Cursed map',
    badge: 'Cursed map: one coin, hoard ×3',
    text: 'A cursed map! One wrong dig ends it, but its hoard counts triple.',
    maps: [{ size: 7, difficulty: 'easy' }, { size: 8, difficulty: 'easy' }, { size: 8, difficulty: 'medium' }],
    factor: 3,
  },
};

/* A small map whose first treasure follows from two easy steps. */
const FIRST_MAP = { size: 6, difficulty: 'easy', seed: 'FIRST177', mode: 'tutorial', title: 'Your first map', stage: 0 };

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
  $('blind').checked = Boolean(choice.blind);
  const best = store.getBests()[store.kindKey(choice)];
  const field = (Math.min(innerWidth, 604) - 30) / choice.size;
  $('setup-note').textContent = (field < 26 ? 'Its fields are very small on this screen. ' : '') + DIFFICULTY_NOTES[choice.difficulty] + (best ? ` Your best: ${formatTime(best)}.` : '');
  $('start').textContent = `Play ${choice.size}×${choice.size}, ${choice.difficulty}`;
}

let showResult = null; // set while a result is about to appear

/** Leaves a map the way the phone's back button does. */
function goHome() {
  if (history.state?.map) history.back();
  else showHome();
}

addEventListener('popstate', () => {
  if ($('game').hidden) return;
  if (showResult) {
    // Left between the last dig and its result: the result first.
    history.pushState({ map: true }, '');
    showResult();
    return;
  }
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  showHome();
});

function showHome() {
  store.setOpenMap(null);
  emitEvent('home');
  stopGame();
  $('game').hidden = true;
  $('home').hidden = false;
  const saves = store.getSaves();
  stage = Math.min(store.getVoyage().done, TOTAL_MAPS);
  chosen = placeOf(Math.min(stage, TOTAL_MAPS - 1)).island;
  newcomer = store.getVoyage().done === 0 && !saves.some((s) => s.stage === 0);
  wearTable(homeLook());
  renderVoyage();
  renderContinue();
  renderSetup();
  renderHoard();
  renderLog();
}

/** The main button already continues a map of the voyage, this one is for all others. */
function renderContinue() {
  const other = store.getSaves().find((s) => !isNext(s));
  $('continue').hidden = !other;
  if (!other) return;
  const { size, difficulty } = other.level;
  $('continue-info').textContent = `${other.blind ? 'Ultra hard, ' : ''}${other.title || `${size}×${size} ${difficulty}`}, ${formatTime(other.timeMs)}`;
  $('continue').onclick = () => openGame({ ...other.level, mode: other.mode, title: other.title, meta: other.meta, stage: other.stage, blind: other.blind });
}

let newcomer = false;

function showTab(name) {
  for (const tab of document.querySelectorAll('[data-tab]')) {
    const on = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', on);
    $(`view-${tab.dataset.tab}`).hidden = !on;
  }
  $('home').dataset.view = name;
  if (name === 'play') renderChart();
}

/* The voyage: the sea chart, the island you look at, and its five maps */

let stage = 0; // the map the main button opens. TOTAL_MAPS: the open sea
let chosen = 0; // the island on the card
let trip = null; // the ship under way: { from, start, ms }
let inFinale = false;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const stageTitle = (n) => `${ISLANDS[placeOf(n).island].name} ${placeOf(n).stop + 1}/${PER_ISLAND}`;
const STAR = '<svg aria-hidden="true"><use href="#star"/></svg>';

function renderChart() {
  steadyStory();
  const root = $('sea-chart');
  const { clientWidth, clientHeight } = root;
  if (!clientWidth || clientHeight < 60) return;
  const voyage = store.getVoyage();
  const { svg, spots, serpent, legs, rose } = drawSeaChart(clientWidth, clientHeight, voyage, stage < TOTAL_MAPS ? chosen : -1, Math.floor(store.getSea().sailed / MAPS_PER_ROUTE), inFinale);
  root.querySelector('.drawing').innerHTML = svg;
  root.querySelector('.spots').replaceChildren(
    ...spots.map(({ x, y, r }, i) => {
      const spot = document.createElement('button');
      const known = voyage.done >= i * PER_ISLAND;
      spot.style.cssText = `left:${x - r}px;top:${y - r}px;width:${2 * r}px;height:${2 * r}px`;
      spot.setAttribute('aria-label', known ? `${ISLANDS[i].name}, ${starsOn(voyage, i).reduce((a, b) => a + b)} of 15 stars` : 'Uncharted island');
      spot.setAttribute('aria-pressed', i === chosen);
      spot.onclick = () => {
        chosen = i;
        const next = Math.min(voyage.done, TOTAL_MAPS);
        stage = !known || (next < TOTAL_MAPS && placeOf(next).island === i) ? next : i * PER_ISLAND;
        renderVoyage();
      };
      return spot;
    }),
  );
  if (voyage.done >= TOTAL_MAPS) {
    const sea = document.createElement('button');
    sea.style.cssText = `left:${rose.x - 32}px;top:${rose.y - 32}px;width:64px;height:64px`;
    sea.setAttribute('aria-label', 'The open sea');
    sea.onclick = () => {
      if (stage === TOTAL_MAPS && Math.floor(store.getSea().sailed / MAPS_PER_ROUTE)) return showLogbook();
      stage = TOTAL_MAPS;
      renderVoyage();
    };
    root.querySelector('.spots').append(sea);
  }
  $('ship').style.cssText = `left:${serpent.x}px;top:${serpent.y}px`;
  // A new drawing picks the trip up where the old one was.
  const here = placeOf(Math.min(voyage.done, TOTAL_MAPS - 1)).island;
  const along = trip ? performance.now() - trip.start : Infinity;
  if (!trip || along > trip.ms || calm.matches) return;
  const route = legs.slice(trip.from, here).flatMap(({ from, bend, to }) =>
    Array.from({ length: 12 }, (_, i) => {
      const t = i / 11;
      const at = (k) => (1 - t) ** 2 * from[k] + 2 * t * (1 - t) * bend[k] + t ** 2 * to[k];
      return { transform: `translate(${at(0) - spots[here].x}px, ${at(1) - spots[here].y}px)` };
    }));
  if (route.length) root.querySelector('.sail-in').animate(route, { duration: trip.ms, easing: 'ease-in-out', fill: 'backwards' }).currentTime = along;
}

function sailFrom(island, ms = 2400) {
  trip = { from: island, start: performance.now() + 250, ms };
}

/** The end of the voyage: the whole route once more, and what waits under the last cross. */
function playFinale() {
  if ($('home').hidden) goHome();
  showTab('play');
  chosen = ISLANDS.length - 1;
  inFinale = true;
  $('home').classList.add('ending');
  sailFrom(0, 6000);
  renderVoyage();
  const chart = $('sea-chart');
  const wait = calm.matches ? 0 : 6400;
  setTimeout(() => {
    if ($('home').hidden) return;
    chart.classList.add('finale');
    emitEvent('secret');
  }, wait);
  setTimeout(() => {
    chart.classList.remove('finale');
    $('home').classList.remove('ending');
    inFinale = false;
    renderChart();
    if ($('home').hidden || document.querySelector('dialog[open]')) return;
    const { counts } = store.getHoard();
    $('finale-art').innerHTML = sprite(`${SECRET_KIND}0`);
    $('finale-count').textContent = `${allStars(store.getVoyage())} of ${TOTAL_MAPS * 3} stars, ${KINDS.filter((k) => counts[k.id]).length} of ${KINDS.length} treasures.`;
    $('finale').showModal();
  }, wait + 4300);
}

/** Every story gets the room of the longest one, so the chart above never moves. */
let storyWidth = 0;
function steadyStory() {
  const p = $('island-text');
  if (!p.clientWidth || p.clientWidth === storyWidth) return;
  storyWidth = p.clientWidth;
  const now = p.textContent;
  p.style.height = 'auto';
  const all = [
    VOYAGE_DONE, ...ISLANDS.map((i) => i.text), ...ISLANDS.map((i) => finishFirst(i)),
    ...ROUTES.flatMap(({ text }) => [`${text} ${LOG_TIP}`, `${text} ${ROUTE_TIP}`]),
  ];
  const tallest = Math.max(...all.map((text) => {
    p.textContent = text;
    return p.offsetHeight;
  }));
  p.textContent = now;
  p.style.height = `${tallest}px`;
}
document.fonts.ready.then(() => {
  storyWidth = 0;
  steadyStory();
});

const VOYAGE_DONE = 'The voyage is done. Tap the sea serpent to see the ending again.';
const LOG_TIP = 'Tap the compass for your log.';
const ROUTE_TIP = 'Ten maps, and the route is yours.';
const finishFirst = ({ name }) => `Finish ${name} and the chart will tell you more.`;

function renderVoyage() {
  const voyage = store.getVoyage();
  const island = ISLANDS[chosen];
  const known = voyage.done >= chosen * PER_ISLAND;
  const atSea = stage >= TOTAL_MAPS;
  const { sailed, stars: seaStars } = store.getSea();
  const route = Math.floor(sailed / MAPS_PER_ROUTE);
  $('star-total').querySelector('span').textContent = starTotal();
  $('star-total').setAttribute('aria-label', `${starTotal()} stars`);
  $('island-name').textContent = known ? island.name : 'Uncharted';
  $('island-text').textContent = known ? (voyage.done >= TOTAL_MAPS && chosen === ISLANDS.length - 1 ? VOYAGE_DONE : island.text) : finishFirst(ISLANDS[chosen - 1]);
  if (atSea) {
    $('island-name').textContent = routeName(route);
    $('island-text').textContent = `${routeOf(route).text} ${route ? LOG_TIP : ROUTE_TIP}`;
  }
  $('stops').classList.toggle('route', atSea);
  if (atSea) {
    $('stops').innerHTML = Array.from({ length: MAPS_PER_ROUTE }, (_, i) => {
      const done = i < sailed % MAPS_PER_ROUTE;
      return `<i class="${done ? 'done' : ''}">${done ? seaStars[route * MAPS_PER_ROUTE + i] : ''}</i>`;
    }).join('');
  } else $('stops').replaceChildren(
    ...island.maps.map((_, i) => {
      const n = chosen * PER_ISLAND + i;
      const map = mapOf(n);
      const stars = voyage.stars[n] ?? 0;
      const open = n <= voyage.done;
      const stop = document.createElement('button');
      stop.className = map.special ?? '';
      stop.disabled = !open;
      stop.setAttribute('aria-pressed', n === stage);
      stop.setAttribute('aria-label', `Map ${i + 1}, ${map.size} by ${map.size}, ${map.difficulty}${map.special ? `, ${map.special}` : ''}, ${stars} of 3 stars`);
      stop.innerHTML = `<b>${open ? i + 1 : '<svg><use href="#lock"/></svg>'}</b><span data-stars="${stars}">${STAR.repeat(3)}</span>`;
      stop.onclick = () => {
        stage = n;
        renderVoyage();
      };
      return stop;
    }),
  );
  const saved = savedStage();
  const map = atSea ? sea ??= planSea() : mapOf(stage);
  $('sea-blind').hidden = !atSea;
  $('sea-blind').setAttribute('aria-pressed', seaBlind());
  $('sea-blind').querySelector('small').textContent = seaBlind() ? 'On' : 'Off';
  const kind = `${atSea && seaBlind() ? 'Ultra hard, ' : ''}${map.special ? `${SPECIALS[map.special].name}, ` : ''}${map.size}×${map.size} ${map.difficulty}`;
  $('sail').querySelector('b').textContent = newcomer ? 'Dig your first treasure' : saved ? 'Sail on' : atSea ? 'To the open sea' : 'Set sail';
  $('sail').querySelector('small').textContent = newcomer
    ? 'A short map that shows you how'
    : `${atSea ? '' : `${stageTitle(stage)}: `}${kind}${saved ? `, ${formatTime(saved.timeMs)}` : ''}`;
  if (!saved) prepareNext(map.size, map.difficulty);
  renderChart();
}

/** The open sea can be sailed in ultra hard mode as a whole. */
const seaBlind = () => Boolean(choice.seaBlind);
/** Whether a saved map is the one that the main button opens. */
const isNext = (s) => s.stage === stage && (stage < TOTAL_MAPS || Boolean(s.blind) === seaBlind());
const savedStage = () => store.getSaves().find(isNext);

/* The open sea, after the last island: any kind of map, sometimes special. */

let sea = null;

function planSea() {
  const { mix, special } = routeOf(Math.floor(store.getSea().sailed / MAPS_PER_ROUTE));
  if (Math.random() < SPECIAL_SHARE) {
    const kind = Math.random() < 0.6 ? special : pick(Object.keys(SPECIALS));
    return { ...pick(SPECIALS[kind].maps), special: kind };
  }
  const [size, difficulty] = pick(mix);
  return { size, difficulty };
}

const starTotal = () => allStars(store.getVoyage()) + store.getSea().stars.reduce((sum, n) => sum + n, 0);

function sail() {
  if (newcomer) return openGame(FIRST_MAP);
  const saved = savedStage();
  if (saved) return openGame({ ...saved.level, mode: saved.mode, title: saved.title, stage, blind: saved.blind });
  if (stage < TOTAL_MAPS) return openGame({ ...mapOf(stage), stage, title: stageTitle(stage) });
  const map = sea ?? planSea();
  sea = null;
  return openGame({ ...map, stage: TOTAL_MAPS, blind: seaBlind(), title: map.special ? SPECIALS[map.special].name : `Open sea, ${map.size}×${map.size}` });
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
  dig: (a) => {
    forgetTap();
    tryDig(a);
  },
  assist: () => {
    if (store.settings.digButton) return;
    store.settings.digButton = true;
    store.saveSettings();
    renderTools();
    say('The Dig button is on now. Press it, then a field, to dig there.');
  },
  treasureArt: (a) => !store.settings.performance && game?.finds[a] && drawingOf(game.finds[a]),
  stateOf: (a) => game?.cells[a] ?? EMPTY,
});

async function openGame(options) {
  if (!history.state?.map) history.pushState({ map: true }, '');
  await play(options);
}

/** Without a seed this is a new random map. */
async function play({ size, difficulty, seed, mode = 'free', title = '', meta = null, special = null, stage: onVoyage, blind = false }) {
  stopGame();
  emitEvent('start', { size, difficulty, special });
  const ticket = ++opening;
  $('home').hidden = true;
  $('game').hidden = false;
  $('level-title').textContent = title || `${size}×${size} ${difficulty}`;
  $('clock').textContent = '0:00';
  $('board').replaceChildren();
  $('tracker').replaceChildren();
  $('lives').replaceChildren();
  digging = false;
  dress(special, onVoyage, blind);
  say('');
  renderTools();
  cover(size > 10 ? 'This one takes a while to draw…' : 'Unrolling your map…', false);

  const saved = seed && store.findSave(store.saveKey({ level: { code: formatLevelCode({ size, difficulty, seed }) }, blind }));
  const level = saved ? saved.level : await (seed ? getLevel({ size, difficulty, seed }) : takeNext(size, difficulty));
  if (ticket !== opening) return;

  game = saved ? { finds: {}, ...saved } : {
    level,
    cells: new Array(size * size).fill(EMPTY),
    history: [],
    finds: {}, // cell: what was dug up there
    special,
    lives: coinsFor(special, onVoyage, blind),
    hintsUsed: 0,
    timeMs: 0,
    attempt: store.triesOf(level.code) + 1,
  };
  Object.assign(game, { mode, title, meta: meta ?? saved?.meta ?? null, stage: onVoyage, blind });
  const rule = mode === 'tutorial' ? null : ruleOf(onVoyage);
  if (!saved && rule?.shown) digFirst();
  dress(game.special, onVoyage, blind);

  board.show(level, { letters: store.settings.letters, flat: store.settings.performance });
  game.cells.forEach((state, a) => state !== EMPTY && board.paint(a, state));
  if (game.pendingHint) showHint();
  renderStatus();
  cover(null);
  startClock();
  save();
  board.focus();
  if (!saved && (game.special || rule)) {
    say((game.special ? SPECIALS[game.special].text : rule.text) + (blind ? ' Ultra hard: no crosses, no hints, one coin.' : ''));
    $('game').classList.add('arrive');
  } else if (!saved && blind) say(`No crosses, no hints, and one wrong dig ends it. ${HOW_TO_DIG}`);
  if (mode === 'tutorial') {
    store.markRulesSeen();
    guide();
  } else if (!store.seenRules()) {
    store.markRulesSeen();
    openOver('rules');
  }
}

const coinsFor = (special, onVoyage, blind) => (blind || special === 'cursed' ? 1 : ruleOf(onVoyage)?.coins ?? LIVES);

/** On Palm Haven, a map starts with one treasure already dug. */
function digFirst() {
  const { solution, size, difficulty } = game.level;
  const row = Math.floor(Math.random() * size);
  const a = row * size + solution[row];
  game.cells[a] = CHEST;
  game.finds[a] = drawTreasure([], store.getHoard().counts, difficulty, false);
}

/** Special maps and islands look the part, and say all the time what is different. */
function dress(special, onVoyage, blind) {
  const island = onVoyage < TOTAL_MAPS ? ISLANDS[placeOf(onVoyage).island] : null;
  const rule = game?.mode === 'tutorial' ? null : ruleOf(onVoyage);
  $('game').dataset.special = special ?? (blind ? 'blind' : '');
  $('game').classList.remove('arrive', 'lifted');
  $('game').style.setProperty('--sign', island ? signUrl(island.sign, '#120804') : 'none');
  $('game').style.setProperty('--sign-light', island ? signUrl(island.sign, '#c89a62') : 'none');
  const text = blind ? (special ? `${SPECIALS[special].name}, ultra hard` : 'Ultra hard: one coin, no crosses') : special ? SPECIALS[special].badge : rule?.badge ?? '';
  $('badge').hidden = !text;
  $('badge').textContent = text;
  wearTable(island?.look);
}

/** Puts a look on the table: the chosen one, or the one of the island if it changes with the voyage. */
function wearTable(ofIsland) {
  const { look } = store.settings;
  document.documentElement.dataset.look = look === 'voyage' ? ofIsland ?? 'cabin' : look;
}

function stopGame() {
  opening++;
  showResult = null;
  if (game) {
    stopClock();
    save();
    // A map without a single move is not worth coming back to. Timed maps keep their clock.
    const timed = game.mode === 'daily' || game.mode === 'challenge';
    // Without crosses there is no history, so digs count as moves there.
    const moved = game.history.length || game.hintsUsed || (game.blind && game.cells.some((state) => state !== EMPTY));
    if (!timed && !moved) store.dropSave(store.saveKey(game));
    store.setOpenMap(null);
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

let lastTap = { cell: -1, crossed: -1, at: 0 };
const forgetTap = () => (lastTap = { cell: -1, crossed: -1, at: 0 });
let digging = false; // the spade button: one tap digs

/** One tap sets or removes a mark. A quick second tap on the same field digs. */
function tap(a, now = performance.now()) {
  if (!canPlay()) return;
  if (digging) {
    tryDig(a);
    return;
  }
  // The time of the touch itself, so that a busy phone does not break a double tap.
  if (lastTap.cell === a && now - lastTap.at < DOUBLE_TAP_MS) {
    lastTap.cell = -1;
    tryDig(a);
    return;
  }
  if (game.blind) {
    aim(a, now);
    return;
  }
  // Two quick taps on a cross only take it away and put it back. They never dig.
  const backAgain = lastTap.crossed === a && now - lastTap.at < DOUBLE_TAP_MS;
  const crossed = game.cells[a] === MARK;
  lastTap = { cell: crossed ? -1 : a, crossed: crossed ? a : -1, at: now };
  if (game.cells[a] === SKULL) say('You dug here and found nothing. The red cross stays, so you remember.');
  if (game.cells[a] > MARK) return;
  if (!game.pendingHint) say('');
  const marking = game.cells[a] === EMPTY;
  game.history.push(change([[a, marking ? MARK : EMPTY]]));
  emitEvent(marking ? 'mark' : 'unmark');
  afterMove();
  if (backAgain && game.mode !== 'tutorial') say('A cross protects a field. Tap once to remove it, then double tap to dig.');
}

const HOW_TO_DIG = 'Double tap a field to dig, or hold it.';

/** Ultra hard mode: the first tap only shows which field a second one would dig. */
let reminder = 0;
function aim(a, now) {
  lastTap = { cell: a, crossed: -1, at: now };
  if (game.cells[a] === SKULL) say('You dug here and found nothing. The red cross stays, so you remember.');
  if (game.cells[a] > MARK) return;
  board.shake(a, 'aim');
  emitEvent('tap');
  remind();
}

/** Says why no cross appears, once it is clear that no second tap follows. */
function remind() {
  clearTimeout(reminder);
  reminder = setTimeout(() => {
    if (canPlay() && game.blind) say(`No crosses in ultra hard. ${HOW_TO_DIG}`);
  }, DOUBLE_TAP_MS);
}

function tryDig(a) {
  clearTimeout(reminder);
  if (!canPlay() || game.cells[a] > MARK) return;
  if (knownEmpty(a)) {
    if (!game.blind) change([[a, MARK]]);
    board.shake(a, game.blind ? 'aim' : 'nudge');
    emitEvent('blocked');
    say('A treasure you found already rules this field out.');
  } else {
    dig(a);
  }
  afterMove();
}

function stroke(a, value, first) {
  if (!canPlay()) return;
  if (game.blind) {
    if (first) {
      forgetTap();
      remind();
    }
    return;
  }
  if (first) {
    forgetTap();
    game.history.push([]);
  }
  if (game.cells[a] !== EMPTY && game.cells[a] !== MARK) return;
  const changed = change([[a, value]]);
  game.history.at(-1).push(...changed);
  if (changed.length) emitEvent(value === MARK ? 'mark' : 'unmark');
  renderTools();
}

function undo() {
  if (!canPlay() || game.blind) return;
  forgetTap();
  let entries = [];
  while (game.history.length && !entries.length) entries = undoable(game.history.pop());
  change(entries.reverse());
  emitEvent('undo');
  afterMove();
}

function clearMarks() {
  if (!canPlay()) return;
  forgetTap();
  game.history.push(change(cellsWith(MARK).map((a) => [a, EMPTY])));
  emitEvent('clear');
  afterMove();
}

/** Shows at the clock what a wrong dig or a hint has cost. */
function flashPenalty(ms) {
  const shown = document.querySelector('.penalty'); // two in a row are added up
  const total = ms + Number(shown?.dataset.ms ?? 0);
  shown?.remove();
  const note = document.createElement('span');
  note.className = 'penalty';
  note.dataset.ms = total;
  note.textContent = `+${formatTime(total)}`;
  $('clock').parentElement.append(note);
  setTimeout(() => note.remove(), 1600);
}

let keepMessage = false; // the lesson waits one move, so that a mistake is explained

function dig(a) {
  if (!treasureAt(a)) {
    change([[a, SKULL]]);
    board.shake(a);
    if (game.mode === 'tutorial') {
      emitEvent('mistake', { livesLeft: game.lives });
      say('Nothing here. In this lesson a wrong dig costs nothing, but later it costs a coin. Look at the framed fields.');
      keepMessage = true;
      return;
    }
    game.lives--;
    emitEvent('mistake', { livesLeft: game.lives });
    const penalty = ruleOf(game.stage)?.penalty ?? DIG_PENALTY_MS;
    game.timeMs += penalty;
    flashPenalty(penalty);
    const tip = !store.settings.digButton && store.once('digTip') ? ' Prefer a Dig button? See Settings.' : '';
    say((game.lives === 1 ? 'Nothing here. One coin left.' : `Nothing here. That dig cost a coin and ${penalty / 1000} seconds.`) + tip);
    if (game.lives === 0) lose();
    return;
  }
  const onThisMap = Object.values(game.finds).map((f) => f.kind);
  const owned = store.getHoard().counts;
  const rule = ruleOf(game.stage);
  const last = onThisMap.length >= game.level.size - (rule?.steady ?? 1);
  const find = drawTreasure(onThisMap, owned, game.level.difficulty, game.special === 'golden' || Math.random() < (rule?.rare ?? 0) || (last && !game.hintsUsed && !game.cells.includes(SKULL)), game.special === 'golden');
  game.finds[a] = find;
  change([[a, CHEST]]);
  const done = cellsWith(CHEST).length;
  if (store.settings.performance) {
    emitEvent('treasure');
  } else {
    const { rarity, sound, id } = kindOf(find);
    const key = drawingOf(find);
    const isNew = !hasVariant(owned, find) && !Object.entries(game.finds).some(([b, f]) => Number(b) !== a && drawingOf(f) === key);
    board.unearth(a, rarity);
    sayFind(find, isNew);
    emitEvent('treasure', { kind: sound, rare: rarity > 1, name: id });
  }
  if (store.settings.autoCross && !game.blind) {
    const rest = change(ruledOutBy(a).filter((b) => game.cells[b] === EMPTY).map((b) => [b, MARK]));
    if (rest.length) game.history.push(rest);
  }
  emitEvent('region', { done, total: game.level.size });
  if (done === game.level.size) win();
}

const hasVariant = (counts, find) => {
  const [kind, variant] = keyOf(find);
  return Boolean(counts[kind]?.[variant]);
};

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
  if (!canPlay() || game.blind) return;
  forgetTap();
  if (game.pendingHint) {
    applyHint();
    return;
  }
  const free = game.mode === 'tutorial';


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
  if (!free) {
    const { freeHints } = ruleOf(game.stage) ?? {};
    if (game.hintsUsed === HINTS && !freeHints) text += ' Hints now cost the time star.';
    game.hintsUsed++;
    if (!freeHints) {
      game.timeMs += HINT_PENALTY_MS;
      flashPenalty(HINT_PENALTY_MS);
    }
  }
  game.pendingHint = { ...step, text };
  showHint();
  emitEvent('hint');
  afterMove();
}

function showHint() {
  const { size, regions } = game.level;
  const { place, remove, units, targets, text } = game.pendingHint;
  const focus = place === undefined ? remove : [place];
  board.highlight([...cellsOfUnits([...units, ...targets], size, regions), ...focus], focus);
  say(text);
}

/** A hint stays until its fields are done. It was paid for. */
function hintIsDone() {
  const { place, remove } = game.pendingHint;
  return place === undefined ? remove.every((a) => game.cells[a] !== EMPTY) : game.cells[place] === CHEST;
}

function applyHint() {
  const { place, remove } = game.pendingHint;
  game.pendingHint = null;
  board.highlight();
  say('');
  if (place !== undefined) dig(place);
  else game.history.push(change(remove.filter((a) => game.cells[a] === EMPTY).map((a) => [a, MARK])));
  afterMove();
}

/** In the lesson a cross on a treasure is pointed out, but not while it may become a double tap. */
let crossCheck = 0;
function checkCrosses() {
  clearTimeout(crossCheck);
  if (game?.mode !== 'tutorial') return;
  crossCheck = setTimeout(() => {
    const wrong = canPlay() && game.mode === 'tutorial' ? cellsWith(MARK).find(treasureAt) : undefined;
    if (wrong === undefined) return;
    board.point(wrong, 'tap');
    say('This field can still hold a treasure, so the cross is wrong. Tap it to take it away.');
  }, 600);
}

/** Walks a new player through the first two treasures, one step at a time. */
function guide() {
  if (!game || game.mode !== 'tutorial' || game.guided) return;
  const tell = keepMessage ? () => {} : say;
  keepMessage = false;
  const { size, regions } = game.level;
  const chests = cellsWith(CHEST);
  if (chests.length > 1) {
    game.guided = true;
    board.highlight();
    board.point(null);
    tell('The rest is yours. You never have to guess, and on this map hints are free.');
    return;
  }
  const around = chests.flatMap(ruledOutBy).filter((a) => game.cells[a] === EMPTY);
  if (around.length) {
    board.highlight([...chests, ...around], around);
    const beside = around.findIndex((a) => around.includes(a + 1) && Math.floor(a / size) === Math.floor((a + 1) / size));
    board.point(around[Math.max(0, beside)], beside < 0 ? 'tap' : 'swipe');
    tell('Found! Its row, column, colour and neighbours are empty now. Swipe across the framed fields.');
    return;
  }
  const step = nextStep(size, regions, chests, [...cellsWith(MARK).filter((a) => !treasureAt(a)), ...cellsWith(SKULL)]);
  const focus = step.place === undefined ? step.remove : [step.place];
  board.highlight([...cellsOfUnits([...step.units, ...step.targets], size, regions), ...focus], focus);
  board.point(focus.find((a) => game.cells[a] === EMPTY) ?? focus[0], step.place === undefined ? 'tap' : 'double');
  if (game.cells[step.place] === MARK) {
    board.point(step.place, 'tap');
    tell('There is a treasure under this cross. Tap it to take the cross away.');
    return;
  }
  tell(step.place === undefined ? `${shortStep(step, size, board.colourName)} Tap the framed fields.` : 'Only one field is left here. Double tap it to dig, or hold it.');
}

/* End of a game */

function finish() {
  stopClock();
  store.setOpenMap(null);
  store.dropSave(store.saveKey(game));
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
  const { size, difficulty, code } = done.level;
  const fast = store.settings.performance;
  const mistakes = done.cells.filter((c) => c === SKULL).length;
  const learning = done.mode === 'tutorial';
  const kind = { size, difficulty, blind: done.blind };
  if (!learning) store.recordStats(kind, { won: true, timed: done.attempt === 1, timeMs: done.timeMs, mistakes, hints: done.hintsUsed });
  const { best, previous, isRecord } = store.recordWin(kind, done.timeMs, done.attempt === 1 && !learning);
  const flawless = learning || done.attempt > 1 ? store.getFlawless() : store.recordFlawless(!mistakes && !done.hintsUsed);
  const news = []; // what else this map brought

  $('win-time').textContent = formatTime(done.timeMs, fast);
  let info = `${done.blind ? 'Ultra hard, ' : ''}${size}×${size} ${difficulty}. `;
  if (learning) info = 'You know all the rules now.';
  else if (isRecord) info += previous ? `New best time, ${formatTime(previous)} before.` : 'Your first best time for this kind of map.';
  else if (done.attempt > 1) info += 'You played this map before, so this time is not a record.';
  else info += `Your best is ${formatTime(best)}.`;
  if (done.hintsUsed) info += ` ${done.hintsUsed} ${done.hintsUsed === 1 ? 'hint' : 'hints'} included.`;
  else if (flawless.run > 2) info += ` ${flawless.run} flawless maps in a row.`;
  $('win-info').textContent = info;
  // On short screens the finds need the room more than the ordinary news does.
  $('win-info').classList.toggle('plain-news', !learning && !(isRecord && previous) && !done.hintsUsed && flawless.run < 3);

  // Dailies and challenges are ranked by time, so they have no stars.
  const stars = starsFor({ mistakes, timeMs: done.timeMs, size, difficulty });
  if (done.hintsUsed > HINTS && !ruleOf(done.stage)?.freeHints) stars[2] = false;
  $('win-stars').hidden = done.mode === 'daily' || done.mode === 'challenge';
  $('win-stars').innerHTML = ['Hoard found', 'No wrong dig', `Under ${formatTime(parMs({ size, difficulty }))}`]
    .map((text, i) => `<li class="${stars[i] ? 'won' : ''}" style="--i:${i}">${STAR}<span>${text}</span></li>`)
    .join('');

  let islandDone = null;
  let routeDone = null;
  if (done.stage >= TOTAL_MAPS) {
    const { sailed } = store.addToSea(stars.filter(Boolean).length);
    if (sailed % MAPS_PER_ROUTE === 0) {
      routeDone = routeName(sailed / MAPS_PER_ROUTE - 1);
      news.push({ text: 'A new page in your log', label: 'Read it', act: () => showLogbook() });
    }
  } else if (done.stage !== undefined) {
    const { island } = placeOf(done.stage);
    const reached = store.getVoyage().done;
    const voyage = store.recordVoyage(done.stage, stars.filter(Boolean).length);
    if (voyage.done > reached && voyage.done % PER_ISLAND === 0) {
      islandDone = island;
      const look = LOOKS.find((l) => l.island === island);
      if (look) news.push({ text: `New table: ${look.name}`, label: 'Use it', act: () => wearLook(look.id) });
    }
  }

  const promoted = renderHaul(done, store.isFirstWin(code), news);
  if (store.cannotSave()) news.unshift({ text: 'This browser blocks saving, so your progress will be lost.' });
  renderNews(news);
  $('win-title').textContent = learning ? 'Your first hoard'
    : islandDone !== null ? `${ISLANDS[islandDone].name} is yours`
    : routeDone ? `${routeDone} is sailed`
    : done.special === 'cursed' ? 'Curse broken'
    : isRecord && previous ? 'New record'
    : !mistakes && !done.hintsUsed && done.attempt === 1 ? 'Flawless'
    : 'Hoard found';
  if (promoted) emitEvent('rank');
  if (isRecord && previous) emitEvent('record');
  if (news.length && !store.cannotSave()) emitEvent('unlock');

  document.querySelector('[data-slot="win"]').replaceChildren();
  announceWin(resultOf(done));
  setNextButton(done, islandDone);
  const up = done.mode === 'custom' ? harder(done.level) : null;
  $('win-harder').hidden = !up;
  if (up) {
    $('win-harder').textContent = `Something harder: ${up.size}×${up.size}, ${up.difficulty}`;
    $('win-harder').onclick = () => {
      Object.assign(choice, up);
      store.setChoice(choice);
      closeResult();
      openGame({ ...up, mode: 'custom', blind: done.blind });
    };
  }
  if (!fast) board.celebrate();
  $('game').classList.add('lifted');
  const ticket = opening;
  showResult = () => {
    if (!showResult) return;
    showResult = null;
    if (ticket !== opening) return;
    if (!fast) rainCoins();
    $('win').showModal();
    $('win').scrollTop = 0;
    $('win-next').focus({ preventScroll: true });
    if (!fast && !calm.matches) bringHome(done);
  };
  setTimeout(showResult, fast ? 0 : 1300);
}

/** Rewards as cards to tap. Those that do not fit are only counted. */
function renderNews(news) {
  const room = innerHeight < 720 ? 1 : 2;
  $('win-news').replaceChildren(...news.slice(0, room).map(({ text, label, act }) => {
    const card = document.createElement(act ? 'button' : 'p');
    card.append(Object.assign(document.createElement('span'), { textContent: text }));
    if (act) {
      const go = Object.assign(document.createElement('b'), { textContent: label });
      card.append(go);
      card.onclick = () => (go.textContent = act() ?? label);
    }
    return card;
  }));
  if (news.length > room) $('win-news').append(Object.assign(document.createElement('small'), { textContent: `and ${news.length - room} more in your hoard` }));
}

function wearLook(id) {
  store.settings.look = id;
  store.saveSettings();
  applySettings();
  return 'On the table';
}

function closeResult() {
  $('win').close();
  $('lose').close();
}

/** What comes after a map, on both result sheets. The next map is prepared right away. */
function setNextButton({ level: { size, difficulty }, mode, stage: from, blind }, islandDone = null) {
  let label = 'Next map';
  let go;
  if (mode === 'custom') {
    prepareNext(size, difficulty);
    go = () => openGame({ size, difficulty, mode, blind });
  } else {
    newcomer = false;
    const { done } = store.getVoyage();
    stage = from === undefined || mode === 'tutorial' ? Math.min(done, TOTAL_MAPS) : Math.min(from + 1, done, TOTAL_MAPS);
    const map = stage < TOTAL_MAPS ? mapOf(stage) : sea ??= planSea();
    prepareNext(map.size, map.difficulty);
    if (stage < TOTAL_MAPS) label = map.special ? `Next: ${SPECIALS[map.special].name.toLowerCase()}` : `Next: ${stageTitle(stage)}`;
    else label = 'Next: open sea';
    go = sail;
  }
  $('win-home').hidden = islandDone !== null;
  if (islandDone !== null) {
    // Back to the chart, to see the ship sail on.
    const last = islandDone + 1 === ISLANDS.length;
    label = last ? 'Under the eighth cross' : `Sail to ${ISLANDS[islandDone + 1].name}`;
    go = () => {
      showTab('play');
      if (last) return playFinale();
      sailFrom(islandDone);
      goHome();
    };
  }
  $('win-next').textContent = label;
  // A lost map of the voyage can also be drawn anew.
  const again = from < TOTAL_MAPS && mode !== 'tutorial';
  $('lose-next').textContent = again ? 'Draw a fresh map' : 'New map';
  $('win-next').onclick = () => {
    closeResult();
    go();
  };
  $('lose-next').onclick = () => {
    closeResult();
    if (again) openGame({ ...mapOf(from), stage: from, title: stageTitle(from) });
    else go();
  };
}

function resultOf(done) {
  const { code, size, difficulty, seed } = done.level;
  const { mode, meta, timeMs, hintsUsed, attempt, blind } = done;
  const finds = Object.values(done.finds).map((find) => keyOf(find).join(''));
  return { finds, title: done.title, code, size, difficulty, seed, mode, meta, timeMs, hintsUsed, mistakes: done.cells.filter((c) => c === SKULL).length, attempt, blind };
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
  store.recordFlawless(false);
  const { size, difficulty } = done.level;
  store.recordStats({ size, difficulty, blind: done.blind }, { won: false, timed: done.attempt === 1, mistakes: done.cells.filter((c) => c === SKULL).length, hints: done.hintsUsed });
  $('lose-reason').textContent = done.special === 'cursed' || done.blind ? 'One wrong dig was all it took, and the crew has fled.' : 'That was the last coin, and the crew has turned back without the treasure.';
  const found = Object.keys(done.finds).length;
  $('lose-title').textContent = done.special === 'cursed' ? 'The curse struck' : 'Out of coins';
  $('lose-found').textContent = found ? `You had found ${found} of ${done.level.size} treasures.` : '';
  $('lose-target').textContent = target ? `Time to beat: ${describeRun(target)}.` : '';
  emitEvent('loss');
  announceLoss(resultOf(done));
  $('lose-retry').onclick = () => {
    $('lose').close();
    openGame({ ...done.level, mode: done.mode, title: done.title, meta: done.meta, special: done.special, stage: done.stage, blind: done.blind });
  };
  setNextButton(done);
  const ticket = opening;
  setTimeout(() => ticket === opening && $('lose').showModal(), 700);
}

/** The finds fly from the map into the sheet, and their worth is counted as they land. */
function bringHome(done) {
  const goals = [...$('haul').children];
  const layer = $('flyers');
  // The sheet is still sliding up. Aim at where its slots will come to rest.
  const rise = new DOMMatrixReadOnly(getComputedStyle($('win')).transform).f;
  const worth = Number($('haul-text').dataset.worth);
  const [from, to] = $('haul-bar').dataset.shares.split(' ');
  $('haul-bar').style.setProperty('--share', from);
  const text = $('haul-text').textContent;
  const lands = 500 + goals.length * 60;
  $('win').style.setProperty('--landed', `${(lands + 250) / 1000}s`); // stars and coins wait for the finds
  if (layer.showPopover) {
    layer.showPopover();
    goals.forEach((goal, i) => {
      const a = board.boxOf(Number(goal.dataset.cell));
      const slot = goal.getBoundingClientRect();
      const b = { left: slot.left, top: slot.top - rise, width: slot.width, height: slot.height };
      const flyer = document.createElement('div');
      flyer.innerHTML = goal.innerHTML;
      flyer.style.cssText = `left:${b.left}px;top:${b.top}px;width:${b.width}px`;
      layer.append(flyer);
      goal.style.visibility = 'hidden';
      const x = a.left + a.width / 2 - b.left - b.width / 2;
      const y = a.top + a.height / 2 - b.top - b.height / 2;
      flyer.animate(
        [
          { transform: `translate(${x}px, ${y}px) scale(${a.width / b.width})` },
          { transform: `translate(${x * 0.45}px, ${y * 0.45 - 50}px) scale(1.7)`, offset: 0.55 },
          { transform: 'none' },
        ],
        { duration: 620, delay: 320 + i * 60, easing: 'cubic-bezier(.4, 0, .3, 1)', fill: 'backwards' },
      ).onfinish = () => {
        flyer.remove();
        goal.style.visibility = '';
        goal.classList.add('landed');
        if (!layer.children.length) layer.hidePopover();
      };
    });
  }
  let start = performance.now() + lands + 900;
  // A tap skips to the end.
  $('win').addEventListener('pointerdown', () => {
    start = -1e6;
    for (const show of [...layer.getAnimations({ subtree: true }), ...$('win').getAnimations({ subtree: true })]) {
      if (show.effect.getTiming().iterations !== Infinity) show.finish();
    }
  }, { once: true });
  const count = (now) => {
    if (!$('win').open) return;
    const share = Math.min(1, Math.max(0, (now - start) / 600));
    if (worth && share < 1) {
      $('haul-text').textContent = `Worth ${Math.round(worth * share)}`;
      requestAnimationFrame(count);
    } else {
      $('haul-text').textContent = text;
      $('haul-bar').style.setProperty('--share', to);
    }
  };
  $('haul-text').style.minHeight = `${$('haul-text').offsetHeight}px`; // keeps the sheet still while counting
  if (worth) $('haul-text').textContent = 'Worth 0';
  requestAnimationFrame(count);
}

function rainCoins() {
  const coins = Array.from({ length: 16 }, (_, i) => {
    const x = i % 2 ? Math.random() * 12 : 100 - Math.random() * 12 - 8; // beside the text, not across it
    const some = (from, to) => (from + Math.random() * (to - from)).toFixed(2);
    return `<b style="left:${x}%;width:${some(20, 36)}px;--turn:${some(-500, 500)}deg;animation-duration:${some(1.2, 2.2)}s;animation-delay:calc(var(--landed, 0s) + ${(i * 0.09 + Math.random() * 0.1).toFixed(2)}s)">${sprite('coin0')}</b>`;
  });
  $('win').querySelector('.coins').innerHTML = coins.join('');
}

/** Brings the finds of a won map home and shows them on the win sheet. True for a new rank. */
function renderHaul({ finds, level, special, stage: from }, isFirst, news) {
  const list = Object.entries(finds).map(([cell, f]) => ({ ...f, cell }));
  const before = store.getHoard();
  const factor = HAUL_FACTOR[level.difficulty] * (SPECIALS[special]?.factor ?? 1) * (ruleOf(from)?.factor ?? 1);
  const worth = isFirst ? Math.round(list.reduce((sum, f) => sum + worthOf(f), 0) * factor) : 0;
  const after = isFirst ? store.addToHoard(list.map(keyOf), worth) : before;
  $('haul').innerHTML = [...list]
    .sort((a, b) => kindOf(b).rarity - kindOf(a).rarity)
    .map((f) => `<li class="r${kindOf(f).rarity}${isFirst && !hasVariant(before.counts, f) ? ' new' : ''}" title="${nameOf(f)}" data-cell="${f.cell}">${drawingOf(f)}</li>`)
    .join('');
  const rank = rankOf(after.worth);
  const promoted = rank.name !== rankOf(before.worth).name;
  if (!isFirst) $('haul-text').textContent = 'This hoard is already home, so it counts only once.';
  else if (promoted) $('haul-text').textContent = `Worth ${worth}. You are now ${rank.name}!`;
  else $('haul-text').textContent = `Worth ${worth}.${rank.next ? ` ${rank.missing} more to become ${rank.next}.` : ''}`;
  $('haul-text').classList.toggle('promoted', promoted);
  $('haul-text').style.minHeight = '';
  $('haul-text').dataset.worth = worth;
  $('haul-bar').dataset.shares = `${promoted ? 0 : rankOf(before.worth).share} ${rank.share}`;
  $('haul-bar').style.setProperty('--share', rank.share);
  for (const set of SETS) {
    const [had, has] = [foundIn(set, before.counts), foundIn(set, after.counts)];
    if (had < 6 && has === 6) news.push({ text: `Set complete: ${set.name}`, label: 'Read the end', act: () => showStory(set, has) });
    else if (had < 3 && has >= 3) news.push({ text: `A page of a story: ${set.name}`, label: 'Read it', act: () => showStory(set, has) });
  }
  return promoted;
}

function renderHoard() {
  const { counts, worth } = store.getHoard();
  const rank = rankOf(worth);
  const seen = KINDS.filter((k) => counts[k.id]).length;
  $('rank-name').textContent = rank.name;
  $('rank-bar').style.setProperty('--share', rank.share);
  $('hoard-info').textContent = `${seen} of ${KINDS.length} treasures. ${rank.next ? `${rank.missing} more in worth to become ${rank.next}.` : 'No rank stands above yours.'}`;
  $('hoard-sets').replaceChildren(
    ...SETS.map((set) => {
      const found = foundIn(set, counts);
      const section = document.createElement('section');
      const head = document.createElement('button');
      head.className = 'set-name';
      head.innerHTML = `<b>${set.name}</b><span>${found >= 3 ? `Read ${found === 6 ? 'the story' : 'page 1'}` : `${found}/6`}</span>`;
      head.onclick = () => showStory(set, found);
      const row = document.createElement('div');
      row.className = 'set-row';
      row.append(...set.kinds.map((k) => {
        const have = k.variants.filter((_, v) => counts[k.id]?.[v]).length;
        const best = Math.max(0, k.variants.findIndex((_, v) => counts[k.id]?.[v]));
        const item = document.createElement('button');
        item.className = `r${k.rarity}${have ? '' : ' unknown'}`;
        item.innerHTML = `${sprite(k.id + best)}<span class="pips">${k.variants.map((_, v) => `<i class="${counts[k.id]?.[v] ? 'on' : ''}"></i>`).join('')}</span>`;
        item.setAttribute('aria-label', have ? `${plainName(k)}, ${have} of ${k.variants.length} kinds found` : 'Not found yet');
        item.onclick = () => showFind(k, counts[k.id] ?? []);
        return item;
      }));
      section.append(head, row);
      return section;
    }),
  );
}

/** One treasure, large, with all its variants and what is known about it. */
function showFind(kind, counts) {
  const total = counts.reduce((sum, n) => sum + (n ?? 0), 0);
  const best = Math.max(0, kind.variants.findIndex((_, v) => counts[v]));
  $('find-art').className = `sheet-art big r${kind.rarity}${total ? '' : ' unknown'}`;
  $('find-art').innerHTML = sprite(kind.id + best);
  $('find-name').textContent = total ? plainName(kind) : 'Not found yet';
  const where = kind.id === SECRET_KIND ? 'A legend. No map leads to it.' : `Lies on ${liesOn(kind.id) === 'easy' ? 'every map' : `${liesOn(kind.id)} maps${liesOn(kind.id) === 'hard' ? ' and expert ones' : ' and harder'}`}.`;
  $('find-kind').textContent = `${capital(RARITY[kind.rarity])}. ${total ? `Dug up ${total === 1 ? 'once' : `${total} times`}.` : where}`;
  $('find-text').textContent = total ? kind.lore : '';
  $('find-variants').innerHTML = kind.variants.length < 2 ? '' : kind.variants
    .map((name, v) => `<li class="${counts[v] ? '' : 'unknown'}">${sprite(kind.id + v)}<span>${name}${counts[v] ? ` ×${counts[v]}` : ''}</span></li>`)
    .join('');
  $('find').showModal();
}

/** The pages of all routes sailed, newest first. */
function showLogbook() {
  const { sailed, stars } = store.getSea();
  const routes = Math.floor(sailed / MAPS_PER_ROUTE);
  $('logbook-pages').replaceChildren(...Array.from({ length: routes }, (_, k) => {
    const i = routes - 1 - k;
    const earned = stars.slice(i * MAPS_PER_ROUTE, (i + 1) * MAPS_PER_ROUTE).reduce((sum, n) => sum + n, 0);
    const page = document.createElement('li');
    page.append(Object.assign(document.createElement('b'), { textContent: `${routeName(i)}, ${earned} of 30 stars` }), pageOf(i));
    return page;
  }));
  $('logbook').showModal();
}

function showStory(set, found) {
  $('find-art').className = 'sheet-art';
  $('find-art').innerHTML = '';
  $('find-name').textContent = set.name;
  $('find-kind').textContent = found >= 3 ? set.story[0] : `Find ${3 - found} more of this set to read the first page.`;
  $('find-text').textContent = found === 6 ? set.story[1] : found >= 3 ? `The second page is still missing. ${6 - found} more to find.` : '';
  $('find-variants').innerHTML = '';
  $('find').showModal();
}

/* Status, tools and messages */

function sayFind(find, isNew) {
  const { rarity } = kindOf(find);
  const note = [rarity > 1 && `${RARITY[rarity]} find`, isNew && 'new to your hoard'].filter(Boolean).join(', ');
  $('message').classList.remove('long');
  $('message').innerHTML = `<strong class="r${rarity}">${nameOf(find)}</strong>${note ? `<span>${capital(note)}</span>` : ''}`;
}

function say(text) {
  $('message').textContent = text;
  $('message').classList.toggle('long', text.length > 105);
}

function renderStatus() {
  if (!game) return;
  const { size, regions, code } = game.level;
  const found = new Map(cellsWith(CHEST).map((a) => [regions[a], a]));
  const plain = store.settings.performance;
  const key = `${code} ${plain}`;
  if ($('tracker').dataset.map !== key || !$('tracker').children.length) {
    $('tracker').dataset.map = key;
    $('tracker').innerHTML = Array.from({ length: size }, (_, g) => `<i style="background-color:${board.colourOf(g)}"></i>`).join('');
  }
  $('tracker').dataset.count = `${found.size}/${size}`;
  // Only a slot that changed is touched, so that the others keep still.
  [...$('tracker').children].forEach((slot, g) => {
    if (slot.classList.contains('found') === found.has(g)) return;
    slot.classList.toggle('found', found.has(g));
    const find = game.finds[found.get(g)];
    slot.innerHTML = found.has(g) ? (!plain && find && drawingOf(find)) || sprite('chest0') : '';
  });
  const coins = coinsFor(game.special, game.stage, game.blind);
  $('lives').innerHTML = Array.from(
    { length: coins },
    (_, i) => `<b class="${i < game.lives ? '' : 'lost'}">${sprite('coin0')}</b>`,
  ).join('');
  $('lives').setAttribute('aria-label', `${game.lives} of ${coins} coins left`);
  renderClock();
  renderTools();
}

function renderTools() {
  renderToolsFor(game);
}

function renderToolsFor(g) {
  const live = g !== null && g === game && clockStart !== null;
  const left = Math.max(0, HINTS - (g?.hintsUsed ?? 0));
  for (const id of ['undo', 'clear', 'hint']) $(id).hidden = Boolean(g?.blind);
  $('undo').disabled = !live || !g.history.some((h) => undoable(h).length);
  $('clear').disabled = !live || !g.cells.includes(MARK);
  $('hint').disabled = !live;
  $('hint').querySelector('span').textContent = live && g.pendingHint ? 'Do it' : 'Hint';
  $('hint').classList.toggle('active', Boolean(live && g.pendingHint));
  $('hint-count').textContent = left || '+';
  $('hint-count').hidden = g?.mode === 'tutorial';
  $('pause').disabled = g === null || g !== game;
  // Fields too small for a safe double tap get the button in any case.
  $('spade').hidden = !store.settings.digButton && !(g && $('board').clientWidth / g.level.size < 29);
  $('spade').disabled = !live;
  $('spade').setAttribute('aria-pressed', digging);
}

function afterMove() {
  if (!game) return;
  if (game.pendingHint && hintIsDone()) {
    game.pendingHint = null;
    board.highlight();
  }
  renderStatus();
  save();
  if (!game.pendingHint) guide();
  checkCrosses();
  if (!game?.pendingHint) teach();
}

/* Each harder idea is shown once, for free, the first time it is the next step on the voyage. */
const LESSONS = {
  blocker: ['blocking', (unit) => `A new trick: a treasure here would touch or block every free field of ${unit}. So it must be empty.`],
  pair: ['pairs', (unit, target) => `A new trick: ${unit} fit only into ${target}. They use both up, so nothing else there can hold a treasure.`],
  triple: ['triples', (unit, target) => `A new trick: ${unit} share ${target} among the three of them. Everything else there is empty.`],
  deadend: ['suppose', (unit) => `A new trick: suppose a treasure lay here, and follow it on. ${unit[0].toUpperCase() + unit.slice(1)} would run out of fields, so it is empty.`],
};

function teach() {
  if (!game || game.blind || !(game.stage > 0) || !cellsWith(CHEST).length) return;
  const { size, regions } = game.level;
  if (cellsWith(MARK).some(treasureAt)) return;
  const step = nextStep(size, regions, cellsWith(CHEST), [...cellsWith(MARK), ...cellsWith(SKULL)]);
  const [name, text] = LESSONS[step?.kind] ?? [];
  if (!name || !store.once(name)) return;
  const { unit, target } = unitNames(step, size, board.colourName);
  game.pendingHint = { ...step, text: text(unit, target) };
  showHint();
  renderTools();
}

function save() {
  if (!game) return;
  syncClock();
  store.setOpenMap(store.saveKey(game));
  store.putSave({ ...game, history: game.history.filter((h) => h.length).slice(-60) });
}

/* Clock: runs only while the map is visible */

let clockStart = null;
let clockTimer = 0;
let unsaved = 0; // time on the clock that is not in the total playtime yet

function syncClock() {
  if (clockStart === null) return;
  const now = performance.now();
  const passed = Math.round(now - clockStart);
  game.timeMs += passed;
  unsaved += passed;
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
  renderTools();
  clockTimer = setInterval(renderClock, store.settings.performance ? 100 : 250);
  renderClock();
}

function keepPlaytime() {
  if (unsaved) store.addPlaytime(unsaved);
  unsaved = 0;
}

function stopClock() {
  renderClock();
  keepPlaytime();
  clockStart = null;
  clearInterval(clockTimer);
  renderTools();
}

/** Hides the board. text null uncovers it again. */
function cover(text, canResume = true) {
  $('cover').hidden = text === null;
  $('board').inert = text !== null; // no reading or reaching fields under the cover
  $('cover').classList.toggle('loading', !canResume);
  $('cover-text').textContent = text ?? '';
  $('resume').hidden = !canResume;
}

/** Opens a sheet over the map. The map is covered, so that nobody studies it for free. */
function openOver(id) {
  if (id === 'settings') showVersion();
  if (game && canPlay()) {
    stopClock();
    save();
    cover('The clock is stopped.', false);
    $('cover').classList.remove('loading');
    waiting = true;
  }
  $(id).showModal();
}
/** The version, and for the installed app how much of the screen it got. */
function showVersion() {
  const app = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  $('version').textContent = `Version ${$('version').dataset.version}${app ? `, ${innerHeight} of ${screen.height} high` : ''}`;
}

let waiting = false; // the map goes on when the sheet closes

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
  board.focus();
  emitEvent('resume');
}

/* ------------------------------------------------------------------ */
/* Dialogs and buttons                                                 */
/* ------------------------------------------------------------------ */

let logView = 'best'; // what the log shows: best, average, digs or progress

/** A date like "27 Dec 2026" from "2026-12-27". */
function dayAndYear(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/* Getting better: a chart of the times, for one kind of map or all of them */
const PROGRESS_INFO = 'Your later maps against your earlier ones of the same kind, first tries only.';
let progressKind = ''; // empty for all kinds

const kindName = (kind) => {
  const [size, difficulty, blind] = kind.split('-');
  return `${blind ? 'Ultra hard, ' : ''}${size}×${size} ${difficulty}`;
};

function renderProgress() {
  const runs = store.getRuns();
  const kinds = kindsToShow(runs);
  if (!kinds.includes(progressKind)) progressKind = '';
  $('progress-kind').hidden = $('progress-chart').hidden = !kinds.length;
  if (!kinds.length) {
    const n = stillMissing(runs);
    $('progress-text').textContent = `Win ${n} more ${n === 1 ? 'map' : 'maps'} of one size and difficulty at the first try, and your progress shows here.`;
    return;
  }
  $('progress-kind').replaceChildren(new Option('All kinds of map', ''), ...kinds.map((kind) => new Option(kindName(kind), kind)));
  $('progress-kind').value = progressKind;

  const { points, line, faster, digs } = progressOf(runs, progressKind || null);
  const percent = Math.round(Math.abs(faster) * 100);
  const [before, now] = digs.map((d) => d.toFixed(1));
  $('progress-text').innerHTML = `<b>${percent < 3 ? 'As fast as before' : `${percent}% ${faster > 0 ? 'faster' : 'slower'}`}</b>`
    + `<span>${before === now ? `${now} wrong digs per map, as before` : `Wrong digs per map: ${before} before, ${now} now`}</span>`;

  // One very slow map must not flatten all the others, so it is drawn at the edge.
  const values = points.map((p) => p.value);
  const middle = [...values].sort((a, b) => a - b)[values.length >> 1];
  const top = Math.max(...line, Math.min(Math.max(...values), middle * 2)) * 1.05;
  const low = Math.min(...values) * 0.9;
  const x = (i) => ((i + 0.5) / points.length) * 100;
  const y = (value) => (1 - (Math.min(value, top) - low) / (top - low)) * 100;
  const dots = values.map((v, i) => `M${x(i).toFixed(2)} ${y(v).toFixed(2)}h0`).join('');
  const curve = line.map((v, i) => `${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join('L');
  $('progress-plot').innerHTML = `<path class="dots" d="${dots}"/><path class="curve" d="M${curve}"/><path class="picked" d=""/>`;
  $('progress-top').textContent = progressKind ? formatTime(top) : 'slower';
  $('progress-low').textContent = progressKind ? formatTime(low) : 'faster';
  const caption = `${points.length} maps, the newest on the right`;
  $('progress-caption').textContent = caption;
  $('progress-plot').setAttribute('aria-label', `Times of ${points.length} maps, oldest first: ${percent < 3 ? 'about the same' : `${percent}% ${faster > 0 ? 'shorter' : 'longer'}`} in the later half`);

  // Touching the chart names the map under the finger.
  $('progress-chart').onpointermove = $('progress-chart').onpointerdown = ({ clientX }) => {
    const { left, width } = $('progress-plot').getBoundingClientRect();
    const i = Math.max(0, Math.min(points.length - 1, Math.floor(((clientX - left) / width) * points.length)));
    const { kind, ms, mistakes, at } = points[i];
    $('progress-plot').querySelector('.picked').setAttribute('d', `M${x(i)} ${y(values[i])}h0`);
    $('progress-caption').textContent = `${kindName(kind)}: ${formatTime(ms)}, ${mistakes} wrong, ${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
  };
  $('progress-chart').onpointerleave = () => {
    $('progress-plot').querySelector('.picked').setAttribute('d', '');
    $('progress-caption').textContent = caption;
  };
}
$('progress-kind').onchange = ({ target }) => {
  progressKind = target.value;
  renderProgress();
};

let logBlind = false; // the table shows normal maps or those in ultra hard mode, never both together

function renderLog() {
  const bests = store.getBests();
  const stats = store.getStats();
  const cell = (key) => {
    const kind = stats.kinds[key];
    if (logView === 'best') return bests[key] ? formatTime(bests[key]) : '·';
    if (logView === 'average') return kind?.timed ? formatTime(kind.ms / kind.timed) : '·';
    return kind ? (kind.mistakes / (kind.won + kind.lost)).toFixed(1) : '·';
  };
  const played = [...Object.keys(bests), ...Object.keys(stats.kinds)];
  const isBlind = (key) => key.endsWith('-blind');
  if (!played.some(isBlind)) logBlind = false;
  else if (played.every(isBlind)) logBlind = true;
  const both = played.some(isBlind) && !played.every(isBlind);
  const key = (size, difficulty) => store.kindKey({ size, difficulty, blind: logBlind });
  // The same rows in every view, so that nothing jumps.
  const known = (n) => DIFFICULTIES.some((d) => played.includes(key(n, d)));
  const corner = both ? `<button id="log-blind" aria-label="Showing ${logBlind ? 'ultra hard' : 'normal'} maps. Switch">${logBlind ? 'Ultra hard' : 'Normal'} ›</button>` : logBlind ? 'Ultra hard' : '';
  const head = `<tr><th>${corner}</th>${DIFFICULTIES.map((d) => `<th scope="col">${capital(d)}</th>`).join('')}</tr>`;
  const rows = [...SIZES, ...ULTRA_SIZES].filter(known)
    .map((n) => `<tr><th scope="row">${n}×${n}</th>${DIFFICULTIES.map((d) => `<td>${cell(key(n, d))}</td>`).join('')}</tr>`);
  $('log-table').innerHTML = rows.length ? head + rows.join('') : '<tr><td class="none">Your times and wrong digs for every size and level will stand here.</td></tr>';
  $('log-views').hidden = !rows.length;
  $('log-table').hidden = logView === 'progress';
  $('log-progress').hidden = logView !== 'progress';
  if (logView === 'progress') renderProgress();
  for (const button of $('log-views').children) button.setAttribute('aria-pressed', button.dataset.times === logView);

  const wins = store.getWins();
  const flawless = store.getFlawless();
  const sum = store.sumStats(stats);
  const maps = sum.won + sum.lost;
  const since = stats.since ? `since ${dayAndYear(stats.since)}` : '';
  $('log-info').textContent = store.cannotSave() ? 'This browser blocks saving. Your progress will be lost when you close it.'
    : !rows.length ? `${wins ? '' : 'No hoards found yet. '}Everything is kept on this device.`
    : !maps ? 'Averages and wrong digs are counted from your next map on.'
    : logView === 'progress' ? PROGRESS_INFO
    : logView === 'average' ? `Average time of maps won at the first try${since && `, ${since}`}.`
    : logView === 'digs' ? `Wrong digs per map, won or lost${since && `, ${since}`}. Hints used: ${sum.hints}.`
    : since ? `First tries only. Averages and wrong digs count ${since}.`
    : 'Best times count first tries only. Everything is kept on this device.';

  $('log-stats').innerHTML = [
    [wins, wins === 1 ? 'hoard' : 'hoards'], [starTotal(), 'stars'], [flawless.total, 'flawless'], [flawless.best, 'best run'],
    [sum.timed ? formatTime(sum.ms / sum.timed) : '·', 'avg. time'],
    [maps ? sum.mistakes : '·', sum.mistakes === 1 ? 'wrong dig' : 'wrong digs'],
    [maps ? (sum.mistakes / maps).toFixed(1) : '·', 'per map'],
    [maps ? `${Math.floor((sum.won / maps) * 100)}%` : '·', 'maps won'],
  ].map(([n, text]) => `<li><b>${n}</b>${text}</li>`).join('');
}

/* A secret: five quick taps on the average time tell how long you have played in all */
let timeTaps = [];
$('log-stats').onclick = ({ target }) => {
  if (target.closest('li') !== $('log-stats').children[4]) return void (timeTaps = []);
  const now = performance.now();
  timeTaps = [...timeTaps.filter((t) => now - t < 3000), now];
  if (timeTaps.length < 5) return;
  timeTaps = [];
  const { ms, since } = store.getPlaytime();
  const minutes = Math.floor(ms / 60_000);
  $('playtime-total').textContent = minutes < 60 ? `${minutes} min ${Math.floor(ms / 1000) % 60} s` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  $('playtime-info').textContent = `That is how long you have hunted for treasure${since ? ` since ${dayAndYear(since)}` : ''}, on every map, won, lost or left behind.`;
  emitEvent('unlock');
  $('playtime').showModal();
};
$('log-table').onclick = ({ target }) => {
  if (!target.closest('#log-blind')) return;
  logBlind = !logBlind;
  renderLog();
};
$('log-views').onclick = ({ target }) => {
  const view = target.closest('button')?.dataset.times;
  if (!view) return;
  logView = view;
  renderLog();
};

function renderRuleDemo() {
  const map = 'aabbabbbcccdccdd'; // a solved 4 x 4 map
  const chests = [2, 4, 11, 13];
  const colour = { a: '#e04058', b: '#ebc42f', c: '#27519f', d: '#86dd7c' };
  $('rule-demo').innerHTML = [...map]
    .map((g, a) => `<i style="background-color:${colour[g]}">${chests.includes(a) ? sprite('chest0') : '<svg><use href="#cross"/></svg>'}</i>`)
    .join('');
}

const tabs = [...document.querySelectorAll('[data-tab]')];
tabs.forEach((tab, i) => {
  tab.onclick = () => showTab(tab.dataset.tab);
  tab.onkeydown = ({ key }) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[key];
    if (!step) return;
    const next = tabs[(i + step + tabs.length) % tabs.length];
    next.focus();
    showTab(next.dataset.tab);
  };
});
$('sail').onclick = sail;
$('open-looks').onclick = () => {
  renderLooks();
  $('table').showModal();
};
$('table').addEventListener('close', () => {
  $('open-looks').querySelector('small').textContent = LOOKS.find((l) => l.id === store.settings.look)?.name ?? '';
});

/* A copy of the progress, for a new phone or a cleaned browser */
$('open-credits').onclick = () => $('credits').showModal();
$('open-copy').onclick = () => {
  $('copy-status').textContent = '';
  $('copy-restore').hidden = true;
  $('copy').showModal();
};
$('copy-save').onclick = async () => {
  const file = new File([makeBackup(localStorage)], 'hoardoku-progress.json', { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  $('copy-status').textContent = 'Saved as hoardoku-progress.json.';
};
$('copy-file').onchange = async () => {
  const [file] = $('copy-file').files;
  $('copy-file').value = '';
  if (!file) return;
  const good = file.size < 2e6 ? readBackup(await file.text()) : null;
  $('copy-restore').hidden = !good;
  if (!good) {
    $('copy-status').textContent = 'This file is not a copy of Hoardoku progress.';
    return;
  }
  const { done } = JSON.parse(good['hoardoku.voyage'] ?? '{"done":0}');
  $('copy-status').textContent = `This copy has ${JSON.parse(good['hoardoku.wins'] ?? '0')} hoards and ${done} maps of the voyage. It replaces the progress on this device.`;
  $('copy-restore').onclick = () => {
    stopGame();
    restoreBackup(good, localStorage);
    location.reload();
  };
};
$('lesson').onclick = () => {
  waiting = false;
  $('rules').close();
  $('settings').close();
  openGame(FIRST_MAP);
};
$('star-total').onclick = () => showTab('log');
$('open-custom').onclick = () => {
  $('custom').showModal();
  prepareNext(choice.size, choice.difficulty);
};
$('sea-blind').onclick = () => {
  choice.seaBlind = !choice.seaBlind;
  store.setChoice(choice);
  renderVoyage();
  renderContinue();
};
$('blind').onchange = () => {
  choice.blind = $('blind').checked;
  store.setChoice(choice);
  renderSetup();
};
$('start').onclick = () => {
  $('custom').close();
  openGame({ size: choice.size, difficulty: choice.difficulty, mode: 'custom', blind: Boolean(choice.blind) });
};
$('leave').onclick = goHome;
$('pause').onclick = pause;
$('resume').onclick = resume;
$('undo').onclick = undo;
$('hint').onclick = hint;
$('clear').onclick = clearMarks;
$('spade').onclick = () => {
  digging = !digging;
  forgetTap();
  renderTools();
};
for (const id of ['open-help', 'settings-help']) {
  $(id).onclick = () => openOver('rules');
}
for (const id of ['open-settings', 'game-settings']) {
  $(id).onclick = () => {
    $('open-looks').querySelector('small').textContent = LOOKS.find((l) => l.id === store.settings.look)?.name ?? '';
    openOver('settings');
  };
}

for (const id of ['rules', 'settings']) {
  $(id).addEventListener('close', () => {
    if (!waiting || document.querySelector('dialog[open]')) return;
    waiting = false;
    if (game) resume();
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

/* The table under the map: one look for every island that is done. */
function renderLooks() {
  const voyage = store.getVoyage();
  $('looks').replaceChildren(
    ...LOOKS.map((look) => {
      const open = isUnlocked(look, voyage);
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'swatch';
      swatch.dataset.look = look.id;
      if (look.id === 'voyage') swatch.innerHTML = '<svg viewBox="0 0 48 48"><use href="#compass"/></svg>';
      swatch.setAttribute('aria-pressed', store.settings.look === look.id);
      swatch.setAttribute('aria-label', open ? look.name : `Locked. Finish ${ISLANDS[look.island].name}.`);
      if (!open) swatch.innerHTML = '<svg><use href="#lock"/></svg>';
      swatch.onclick = () => {
        $('look-name').textContent = open ? look.name : voyage.done >= look.island * PER_ISLAND ? `Finish ${ISLANDS[look.island].name} for this one.` : 'Waits on an uncharted island.';
        if (!open) return;
        wearLook(look.id);
        for (const s of $('looks').children) s.setAttribute('aria-pressed', s === swatch);
      };
      return swatch;
    }),
  );
  $('look-name').textContent = LOOKS.find((l) => l.id === store.settings.look)?.name ?? '';
}

const homeLook = () => ISLANDS[placeOf(Math.min(store.getVoyage().done, TOTAL_MAPS - 1)).island].look;

function applySettings() {
  wearTable(game ? (game.stage < TOTAL_MAPS ? ISLANDS[placeOf(game.stage).island].look : null) : homeLook());

  document.documentElement.toggleAttribute('data-performance', store.settings.performance);
  if (!game) return;
  board.show(game.level, { letters: store.settings.letters, flat: store.settings.performance });
  game.cells.forEach((state, a) => state !== EMPTY && board.paint(a, state));
  if (game.pendingHint) showHint();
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
  const hero = $('sea-chart');
  if (store.getVoyage().done >= TOTAL_MAPS && !hero.classList.contains('kraken')) return playFinale();
  if (hero.classList.contains('kraken') || ++knocks < 5) return;
  knocks = 0;
  hero.classList.add('kraken');
  emitEvent('secret');
  setTimeout(() => {
    if (!store.getHoard().counts[SECRET_KIND]) {
      store.addToHoard([[SECRET_KIND, 0]], 150);
      renderHoard();
    }
    $('secret-art').innerHTML = sprite(`${SECRET_KIND}0`);
    if (!$('home').hidden && !document.querySelector('dialog[open]')) $('secret').showModal();
  }, 3600);
  setTimeout(() => hero.classList.remove('kraken'), 5200);
};
new ResizeObserver(() => $('home').hidden || renderChart()).observe($('sea-chart'));

document.addEventListener(
  'click',
  (e) => e.target.closest('button, summary') && emitEvent('tap'),
  true,
);
addEventListener('keydown', (e) => {
  if (!game || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  const act = { h: hint, u: undo, p: () => (canPlay() ? pause() : resume()) }[e.key.toLowerCase()];
  act?.();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
addEventListener('pagehide', () => {
  save();
  keepPlaytime();
});

if (history.state?.map) history.replaceState(null, '');
applySettings();
tearEdges();
showTab(location.hash.includes('level=') ? 'daily' : 'play');
addEventListener('hashchange', () => location.hash.includes('level=') && showTab('daily'));
// Safari ignores touch-action for pinching.
// The frame around the focused button or field is for keyboards.
addEventListener('keydown', () => { document.documentElement.dataset.keys = ''; }, true);
addEventListener('pointerdown', () => { delete document.documentElement.dataset.keys; }, true);
addEventListener('gesturestart', (e) => e.preventDefault());
setStarter((options) => openGame(options.title === FIRST_MAP.title ? FIRST_MAP : options));
renderRuleDemo();
$('sea-chart').classList.add('opening');
setTimeout(() => $('sea-chart').classList.remove('opening'), 2600);
$('lose-art').innerHTML = sprite('skullgold0');
setTimeout(() => $('title-card').remove(), calm.matches ? 0 : 1700);
const left = location.hash.includes('level=') ? null : store.findSave(store.getOpenMap());
showHome();
// Closed or reloaded in the middle of a map: back to it, paused.
if (left) openGame({ ...left.level, mode: left.mode, title: left.title, meta: left.meta, stage: left.stage, blind: left.blind }).then(pause);

/**
 * The secret notebook: lessons and timed practice for getting fast. Builds its own screen, keeps its own
 * records and never touches the voyage, the hoard or the best times. Knock five times on the title to find it.
 */
import { CHAPTERS, HANDS, SHAPES, explain, lessonOf, nextFinding } from './notebook.js';
import { findings, provable, read, roundLength, rulesOut, makePosition } from './drills.js';
import { createBoard, EMPTY, MARK, CHEST, SKULL } from './board.js';
import { emitEvent, onLoss } from './hooks.js';
import * as store from './store.js';

const KNOCKS = 5;
const KNOCK_GAP_MS = 1500;
const DOUBLE_TAP_MS = 280; // as on a real map
const MISS_MS = 5000;
const KIND = { last: 'single', bare: 'single', line: 'confined', close: 'blocker', suppose: 'deadend' };
const kindOf = (chapter) => KIND[chapter.id] ?? chapter.id;
const PRACTICE = CHAPTERS.filter((c) => c.drill);
const SEALS = ['Finished', 'No mistake, no help', 'Fast'];
const ALL = 7; // three seals as bits

const icon = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const BOOK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 3v18M12 8l4 4M16 8l-4 4"/></svg>';

const screen = document.createElement('main');
screen.id = 'training';
screen.className = 'screen';
screen.hidden = true;
screen.innerHTML = `
  <header class="bar">
    <div class="bar-side"><button class="icon" id="nb-leave" aria-label="Back">${icon('i-back')}</button></div>
    <div class="bar-mid"><h1 id="nb-title"></h1><div id="nb-clock" role="timer" hidden></div></div>
    <div class="bar-side"><button class="icon" data-audio-mute aria-label="Mute"><svg viewBox="0 0 24 24"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path class="loud" d="M15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/><path class="muted" d="M16 9.500l5 5M21 9.500l-5 5"/></svg></button></div>
  </header>
  <section id="nb-contents">
    <div class="paper"><p id="nb-intro"></p></div>
    <div id="nb-tricks" class="nb-tiles"></div>
    <h2>Rough water</h2>
    <div id="nb-scenes" class="nb-tiles"></div>
  </section>
  <section id="nb-hands" hidden>
    <div class="paper"><dl>${HANDS.map(([what, why]) => `<dt>${what}</dt><dd>${why}</dd>`).join('')}</dl></div>
    <button id="nb-hands-next" class="primary">Next page</button>
  </section>
  <section id="nb-play" hidden>
    <ol id="nb-pips" aria-hidden="true"></ol>
    <div class="board-wrap">
      <div id="nb-board" class="board" role="grid" aria-label="Practice map"></div>
      <div id="nb-cover" class="cover" hidden></div>
    </div>
    <p id="nb-message" class="message" aria-live="polite"></p>
    <div class="tools">
      <button id="nb-left"></button>
      <button id="nb-dig" aria-pressed="false" hidden>${icon('i-spade')}<span>Dig</span></button>
      <button id="nb-right" class="primary"></button>
    </div>
  </section>`;
document.getElementById('game').after(screen);
const $ = (id) => document.getElementById(id);

const formatTime = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
const say = (text) => {
  $('nb-message').textContent = text;
  $('nb-message').classList.toggle('long', text.length > 105);
};

/* ------------------------------------------------------------------ */
/* Opening and leaving                                                 */
/* ------------------------------------------------------------------ */

let chapter = null; // the open page, or null for the contents
let lesson = null; // { pages, at }
let round = null; // see startRound

function show(part) {
  for (const id of ['contents', 'hands', 'play']) $(`nb-${id}`).hidden = id !== part;
  $('nb-clock').hidden = part !== 'play' || !round;
  screen.dataset.part = part;
}

function open() {
  const book = store.getNotebook();
  const first = !book.found;
  if (first) store.saveNotebook({ ...book, found: true });
  history.pushState({ notebook: 'contents' }, '');
  $('home').hidden = true;
  screen.hidden = false;
  showContents(first);
  if (first) {
    emitEvent('secret');
    showMark();
  }
}

function close() {
  stop();
  screen.hidden = true;
  $('home').hidden = false;
  emitEvent('home');
}

addEventListener('popstate', () => {
  if (screen.hidden) return;
  if (!history.state?.notebook) close();
  else showContents();
});
if (history.state?.notebook) history.replaceState(null, '');
$('nb-leave').onclick = () => history.back();

/** Ends whatever is on the page. */
function stop() {
  pauseClock();
  waitingFor = null;
  round = null;
  lesson = null;
  chapter = null;
}

function showContents(first = false) {
  stop();
  show('contents');
  $('nb-title').textContent = 'Isa Vane’s notebook';
  const { chapters } = store.getNotebook();
  const sealed = PRACTICE.every(({ id }) => chapters[id]?.seals === ALL);
  $('nb-intro').textContent = first ? 'The board gives way, and there it lies: everything she knew about finding treasure fast.'
    : sealed ? 'Every page is sealed. On the last one she wrote: “You dig like me now.”'
    : 'Each page has a lesson and practice maps. Practice never counts for your log.';
  const next = CHAPTERS.find(({ id, drill }) => drill && !chapters[id]?.seals);
  const tile = (c) => {
    const { seals = 0, best } = chapters[c.id] ?? {};
    const button = document.createElement('button');
    button.className = `quiet${c === next ? ' nb-next' : ''}`;
    const count = [1, 2, 4].filter((bit) => seals & bit).length;
    button.innerHTML = `<b>${c.name}</b><small>${c.drill ? `<span class="nb-seals">${sealsOf(seals)}</span>${best ? seconds(best / roundLength(c.id)) : ''}` : 'Six habits'}</small>`;
    if (c.drill) button.setAttribute('aria-label', `${c.name}, ${count} of 3 seals${best ? `, best ${seconds(best / roundLength(c.id))} per map` : ''}`);
    button.onclick = () => turnTo(c);
    return button;
  };
  $('nb-tricks').replaceChildren(...CHAPTERS.filter((c) => !c.scene).map(tile));
  $('nb-scenes').replaceChildren(...CHAPTERS.filter((c) => c.scene).map(tile));
}
const sealsOf = (seals) => [1, 2, 4].map((bit) => `<i class="${seals & bit ? 'on' : ''}"></i>`).join('');

/** Opens a page. Going back from any page leads to the contents. */
function turnTo(next) {
  if (history.state?.notebook !== 'page') history.pushState({ notebook: 'page' }, '');
  stop();
  chapter = next;
  $('nb-title').textContent = chapter.name;
  if (!chapter.drill) {
    show('hands');
    return;
  }
  prepare(chapter.id, 0);
  startLesson();
}
$('nb-hands-next').onclick = () => turnTo(CHAPTERS[1]);

/* ------------------------------------------------------------------ */
/* The map                                                             */
/* ------------------------------------------------------------------ */

let position = null;
let cells = []; // state of every field
let digging = false;

const board = createBoard($('nb-board'), {
  tap,
  dig: (a) => (chapter?.dig ? tryDig(a) : tap(a)),
  stroke,
  strokeEnd: () => { missedInStroke = false; },
  assist: () => {
    if (!chapter?.dig || digging) return;
    digging = true;
    renderButtons();
    say('The Dig button is on now. Press a field to dig there.');
  },
  treasureArt: () => null,
  stateOf: (a) => cells[a] ?? EMPTY,
});
const fieldAt = (a) => $('nb-board').querySelectorAll('.cell')[a];

function lay(next, asked = false) {
  position = next;
  cells = position.regions.map((_, a) => (position.treasures.includes(a) ? CHEST : position.crosses.includes(a) ? MARK : EMPTY));
  board.show(position, { letters: store.settings.letters, flat: store.settings.performance });
  cells.forEach((state, a) => state !== EMPTY && paint(a, state));
  for (const a of position.crosses) fieldAt(a).classList.add('given');
  if (asked) for (const a of position.frame ?? []) fieldAt(a).classList.add('asked');
}

function paint(a, state) {
  cells[a] = state;
  board.paint(a, state);
}

/** Shows one page of an explanation on the map. */
function illustrate(stage) {
  clearGhosts();
  board.highlight(stage.area, stage.focus);
  for (const a of stage.ghosts ?? []) {
    board.paint(a, CHEST);
    fieldAt(a).classList.add('ghost');
  }
  say(stage.text);
}
function clearGhosts() {
  for (const cell of $('nb-board').querySelectorAll('.ghost')) {
    cell.classList.remove('ghost');
    const a = [...$('nb-board').querySelectorAll('.cell')].indexOf(cell);
    board.paint(a, cells[a]);
  }
}

function pips(count, at, missed = []) {
  $('nb-pips').innerHTML = Array.from({ length: count }, (_, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}${missed.includes(i) ? ' missed' : ''}"></li>`).join('');
}

function cover(html) {
  $('nb-cover').hidden = html === null;
  $('nb-cover').innerHTML = html ?? '';
  $('nb-board').inert = html !== null;
}

/* ------------------------------------------------------------------ */
/* Lessons                                                             */
/* ------------------------------------------------------------------ */

function startLesson() {
  round = null;
  // Colour names depend on how the board paints a map, so it is asked with that map on it.
  const names = (p) => {
    lay(p);
    return board.colourName;
  };
  lesson = { pages: [], at: 0 };
  // Each example is named while its own map lies on the board.
  lesson.pages = lessonOf(chapter, names);
  show('play');
  showPage();
}

function showPage() {
  const { pages, at } = lesson;
  const { position: map, stage } = pages[at];
  lay(map);
  for (const a of stage.crosses ?? []) paint(a, MARK);
  illustrate(stage);
  cover(stage.shapes ? shapeCard() : null);
  pips(pages.length, at);
  renderButtons();
}

const shapeCard = () => `<div class="nb-shapes">${SHAPES.map(({ name, cells: gold, blocked }) => `<figure><div>${Array.from({ length: 15 }, (_, i) => i + 5)
  .map((a) => `<i class="${gold.includes(a) ? 'gold' : ''}">${blocked.includes(a) ? icon('cross') : ''}</i>`).join('')}</div><figcaption>${name}</figcaption></figure>`).join('')}</div>`;

/* ------------------------------------------------------------------ */
/* Practice                                                            */
/* ------------------------------------------------------------------ */

/* Positions are made in the background, one ahead. */
let worker = null;
let asked = 0;
const ready = new Map(); // 'drill at': a position, or the promise of one
const answers = new Map();

function make(drill, at) {
  return new Promise((resolve) => {
    const here = () => setTimeout(() => resolve(makePosition(drill, at)), 30);
    try {
      if (!worker) {
        worker = new Worker(new URL('./drills-worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => {
          answers.get(data.id)?.resolve(data.position);
          answers.delete(data.id);
        };
        worker.onerror = () => {
          for (const { here: instead } of answers.values()) instead();
          answers.clear();
          worker = { postMessage: ({ id }) => { answers.get(id)?.here(); answers.delete(id); } };
        };
      }
      const id = ++asked;
      answers.set(id, { resolve, here });
      worker.postMessage({ id, drill, at });
    } catch {
      here();
    }
  });
}
function prepare(drill, at) {
  const key = `${drill} ${at}`;
  if (!ready.has(key)) ready.set(key, make(drill, at));
  return ready.get(key);
}

function startRound() {
  lesson = null;
  round = { at: -1, timeMs: 0, misses: 0, helps: 0, missed: [], solved: true, help: null, digs: 0, over: false };
  show('play');
  nextMap();
}

let waitingFor = null;
async function nextMap() {
  round.at++;
  const { at } = round;
  const drill = chapter.id;
  const mine = waitingFor = {};
  board.highlight();
  say('');
  cover('<p>Unrolling a map…</p>');
  round.solved = true;
  renderButtons();
  const map = await prepare(drill, at);
  if (waitingFor !== mine) return; // left in the meantime
  ready.delete(`${drill} ${at}`);
  prepare(drill, (at + 1) % roundLength(drill));
  Object.assign(round, { solved: false, help: null, digs: chapter.id === 'finish' ? 3 : 1 });
  digging = store.settings.digButton && digging;
  lay(map, true);
  cover(null);
  pips(roundLength(drill), at, round.missed);
  say(chapter.ask);
  renderButtons();
  runClock();
}

/* The clock runs only while a map waits for an answer and can be seen. */
let clockStart = null;
let clockTimer = 0;
function syncClock() {
  if (clockStart === null || !round) return;
  const now = performance.now();
  round.timeMs += now - clockStart;
  clockStart = now;
}
function renderClock() {
  syncClock();
  if (round) $('nb-clock').textContent = formatTime(round.timeMs);
}
function runClock() {
  if (clockStart !== null || !round || round.solved || document.hidden) return;
  clockStart = performance.now();
  clockTimer = setInterval(renderClock, 250);
  renderClock();
}
function pauseClock() {
  renderClock();
  clockStart = null;
  clearInterval(clockTimer);
}
document.addEventListener('visibilitychange', () => (document.hidden ? pauseClock() : runClock()));

const live = () => round && !round.solved && !waitsForMap();
const waitsForMap = () => !$('nb-cover').hidden;
const treasureAt = (a) => position.solution[Math.floor(a / position.size)] === a % position.size;
const cellsWith = (state) => cells.flatMap((s, a) => (s === state ? [a] : []));
const now = () => ({ ...position, treasures: cellsWith(CHEST), crosses: [...cellsWith(MARK), ...cellsWith(SKULL)] });

let lastTap = { cell: -1, at: 0 };
let missedInStroke = false;

function tap(a, at = performance.now()) {
  if (!live()) return;
  if (!chapter.dig) {
    cross(a);
    return;
  }
  if (digging || (lastTap.cell === a && at - lastTap.at < DOUBLE_TAP_MS)) {
    lastTap = { cell: -1, at: 0 };
    tryDig(a);
    return;
  }
  const crossed = cells[a] === MARK;
  lastTap = { cell: crossed ? -1 : a, at };
  toggle(a, crossed ? EMPTY : MARK);
}

function toggle(a, state) {
  if (cells[a] > MARK || cells[a] === state || position.crosses.includes(a)) return;
  paint(a, state);
  emitEvent(state === MARK ? 'mark' : 'unmark');
  if (round.help) refreshHelp();
}

function stroke(a, value) {
  if (!live()) return;
  if (chapter.dig) toggle(a, value);
  else if (value === MARK && !missedInStroke) cross(a);
}

function miss(text) {
  round.misses++;
  if (!round.missed.includes(round.at)) round.missed.push(round.at);
  round.timeMs += MISS_MS;
  emitEvent('mistake', { livesLeft: 3 });
  renderClock();
  pips(roundLength(chapter.id), round.at, round.missed);
  say(`${text} 5 seconds added.`);
}

/** Pages that ask for crosses: each one has to follow from the trick. */
function cross(a) {
  if (cells[a] !== EMPTY) return;
  const known = read(position);
  const all = findings(position, kindOf(chapter), known);
  if (position.frame && !position.frame.includes(a)) {
    say('Only the two framed fields are in question.');
    return;
  }
  if (all.some((f) => f.remove.includes(a))) {
    paint(a, MARK);
    emitEvent('mark');
    const whole = all.find((f) => f.remove.includes(a) && f.remove.every((b) => cells[b] === MARK));
    if (whole) solve(whole);
    else say('Right. There is more of it.');
    return;
  }
  board.shake(a);
  if (!treasureAt(a) && provable(position, a, known)) {
    emitEvent('blocked');
    say('That one is empty too, but by another trick. Look again.');
    return;
  }
  missedInStroke = true;
  miss(treasureAt(a) ? 'A treasure could lie here.' : 'Nothing rules this field out yet.');
}

function tryDig(a) {
  if (!live() || cells[a] > MARK) return;
  if (cellsWith(CHEST).some((t) => rulesOut(position, t, a))) {
    board.shake(a, 'nudge');
    emitEvent('blocked');
    say('A treasure you can see already rules this field out.');
    if (cells[a] === EMPTY) paint(a, MARK);
    return;
  }
  if (!treasureAt(a)) {
    paint(a, SKULL);
    board.shake(a);
    miss('Nothing here.');
    if (round.help) refreshHelp();
    return;
  }
  const before = now();
  paint(a, CHEST);
  if (!store.settings.performance) board.unearth(a, 1);
  emitEvent('treasure', { kind: 'coins' });
  round.help = null;
  board.highlight();
  if (--round.digs) {
    if (store.settings.autoCross) cells.forEach((s, b) => s === EMPTY && rulesOut(position, a, b) && paint(b, MARK));
    say(round.digs === 1 ? 'One more.' : 'Two more.');
    renderButtons();
    return;
  }
  const single = chapter.scene ? null : findings(before, 'single').find((f) => f.place === a);
  solve(single, chapter.scene ? wayTo() : 'There it is.');
}

/** How the notebook would have found it, in the names of its own tricks. */
function wayTo() {
  if (chapter.id === 'finish') return 'All three. That is how a map should end.';
  const names = { single: 'last field', confined: 'flat colour', blocker: 'shape', pair: 'pair', triple: 'triple', deadend: 'suppose' };
  let known = position;
  const way = [];
  for (;;) {
    const step = nextFinding(known);
    if (way.at(-1) !== names[step.kind]) way.push(names[step.kind]);
    if (step.place !== undefined) break;
    known = { ...known, crosses: [...known.crosses, ...step.remove] };
  }
  return `There it is. One way to it: ${way.join(', ')}.`;
}

/** A map is done: the clock stops, and the reason is shown until the next one. */
function solve(finding, text = '') {
  pauseClock();
  round.solved = true;
  round.help = null;
  for (const a of position.frame ?? []) fieldAt(a).classList.remove('asked');
  if (finding) illustrate(explain(finding, position, board.colourName).at(-1));
  else {
    board.highlight();
    say(text);
  }
  emitEvent('region', { done: round.at + 1, total: roundLength(chapter.id) });
  pips(roundLength(chapter.id), round.at + 1, round.missed);
  renderButtons();
}

/* Help: the reason in pages, and at the end the crosses or the dig itself. It costs the second seal. */

function help() {
  if (!live()) return;
  if (!round.help) {
    const wrong = cellsWith(MARK).find(treasureAt);
    round.helps++;
    emitEvent('hint');
    if (wrong !== undefined) {
      board.highlight([wrong], [wrong]);
      say('This cross is wrong. Tap it to take it away.');
      return;
    }
    const known = chapter.scene ? now() : position;
    const finding = chapter.scene ? nextFinding(known)
      : findings(position, kindOf(chapter)).find((f) => !position.frame || position.frame.includes(f.remove[0]));
    round.help = { finding, stages: explain(finding, known, board.colourName), at: 0 };
  } else if (round.help.at < round.help.stages.length - 1) {
    round.help.at++;
  } else {
    const { finding } = round.help;
    round.help = null;
    clearGhosts();
    board.highlight();
    if (finding.place !== undefined) {
      if (cells[finding.place] === MARK) paint(finding.place, EMPTY);
      tryDig(finding.place);
    } else {
      for (const a of finding.remove) if (cells[a] === EMPTY) paint(a, MARK);
      emitEvent('mark');
      if (chapter.dig) say('Go on from here.');
      else solve(finding);
    }
    renderButtons();
    return;
  }
  illustrate(round.help.stages[round.help.at]);
  renderButtons();
}

/** The map changed under an explanation, so that starts over when it is asked for again. */
function refreshHelp() {
  round.help = null;
  clearGhosts();
  board.highlight();
  say(chapter.ask);
  renderButtons();
}

/* ------------------------------------------------------------------ */
/* The end of a round                                                  */
/* ------------------------------------------------------------------ */

function endRound() {
  const count = roundLength(chapter.id);
  const { misses, helps } = round;
  const timeMs = Math.round(round.timeMs);
  round.over = true;
  const book = store.getNotebook();
  const { seals: had = 0, first = null, best = null } = book.chapters[chapter.id] ?? {};
  const earned = 1 | (!misses && !helps ? 2 : 0) | (!helps && timeMs <= chapter.par * 1000 * count ? 4 : 0);
  const isBest = !helps && (best === null || timeMs < best);
  const record = { seals: had | earned };
  // Only rounds without help are compared.
  if (!helps || first !== null) record.first = first ?? timeMs;
  if (isBest || best !== null) record.best = isBest ? timeMs : best;
  book.chapters[chapter.id] = record;
  store.saveNotebook(book);

  const per = (ms) => seconds(ms / count);
  const compare = helps ? 'With help, so the time does not count.'
    : best === null ? `Your first time here. The third seal needs ${chapter.par} s per map.`
    : isBest ? `Your best so far. Your first round took ${per(first)} per map.`
    : `Your best is ${per(best)} per map.`;
  board.highlight();
  cover(`<h2>${isBest && best !== null ? 'Faster than ever' : 'Page done'}</h2>
    <p class="big-time">${per(timeMs)}</p><p class="nb-per">per map</p>
    <ul class="nb-result">${SEALS.map((name, i) => `<li class="${earned & (1 << i) ? 'on' : ''}"><i></i>${i === 2 ? `Under ${chapter.par} s` : name}</li>`).join('')}</ul>`);
  say(compare);
  if (record.seals !== had) emitEvent('rank');
  else if (isBest) emitEvent('record');
  renderButtons();
}

/* ------------------------------------------------------------------ */
/* The two buttons                                                     */
/* ------------------------------------------------------------------ */

function renderButtons() {
  const [left, right] = [$('nb-left'), $('nb-right')];
  const set = (button, text, act) => {
    button.textContent = text;
    button.disabled = !act;
    button.onclick = act;
  };
  const isDig = Boolean(round && !round.over && chapter?.dig && (store.settings.digButton || digging));
  $('nb-dig').hidden = !isDig;
  $('nb-dig').setAttribute('aria-pressed', digging);
  if (lesson) {
    const { pages, at } = lesson;
    const turn = (to) => () => {
      lesson.at = to;
      showPage();
    };
    if (at) set(left, 'Back', turn(at - 1));
    else set(left, 'Practise now', startRound);
    if (at < pages.length - 1) set(right, 'Next', turn(at + 1));
    else set(right, 'Practise', startRound);
  } else if (round.over) {
    const next = CHAPTERS[CHAPTERS.indexOf(chapter) + 1];
    set(left, 'Again', startRound);
    set(right, next ? next.name : 'All pages', next ? () => turnTo(next) : () => history.back());
  } else if (round.solved) {
    const waits = waitsForMap();
    set(left, 'Lesson', startLessonAgain);
    set(right, round.at + 1 < roundLength(chapter.id) ? 'Next map' : 'Finish', waits ? null : () => (round.at + 1 < roundLength(chapter.id) ? nextMap() : endRound()));
  } else {
    set(left, 'Lesson', startLessonAgain);
    const { help: page } = round;
    set(right, !page ? 'Show me' : page.at < page.stages.length - 1 ? 'And then?' : 'Do it', help);
  }
}
function startLessonAgain() {
  pauseClock();
  waitingFor = null;
  startLesson();
}
$('nb-dig').onclick = () => {
  digging = !digging;
  renderButtons();
};

/* ------------------------------------------------------------------ */
/* Finding it                                                          */
/* ------------------------------------------------------------------ */

const title = document.querySelector('#home h1');
const mark = document.createElement('button');
mark.id = 'notebook';
mark.className = 'nb-mark';
mark.setAttribute('aria-label', 'Isa Vane’s notebook');
mark.innerHTML = BOOK;
mark.onclick = open;
title.after(mark);
const showMark = () => { mark.hidden = !store.getNotebook().found; };
showMark();

let knocks = 0;
let knockedAt = 0;
title.addEventListener('click', () => {
  const at = performance.now();
  knocks = at - knockedAt < KNOCK_GAP_MS ? knocks + 1 : 1;
  knockedAt = at;
  emitEvent('blocked');
  title.classList.remove('knock');
  void title.offsetWidth;
  title.classList.add('knock');
  if (knocks < KNOCKS) return;
  knocks = 0;
  open();
});

/* Whoever runs out of coins gets a clue. */
const clue = document.createElement('p');
clue.className = 'nb-clue';
clue.textContent = 'Carved into the table: “Stuck? Knock five times on Hoardoku. I. V.”';
document.getElementById('lose-retry').before(clue);
onLoss(() => { clue.hidden = store.getNotebook().found; });

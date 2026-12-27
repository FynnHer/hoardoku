// The Daily and Challenge parts of the interface: fills the "home" and "win" slots.
import { dateKey, dailySpec, dailyDateOf, createDailyLog } from './daily.js';
import { challengeUrl, readChallenge, readPastedChallenge, formatTime, describeRun, compareRuns, resultText, ordinal, shareLink, copyLink } from './challenge.js';
import { drawCard } from './card.js';
import { startLevel, onWin, onEvent } from './hooks.js';
import { formatLevelCode, randomSeed } from './generator.js';
import { findSave, getWins, saveKey } from './store.js';

const log = createDailyLog({
  getItem: (k) => localStorage.getItem(k),
  setItem: (k, v) => localStorage.setItem(k, v),
});

const LINK_ERRORS = {
  version: 'This link is from another version of Hoardoku. Reload the game, or ask for a new link.',
  damaged: 'This challenge link is damaged. Ask your friend to send it again.',
};

let challenge = readChallenge(location.href);

// All text goes in as text, never as HTML, because links come from strangers.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null));
  return node;
}

const slot = (name) => document.querySelector(`[data-slot="${name}"]`);
const describe = ({ size, difficulty, blind }) => `${blind ? 'Ultra hard, ' : ''}${size} × ${size}, ${difficulty}`;
const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

function niceDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
}

const savedGame = (spec) => findSave(saveKey({ level: { code: formatLevelCode(spec) }, blind: spec.blind }));

function play(spec, target = null) {
  const daily = dailyDateOf(spec);
  // A map that was already begun keeps the day it was begun on, and its time to beat.
  const begun = savedGame(spec)?.meta;
  const beat = target ?? begun?.target ?? null;
  const goal = beat ? `: beat ${formatTime(beat.ms)}` : '';
  // Opening a map adds a history entry. Without this, going back would bring a won challenge back.
  clearHash();
  startLevel({
    ...spec,
    mode: daily ? 'daily' : 'challenge',
    title: daily ? `Daily${goal || `, ${niceDate(daily)}`}` : `Challenge${goal}`,
    meta: { startedKey: begun?.startedKey ?? dateKey(), target: beat },
  });
}

// "Continue, 1:24 so far" when the map was left unfinished, otherwise null.
function continueLabel(spec) {
  const save = savedGame(spec);
  return save ? `Continue, ${formatTime(save.timeMs)} so far` : null;
}

function coinsLine(spec) {
  const save = savedGame(spec);
  return save ? el('p', { textContent: `${save.lives} ${save.lives === 1 ? 'coin' : 'coins'} left.` }) : null;
}

function clearHash() {
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
}

function dropChallenge() {
  challenge = null;
  clearHash();
}

function openSheet(title, ...content) {
  const close = el('button', { type: 'button', className: 'plain', textContent: 'Close', onclick: () => sheet.close() });
  const sheet = el('dialog', { className: 'sheet', onclose: () => sheet.remove() }, el('h2', { textContent: title }), ...content, close);
  sheet.setAttribute('aria-label', title);
  document.body.append(sheet);
  sheet.showModal();
  return sheet;
}

/** Big buttons for dailies and challenges, a small one for any other map. */
function shareButtons(spec, run, small = false, { finds = [], title = '' } = {}) {
  const url = challengeUrl(location.href, spec, run);
  const daily = dailyDateOf(spec);
  const name = daily ? `Hoardoku, ${niceDate(daily)}` : 'Hoardoku';
  const text = resultText(`${name} (${describe(spec)})`, run, daily ? log.streak(dateKey()) : 0);
  let file = null; // drawn ahead, because sharing must follow the tap at once
  drawCard({
    title: daily ? 'Treasure of the day' : /\d\/\d$/.test(title) ? title.replace(/ \d\/\d$/, '') : 'Hoard found',
    finds,
    subtitle: `${daily ? `${niceDate(daily)}, ` : ''}${describe(spec)}`,
    time: formatTime(run.ms),
    lost: Math.min(run.mistakes, 3),
    note: 'Can you beat me?',
  }).then((picture) => { file = picture; }, () => {});
  const copy = el('button', { type: 'button', className: 'social-button social-quiet', textContent: 'Copy link' });
  copy.onclick = async () => show(await copyLink(url));
  // The button itself reports success, so the layout never grows.
  const show = (outcome) => {
    if (outcome === 'copied') {
      copy.textContent = 'Copied';
      setTimeout(() => { copy.textContent = 'Copy link'; }, 2000);
    } else if (outcome === 'manual') {
      const byHand = el('input', { className: 'social-input', readOnly: true, value: url });
      byHand.setAttribute('aria-label', 'Challenge link');
      openSheet('Copy this link', byHand);
      byHand.select();
    }
  };
  return el('div', { className: `social-share${small ? ' social-small' : ''}` },
    el('div', { className: 'social-row' },
      el('button', { type: 'button', className: 'social-button', textContent: 'Challenge a friend',
        onclick: async () => show(await shareLink({ title: 'Hoardoku', text, url, file })) }),
      copy));
}

function challengeCard() {
  if (!challenge) return null;
  const close = el('button', { type: 'button', className: 'social-button social-quiet', textContent: 'Dismiss',
    onclick: () => { dropChallenge(); renderHome(); } });
  if (challenge.error) {
    return el('section', { className: 'social-card' }, el('p', { textContent: LINK_ERRORS[challenge.error] }), close);
  }
  const { spec, run } = challenge;
  const daily = dailyDateOf(spec);
  return el('section', { className: 'social-card social-challenge' },
    el('h2', { textContent: 'You have been challenged' }),
    el('p', { textContent: `${daily ? `Treasure of the day, ${niceDate(daily)}: ` : ''}${describe(spec)}.${spec.blind ? ' No crosses, no hints, and one wrong dig ends it.' : ''}${run ? ` Time to beat: ${describeRun(run)}.` : ''}` }),
    coinsLine(spec),
    el('div', { className: 'social-row' },
      el('button', { type: 'button', className: 'social-button', textContent: continueLabel(spec) ?? 'Accept', onclick: () => play(spec, run) }),
      close));
}

/* The calendar: this month on tall screens, the last seven days on short ones. Past maps stay open. */
let pickedDay = null; // null: today
let monthsBack = 0;

function dayButton(key, today, text) {
  const result = log.get(key);
  const state = result ? (result.onDay ? 'found' : 'found late') : '';
  const day = el('button', { type: 'button', className: state, textContent: text, disabled: key > today });
  day.setAttribute('aria-label', `${niceDate(key)}: ${result ? describeRun(result) : 'not found'}`);
  day.setAttribute('aria-pressed', key === (pickedDay ?? today));
  if (key === today) day.classList.add('today');
  day.onclick = () => {
    monthSheet?.closest('dialog').close();
    pickedDay = key === today ? null : key;
    renderHome();
  };
  return day;
}

const weekday = (date) => date.toLocaleDateString('en-GB', { weekday: 'narrow' });

function weekRow(today) {
  return el('div', { className: 'social-week' }, ...log.week(today).map(({ key }) => {
    const [y, m, d] = key.split('-').map(Number);
    return dayButton(key, today, weekday(new Date(y, m - 1, d)));
  }));
}

function monthView(today) {
  const [thisYear, thisMonth] = today.split('-').map(Number);
  const at = new Date(thisYear, thisMonth - 1 - monthsBack, 1);
  const [y, m] = [at.getFullYear(), at.getMonth() + 1];
  const first = (at.getDay() + 6) % 7; // weeks start on Monday
  const month = el('div', { className: 'social-month' },
    ...Array.from({ length: 7 }, (_, i) => el('b', { textContent: weekday(new Date(2024, 0, 1 + i)) })),
    ...Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => dayButton(dateKey(new Date(y, m - 1, i + 1)), today, String(i + 1))));
  month.children[7].style.gridColumnStart = first + 1;
  const turn = (by, sign, label) => {
    const button = el('button', { type: 'button', textContent: sign, disabled: monthsBack + by < 0 || monthsBack + by > 11, onclick: () => { monthsBack += by; renderHome(); } });
    button.setAttribute('aria-label', label);
    return button;
  };
  return [
    el('div', { className: 'social-month-head' }, turn(1, '‹', 'Earlier month'),
      el('b', { textContent: at.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) }), turn(-1, '›', 'Later month')),
    month,
  ];
}

/* Short screens show the month in a sheet. */
let monthSheet = null;
function openMonth() {
  const box = el('div', { className: 'social-sheet' }, ...monthView(dateKey()));
  const sheet = openSheet('Every daily', box);
  monthSheet = box;
  sheet.addEventListener('close', () => { monthSheet = null; });
}

function dailyCard() {
  const today = dateKey();
  if (pickedDay >= today) pickedDay = null;
  const key = pickedDay ?? today;
  const spec = dailySpec(key);
  const done = log.get(key);
  const streak = log.streak(today);
  const begun = continueLabel(spec);
  const warmUp = !pickedDay && !done && !begun && getWins() < 3 && spec.difficulty !== 'easy';
  const note = warmUp ? 'Today’s is a big one. Warm up first?'
    : pickedDay && !done ? 'A late find fills the day, but not the streak.'
    : !done && !begun ? 'Mondays are small, Sundays are the big ones.'
    : null;
  return el('section', { className: 'social-card' },
    el('h2', { textContent: pickedDay ? 'An earlier treasure' : 'Treasure of the day' }),
    el('p', { textContent: `${niceDate(key)}: ${describe(spec)}. The same map for everyone.` }),
    done ? el('p', { className: 'social-time', textContent: `${done.tries > 1 ? 'Found' : 'Your time'}: ${describeRun(done)}` }) : null,
    weekRow(today),
    ...monthView(today),
    streak ? el('p', { textContent: `Streak: ${days(streak)}. Best: ${days(log.bestStreak())}.` }) : null,
    done ? null : coinsLine(spec),
    note ? el('p', { textContent: note }) : null,
    done ? shareButtons(spec, done) : el('div', { className: 'social-row' },
      el('button', { type: 'button', className: 'social-button', textContent: begun ?? (pickedDay ? 'Play this map' : 'Play today’s map'),
        onclick: () => play(dailySpec(pickedDay ?? dateKey())) }),
      warmUp ? el('button', { type: 'button', className: 'social-button social-quiet', textContent: 'Warm up',
        onclick: () => startLevel({ size: 6, difficulty: 'easy', seed: randomSeed(), title: 'Warm-up' }) }) : null));
}

// Installed iPhone apps never receive tapped links, so a link can also be pasted.
function openPasteSheet() {
  const input = el('input', { className: 'social-input', type: 'text', placeholder: 'Paste the link here', autocomplete: 'off' });
  input.setAttribute('aria-label', 'Challenge link from a friend');
  const status = el('p', { className: 'social-status', role: 'status' });
  const form = el('form', { className: 'social-form' }, input, status,
    el('button', { className: 'primary', textContent: 'Open challenge' }));
  const sheet = openSheet('Paste a challenge link', form);
  form.onsubmit = (e) => {
    e.preventDefault();
    const found = readPastedChallenge(input.value);
    if (!found || found.error) {
      status.textContent = found ? LINK_ERRORS[found.error] : 'There is no challenge link in that text.';
      return;
    }
    challenge = found;
    sheet.close();
    renderHome();
  };
}

// One card at a time, because no screen may scroll. The daily returns after Dismiss or a win.
let shownDay = '';
function renderHome() {
  shownDay = dateKey();
  slot('home')?.replaceChildren(
    challengeCard() ?? dailyCard(),
    el('div', { className: 'pair' },
      el('button', { type: 'button', className: 'quiet social-more', textContent: 'Whole month', onclick: openMonth }),
      el('button', { type: 'button', className: 'quiet', textContent: 'Got a challenge link?', onclick: openPasteSheet })),
  );
  monthSheet?.replaceChildren(...monthView(shownDay));
}

function renderWin({ finds, title, size, difficulty, seed, meta, timeMs, attempt, mistakes, hintsUsed, blind }) {
  const spec = { size, difficulty, seed, blind };
  const run = { ms: timeMs, tries: attempt, mistakes, hints: hintsUsed };
  const lines = [];
  let shared = run;
  if (meta?.target) lines.push(compareRuns(run, meta.target));
  const daily = dailyDateOf(spec);
  if (daily) {
    const { result, first, saved } = log.record(daily, run, meta?.startedKey ?? dateKey());
    shared = result;
    if (!first) lines.push(`Your first finish counts for the daily: ${describeRun(result)}.`);
    else if (!saved) lines.push('This browser did not allow saving, so your time will be lost when you close it.');
    if (first && attempt > 1) lines.push(`Found on your ${ordinal(attempt)} try: good for your streak, not a first-try time.`);
    const streak = log.streak(dateKey());
    if (streak) lines.push(`Daily streak: ${days(streak)}.`);
  }
  if (challenge?.spec && challenge.spec.seed === seed) dropChallenge();
  slot('win')?.replaceChildren(el('p', { textContent: lines.join(' ') }), shareButtons(spec, shared, !daily && !meta?.target, { finds, title }));
  renderHome();
}

onWin(renderWin);
// 'home' is announced just before the game saves itself, so wait for that to finish.
onEvent((name) => { if (name === 'home') queueMicrotask(renderHome); });
addEventListener('hashchange', () => {
  const found = readChallenge(location.href);
  if (found) { challenge = found; renderHome(); }
});
// A game left open overnight should offer the new day's map.
document.querySelector('#tab-daily')?.addEventListener('click', () => {
  pickedDay = null;
  monthsBack = 0;
  renderHome();
});
setInterval(() => { if (dateKey() !== shownDay) renderHome(); }, 15_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderHome(); });
renderHome();

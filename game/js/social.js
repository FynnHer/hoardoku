// The Daily and Challenge parts of the interface: fills the "home" and "win" slots.
import { dateKey, dailySpec, dailyDateOf, createDailyLog } from './daily.js';
import { challengeUrl, readChallenge, readPastedChallenge, formatTime, shareLink, copyLink } from './challenge.js';
import { startLevel, onWin } from './hooks.js';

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
const describe = ({ size, difficulty }) => `${size} × ${size}, ${difficulty}`;
const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

function niceDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
}

function play(spec, target = null) {
  const daily = dailyDateOf(spec);
  startLevel({
    ...spec,
    mode: daily ? 'daily' : 'challenge',
    title: daily ? `Treasure of the day, ${niceDate(daily)}` : 'Challenge',
    meta: { startedKey: dateKey(), target },
  });
}

function dropChallenge() {
  challenge = null;
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

function shareButtons(spec, ms) {
  const url = challengeUrl(location.href, spec, ms);
  const daily = dailyDateOf(spec);
  const what = daily ? `the Hoardoku treasure of the day (${niceDate(daily)})` : `this ${spec.difficulty} ${spec.size} × ${spec.size} Hoardoku`;
  const text = `I found ${what} in ${formatTime(ms)}. Can you beat me?`;
  const status = el('p', { className: 'social-status', role: 'status' });
  const byHand = el('input', { className: 'social-input', readOnly: true, hidden: true, value: url });
  byHand.setAttribute('aria-label', 'Challenge link');
  const show = (outcome) => {
    status.textContent = { shared: '', cancelled: '', copied: 'Link copied.', manual: 'Copy this link:' }[outcome];
    byHand.hidden = outcome !== 'manual';
    if (outcome === 'manual') byHand.select();
  };
  return el('div', { className: 'social-share' },
    el('div', { className: 'social-row' },
      el('button', { type: 'button', className: 'social-button', textContent: 'Challenge a friend',
        onclick: async () => show(await shareLink({ title: 'Hoardoku', text, url })) }),
      el('button', { type: 'button', className: 'social-button social-quiet', textContent: 'Copy link',
        onclick: async () => show(await copyLink(url)) })),
    status, byHand);
}

function challengeCard() {
  if (!challenge) return null;
  const close = el('button', { type: 'button', className: 'social-button social-quiet', textContent: 'Dismiss',
    onclick: () => { dropChallenge(); renderHome(); } });
  if (challenge.error) {
    return el('section', { className: 'social-card' }, el('p', { textContent: LINK_ERRORS[challenge.error] }), close);
  }
  const { spec, ms } = challenge;
  const daily = dailyDateOf(spec);
  return el('section', { className: 'social-card social-challenge' },
    el('h2', { textContent: 'You have been challenged' }),
    el('p', { textContent: `${daily ? `Treasure of the day, ${niceDate(daily)}: ` : ''}${describe(spec)}.${ms ? ` Time to beat: ${formatTime(ms)}.` : ''}` }),
    el('div', { className: 'social-row' },
      el('button', { type: 'button', className: 'social-button', textContent: 'Accept', onclick: () => play(spec, ms) }),
      close));
}

function dailyCard() {
  const today = dateKey();
  const spec = dailySpec(today);
  const done = log.get(today);
  const streak = log.streak(today);
  return el('section', { className: 'social-card' },
    el('h2', { textContent: 'Treasure of the day' }),
    el('p', { textContent: `${niceDate(today)}: ${describe(spec)}. The same map for everyone.` }),
    done ? el('p', { className: 'social-time', textContent: `Your time: ${formatTime(done.ms)}` }) : null,
    streak ? el('p', { textContent: `Streak: ${days(streak)}. Best: ${days(log.bestStreak())}.` }) : null,
    done ? shareButtons(spec, done.ms) : el('button', { type: 'button', className: 'social-button',
      textContent: 'Play today’s map', onclick: () => play(dailySpec(dateKey())) }));
}

function pasteCard() {
  const input = el('input', { className: 'social-input', type: 'text', placeholder: 'Paste the link here', autocomplete: 'off' });
  input.setAttribute('aria-label', 'Challenge link from a friend');
  const status = el('p', { className: 'social-status', role: 'status' });
  const form = el('form', { className: 'social-row' }, input,
    el('button', { className: 'social-button social-quiet', textContent: 'Open' }));
  form.onsubmit = (e) => {
    e.preventDefault();
    const found = readPastedChallenge(input.value);
    if (!found || found.error) {
      status.textContent = found ? LINK_ERRORS[found.error] : 'There is no challenge link in that text.';
      return;
    }
    challenge = found;
    renderHome();
    slot('home').scrollIntoView({ block: 'start' });
  };
  return el('details', { className: 'social-card' }, el('summary', { textContent: 'Got a challenge link?' }), form, status);
}

function renderHome() {
  slot('home')?.replaceChildren(...[challengeCard(), dailyCard(), pasteCard()].filter(Boolean));
}

function renderWin({ size, difficulty, seed, meta, timeMs }) {
  const spec = { size, difficulty, seed };
  const lines = [];
  let shareMs = timeMs;
  const target = meta?.target;
  if (target) {
    const gap = Math.floor(target / 1000) - Math.floor(timeMs / 1000);
    if (gap > 0) lines.push(`You beat your friend’s ${formatTime(target)} by ${formatTime(gap * 1000)}.`);
    else if (gap === 0) lines.push(`A tie with your friend at ${formatTime(target)}.`);
    else lines.push(`Your friend’s ${formatTime(target)} still stands, by ${formatTime(-gap * 1000)}.`);
  }
  const daily = dailyDateOf(spec);
  if (daily) {
    const { result, first, saved } = log.record(daily, timeMs, meta?.startedKey ?? dateKey());
    shareMs = result.ms;
    if (!first) lines.push(`Your first time counts for the daily: ${formatTime(result.ms)}.`);
    else if (!saved) lines.push('This browser did not allow saving, so your time will be lost when you close it.');
    const streak = log.streak(dateKey());
    if (streak) lines.push(`Daily streak: ${days(streak)}.`);
  }
  if (challenge?.spec && challenge.spec.seed === seed) dropChallenge();
  slot('win')?.replaceChildren(...lines.map((t) => el('p', { textContent: t })), shareButtons(spec, shareMs));
  renderHome();
}

onWin(renderWin);
addEventListener('hashchange', () => {
  const found = readChallenge(location.href);
  if (found) { challenge = found; renderHome(); }
});
// A game left open overnight should offer the new day's map.
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderHome(); });
renderHome();

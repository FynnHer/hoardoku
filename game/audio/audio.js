/**
 * Music, sounds and vibration for Hoardoku. Listens to the game's events, fills the
 * "settings" slot, and keeps the player's choices in the browser.
 */
import { onEvent } from '../js/hooks.js';
import { createMusic } from './music.js';
import { bump, isAppleTouch, setTicks, stopVibration, support, vibrate } from './haptics.js';

const KEY = 'hoardoku.audio';
const prefs = { music: true, musicVolume: 0.6, sound: true, soundVolume: 0.8, vibration: true, muted: false };
try {
  Object.assign(prefs, JSON.parse(localStorage.getItem(KEY)));
} catch {
  // Unreadable or blocked storage: start with the defaults.
}
function savePrefs() {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Private mode: the choice lasts until the page closes.
  }
}

const EFFECTS = [
  'tap', 'mark1', 'mark2', 'mark3', 'unmark', 'dig', 'note', 'coins', 'gem', 'goblet', 'pearl', 'relic', 'bell',
  'rare', 'mistake', 'undo', 'hint', 'start', 'pause', 'win', 'loss', 'sweep',
  'golden', 'giant', 'cursed',
];
const REVEALS = ['coins', 'gem', 'goblet', 'pearl', 'relic', 'bell'];
/** The game's treasure names, matched to the reveal that suits them. */
const KINDS = [
  [/coin|gold|doubloon|ingot|purse|chest/, 'coins'],
  [/gem|ruby|emerald|sapphire|diamond|crystal|crown|ring|amulet/, 'gem'],
  [/goblet|cup|chalice|sword|cutlass|dagger|lamp|compass|spyglass/, 'goblet'],
  [/pearl|shell|necklace/, 'pearl'],
  [/relic|skull|idol|mask|map|bone|totem|bottle/, 'relic'],
  [/bell|anchor|key/, 'bell'],
];
/** D minor pentatonic: each treasure found on a map climbs one step. */
const CLIMB = [-12, -9, -7, -5, -2, 0, 3, 5, 7, 10, 12, 15, 17, 19];

const page = document.documentElement;
const quick = () => page.classList.contains('performance') || page.hasAttribute('data-performance');

/* ---------- engine ---------- */

let ctx = null;
let master, musicBus, musicFilter, musicDuck, soundBus, music;
const files = new Map();
const buffers = new Map();

const fetchFile = (path) => {
  if (!files.has(path)) {
    const request = fetch(new URL(path, import.meta.url)).then((r) => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.arrayBuffer();
    });
    request.catch(() => files.delete(path));
    files.set(path, request);
  }
  return files.get(path);
};

const decode = (data) => new Promise((done, fail) => ctx.decodeAudioData(data, done, fail));

/** Music is big once decoded, so it is fetched and decoded for each use and then let go. */
async function loadMusic(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return decode(await response.arrayBuffer());
}

async function loadEffect(name) {
  const buffer = await decode((await fetchFile(`sfx/${name}.mp3`)).slice(0));
  // mp3 starts with a few silent milliseconds, which would make taps feel late
  const data = buffer.getChannelData(0);
  let start = 0;
  while (start < data.length && Math.abs(data[start]) < 0.004) start++;
  buffers.set(name, { buffer, offset: Math.max(0, start / buffer.sampleRate - 0.002) });
}

function build() {
  // "ambient" follows the iPhone's silent switch and leaves the player's own music running
  if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  master = ctx.createDynamicsCompressor();
  master.threshold.value = -9;
  master.ratio.value = 6;
  master.attack.value = 0.003;
  master.release.value = 0.2;
  master.connect(ctx.destination);
  soundBus = ctx.createGain();
  soundBus.connect(master);
  musicBus = ctx.createGain();
  musicDuck = ctx.createGain();
  musicFilter = ctx.createBiquadFilter();
  musicFilter.type = 'lowpass';
  musicFilter.frequency.value = 18000;
  musicBus.connect(musicFilter).connect(musicDuck).connect(master);
  music = createMusic(ctx, musicBus, loadMusic);
  applyPrefs();
  for (const name of EFFECTS) loadEffect(name).catch((error) => console.warn('Sound missing', error));
}

const curve = (volume) => volume ** 1.6; // sliders feel even to the ear

function applyPrefs() {
  if (!ctx) return;
  const now = ctx.currentTime;
  musicBus.gain.setTargetAtTime(curve(prefs.musicVolume) * 1.6, now, 0.03);
  soundBus.gain.setTargetAtTime(prefs.sound && !prefs.muted ? curve(prefs.soundVolume) : 0, now, 0.02);
  if (prefs.music && !prefs.muted && prefs.musicVolume > 0 && !quick()) music.start();
  else music.stop();
}

/** Phones allow sound only after a touch, and stop it again after calls or a locked screen. */
function wake() {
  if (prefs.muted || (!prefs.music && !prefs.sound)) return;
  if (!ctx) build();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
  window.addEventListener(type, (e) => e.isTrusted && wake(), { capture: true, passive: true });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopVibration();
    ctx?.suspend();
  } else {
    ctx?.resume().catch(() => {});
  }
});
window.addEventListener('pagehide', () => ctx?.suspend());

/* ---------- effects ---------- */

function play(name, { gain = 1, semitones = 0, delay = 0 } = {}) {
  const sound = buffers.get(name);
  if (!ctx || !prefs.sound || !sound) return null;
  const node = ctx.createBufferSource();
  node.buffer = sound.buffer;
  node.playbackRate.value = 2 ** (semitones / 12);
  const level = ctx.createGain();
  level.gain.value = gain;
  node.connect(level).connect(soundBus);
  node.start(ctx.currentTime + delay, sound.offset);
  node.onended = () => level.disconnect();
  return { node, level };
}

/** Win, loss and Easter egg pieces are long: leaving the screen fades them and gives the music back. */
let longPieces = [];
function playLong(name, options) {
  const piece = play(name, options);
  if (piece) longPieces.push(piece);
}
let afterWin = 0;
function endLongPieces() {
  clearTimeout(afterWin);
  stopRumble();
  if (!ctx || !longPieces.length) return;
  const now = ctx.currentTime;
  for (const { node, level } of longPieces) {
    level.gain.setValueAtTime(level.gain.value, now);
    level.gain.linearRampToValueAtTime(0, now + 0.3);
    node.stop(now + 0.3);
  }
  longPieces = [];
  const back = musicDuck.gain.value;
  musicDuck.gain.cancelScheduledValues(now);
  musicDuck.gain.setValueAtTime(back, now);
  musicDuck.gain.linearRampToValueAtTime(1, now + 0.8);
}

function duck(depth, seconds) {
  if (!ctx) return;
  const now = ctx.currentTime;
  musicDuck.gain.cancelScheduledValues(now);
  musicDuck.gain.setTargetAtTime(depth, now, 0.08);
  musicDuck.gain.setTargetAtTime(1, now + seconds, 0.7);
}

/**
 * iPhones can't play vibration patterns, so there each buzz becomes a short, low thump.
 * The speaker shakes the case a little with it. The pitch is the D of the music.
 */
let thumps = [];
function stopRumble() {
  if (!ctx) return;
  for (const { tone, level } of thumps) {
    level.gain.cancelScheduledValues(ctx.currentTime);
    level.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
    tone.stop(ctx.currentTime + 0.05);
  }
  thumps = [];
}
function rumble(pattern) {
  if (!ctx || !prefs.sound) return;
  stopRumble();
  let at = ctx.currentTime;
  pattern.forEach((ms, i) => {
    const seconds = ms / 1000;
    if (i % 2 === 0) {
      const strength = Math.min(0.55, 0.12 + ms / 260);
      const length = Math.max(0.05, seconds);
      const tone = ctx.createOscillator();
      const level = ctx.createGain();
      tone.type = 'triangle';
      tone.frequency.setValueAtTime(220, at);
      tone.frequency.exponentialRampToValueAtTime(146.8, at + 0.03);
      level.gain.setValueAtTime(0, at);
      level.gain.linearRampToValueAtTime(strength, at + 0.004);
      level.gain.setTargetAtTime(0, at + length * 0.6, length * 0.25);
      tone.connect(level).connect(soundBus);
      tone.start(at);
      tone.stop(at + length * 2.2);
      tone.onended = () => level.disconnect();
      thumps.push({ tone, level });
    }
    at += seconds;
  });
}

function feel(name, detail = {}) {
  if (!prefs.vibration) return;
  const fast = quick();
  const pattern = vibrate(name, fast, detail);
  if (fast) return;
  bump(name, detail);
  // plain taps and marks have a sound of their own that is short enough
  if (pattern && support === 'limited' && !['tap', 'mark', 'unmark'].includes(name)) rumble(pattern);
}

const muffle = (on) => ctx && musicFilter.frequency.setTargetAtTime(on ? 480 : 18000, ctx.currentTime, 0.25);
const vary = (range) => (Math.random() * 2 - 1) * range;

let bag = [];
let lastReveal = null;
function chooseReveal(kind) {
  const known = kind && (REVEALS.find((r) => r === kind) ?? KINDS.find(([words]) => words.test(String(kind).toLowerCase()))?.[1]);
  if (known) return known;
  if (!bag.length) {
    bag = [...REVEALS].sort(() => Math.random() - 0.5);
    if (bag.at(-1) === lastReveal) bag.reverse();
  }
  lastReveal = bag.pop();
  return lastReveal;
}

/**
 * Marking. A swipe scratches softly and adds a small wooden knock per field that climbs
 * the music's scale. Fields marked at the same moment follow each other, 45 ms apart.
 */
let markedAt = 0;
let nextScratch = 0;
let swipe = 0;
function scratch(name) {
  const now = performance.now();
  swipe = now - markedAt < 260 ? swipe + 1 : 0;
  markedAt = now;
  const at = Math.max(now, nextScratch);
  if (at - now > 270) return; // more fields at once than the ear can follow
  nextScratch = at + 45;
  const delay = (at - now) / 1000;
  play(name, { delay, gain: 0.75 * Math.max(0.35, 0.8 ** swipe), semitones: vary(1.5) });
  if (swipe && !quick()) play('tap', { delay, gain: 0.45, semitones: CLIMB[Math.min(swipe, CLIMB.length - 1)] });
}

/** Good news on the win screen waits for the winning tune to finish. Several at once share one moment. */
let wonAt = -Infinity;
const RANKING = ['record', 'unlock', 'rank'];
let waiting = null;
function leave() {
  wonAt = -Infinity;
  waiting = null;
}
function reward(sound, name) {
  if (quick()) return;
  const wait = Math.max(0, wonAt + 6100 - performance.now());
  if (wait && waiting && RANKING.indexOf(waiting) > RANKING.indexOf(name)) return;
  clearTimeout(afterWin);
  waiting = name;
  afterWin = setTimeout(() => {
    waiting = null;
    playLong(sound, { gain: 0.85 });
    feel(name);
  }, wait);
}

let wasQuick = quick();
const effects = {
  tap: () => play('tap', { gain: 0.6, semitones: vary(1) }),
  mark: () => scratch(`mark${1 + Math.floor(Math.random() * 3)}`),
  unmark: () => scratch('unmark'),
  treasure({ kind, rare }) {
    play('dig', { semitones: vary(1.2) });
    if (quick()) return;
    const special = rare ?? (!kind && Math.random() < 0.07);
    const reveal = special ? 'rare' : chooseReveal(kind);
    const loose = ['coins', 'pearl', 'relic'].includes(reveal);
    play(reveal, { delay: 0.16, gain: 0.85, semitones: loose ? vary(1.5) : Math.random() < 0.3 && !special ? 5 : 0 });
    duck(0.6, special ? 2 : 0.9);
  },
  region({ done = 1, total = 8 }) {
    music?.setProgress(done / total);
    const step = Math.round(((done - 1) / Math.max(1, total - 1)) * (Math.min(total, CLIMB.length) - 1));
    if (!quick()) play('note', { delay: 0.3, gain: 0.8, semitones: CLIMB[step] });
  },
  mistake() {
    play('mistake', { gain: quick() ? 0.75 : 1.3, semitones: vary(1) });
    if (!quick()) duck(0.35, 0.8);
  },
  blocked: () => play('tap', { gain: 0.8, semitones: -9 }),
  undo: () => play('undo', { gain: 0.8, semitones: vary(1) }),
  hint: () => play('hint', { gain: 0.8 }),
  clear: () => play('sweep', { gain: 0.8, semitones: vary(1) }),
  start({ special }) {
    leave();
    endLongPieces();
    music?.setProgress(0);
    muffle(false);
    if (quick()) return;
    play('start', { gain: 0.6 });
    if (['golden', 'giant', 'cursed'].includes(special)) {
      play(special, { delay: 0.7, gain: 0.8 });
      duck(0.5, 2.5);
    }
  },
  win() {
    if (quick()) {
      play('note', { delay: 0.05 });
      play('note', { delay: 0.17, semitones: 7 });
      return;
    }
    wonAt = performance.now();
    playLong('win', { delay: 0.55, gain: 0.85 });
    duck(0, 6.2);
  },
  loss() {
    if (quick()) return;
    playLong('loss', { delay: 0.35, gain: 0.85 });
    duck(0.1, 4.5);
  },
  pause() {
    play('pause', { gain: 0.6 });
    muffle(true);
  },
  resume: () => muffle(false),
  home() {
    leave();
    stopVibration();
    endLongPieces();
    muffle(false);
  },
  rank: () => reward('golden', 'rank'),
  record: () => reward('gem', 'record'),
  unlock: () => reward('rare', 'unlock'),
  async secret() {
    if (!ctx || !prefs.sound) return;
    if (!buffers.has('secret')) await loadEffect('secret').catch(() => {});
    playLong('secret', { gain: 0.85 });
    duck(0, 9);
  },
  performance() {
    if (quick() === wasQuick) return;
    wasQuick = quick();
    applyPrefs();
    if (ctx) muffle(false);
  },
};

/* A button's own event (undo, hint, ...) replaces the plain knock of its tap. */
let tapTimer = 0;
let rareFind = false;
export function handle(name, detail = {}) {
  if (name === 'tap') {
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => {
      effects.tap();
      feel('tap');
    });
    return;
  }
  if (name !== 'home' && name !== 'performance' && name !== 'region') clearTimeout(tapTimer);
  effects[name]?.(detail);
  // "region" follows each treasure at once and knows how full the map is
  if (name === 'treasure') rareFind = Boolean(detail.rare);
  if (!RANKING.includes(name)) feel(name, name === 'region' ? { ...detail, rare: rareFind } : detail);
}
onEvent(handle);
// Performance mode is an attribute on <html>; follow it the moment it changes.
new MutationObserver(() => handle('performance')).observe(page, { attributes: true, attributeFilter: ['class', 'data-performance'] });
setTicks(prefs.vibration);

// Get the effects ready before the first touch, so even that one can be heard.
if (prefs.sound) (window.requestIdleCallback ?? setTimeout)(() => EFFECTS.forEach((n) => fetchFile(`sfx/${n}.mp3`).catch(() => {})));

/* ---------- settings ---------- */

const ROWS = [
  ['music', 'Music', 'Shanties, waves and gulls. Off in performance mode.', 'musicVolume'],
  ['sound', 'Sounds', isAppleTouch ? 'Quill, spade and treasure. The silent switch mutes them.' : 'Quill, spade and treasure.', 'soundVolume'],
  ['vibration', 'Vibration', support === 'limited' ? 'A tick for each tap, with low thumps and small bumps for the big moments.' : 'Light for marks, building up as you fill the map.'],
];

function fillSettings(slot) {
  const style = document.createElement('style');
  style.textContent = '.volume{display:block;width:100%;height:32px;margin:0 0 6px;accent-color:var(--ink,#2b2118)}.volume:disabled{opacity:.4}';
  slot.append(style);
  for (const [key, title, note, volumeKey] of ROWS) {
    if (key === 'vibration' && support === 'none') continue;
    const row = document.createElement('label');
    row.className = 'switch';
    row.innerHTML = '<span><b></b><small></small></span><input type="checkbox">';
    row.querySelector('b').textContent = title;
    row.querySelector('small').textContent = note;
    const box = row.querySelector('input');
    box.checked = prefs[key];
    slot.append(row);
    let slider = null;
    if (volumeKey) {
      slider = document.createElement('input');
      Object.assign(slider, { type: 'range', min: 0, max: 100, value: prefs[volumeKey] * 100, className: 'volume', disabled: !prefs[key] });
      slider.setAttribute('aria-label', `${title} volume`);
      slider.addEventListener('input', () => {
        if (Math.round(slider.value / 10) !== Math.round(prefs[volumeKey] * 10)) feel('mark');
        prefs[volumeKey] = slider.value / 100;
        applyPrefs();
      });
      slider.addEventListener('change', () => {
        savePrefs();
        if (key === 'sound') play('coins');
      });
      slot.append(slider);
    }
    box.addEventListener('change', () => {
      prefs[key] = box.checked;
      if (box.checked && volumeKey && prefs.muted) setMuted(false);
      if (slider) slider.disabled = !box.checked;
      savePrefs();
      wake();
      applyPrefs();
      if (key === 'sound' && box.checked) play('coins');
      if (key === 'vibration') {
        setTicks(box.checked);
        if (box.checked) feel('region', { done: 1, total: 1 });
        else stopVibration();
      }
    });
  }
}
document.querySelectorAll('[data-slot="settings"]').forEach(fillSettings);

/* Any <button data-audio-mute> silences music and sounds at once and brings them back. */
function setMuted(muted) {
  prefs.muted = muted;
  savePrefs();
  wake();
  applyPrefs();
  showMuted();
}
function showMuted() {
  for (const button of document.querySelectorAll('[data-audio-mute]')) {
    button.setAttribute('aria-pressed', prefs.muted);
    button.setAttribute('aria-label', prefs.muted ? 'Turn sound on' : 'Mute music and sounds');
  }
}
document.addEventListener('click', (e) => e.target.closest?.('[data-audio-mute]') && setMuted(!prefs.muted));
showMuted();

/** For tests and the listening page. */
export const inspect = () => ({ state: ctx?.state ?? 'none', effects: buffers.size, voices: music?.playing ?? 0, prefs: { ...prefs }, ctx, master });

// Challenge links: the link holds everything needed to rebuild the level, plus an
// optional time to beat. There is no server, so anyone can edit the time in a link.
//
// Example: https://fynnher.github.io/hoardoku/#level=1-8-hard-K7QX2MP&t=83500
//   level  level code from generator.js, t  time to beat in milliseconds
//   blind=1  ultra hard mode: played without crosses
//   try, miss, hint  the sender's tries, wrong digs and hints, left out when 1, 0 and 0
// It sits after the # so it works on any static host and page path, also offline.

import { GENERATOR_VERSION, formatLevelCode, parseLevelCode } from './generator.js';

const MAX_MS = 24 * 60 * 60 * 1000;

// run: { ms, tries, mistakes, hints }, or nothing for a link without a time to beat.
export function challengeUrl(pageUrl, spec, run) {
  const url = new URL(pageUrl);
  url.search = '';
  let hash = `level=${formatLevelCode(spec)}`;
  if (spec.blind) hash += '&blind=1';
  if (run) {
    hash += `&t=${Math.round(run.ms)}`;
    if (run.tries > 1) hash += `&try=${run.tries}`;
    if (run.mistakes) hash += `&miss=${run.mistakes}`;
    if (run.hints) hash += `&hint=${run.hints}`;
  }
  url.hash = hash;
  return url.href;
}

// Returns null when there is no challenge, { error } for a bad link, or { spec, run }.
// run is null when the link has no usable time.
// error 'version': made by another version of the game. error 'damaged': anything else.
export function readChallenge(pageUrl) {
  const p = new URLSearchParams(new URL(pageUrl).hash.slice(1));
  const code = p.get('level');
  if (code === null) return null;
  const parsed = parseLevelCode(code);
  if (!parsed) {
    const version = /^(\d+)-/.exec(code);
    return { error: version && Number(version[1]) !== GENERATOR_VERSION ? 'version' : 'damaged' };
  }
  const spec = p.get('blind') === '1' ? { ...parsed, blind: true } : parsed;
  const t = p.get('t') || '';
  const ms = /^\d{1,8}$/.test(t) ? Number(t) : 0;
  if (ms <= 0 || ms > MAX_MS) return { spec, run: null };
  const small = (name) => (/^\d{1,2}$/.test(p.get(name) || '') ? Number(p.get(name)) : 0);
  return { spec, run: { ms, tries: small('try') || 1, mistakes: small('miss'), hints: small('hint') } };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function ordinal(n) {
  const teen = n % 100 > 10 && n % 100 < 14;
  return n + ((!teen && ['th', 'st', 'nd', 'rd'][n % 10]) || 'th');
}

// "1:24, 2nd try, 1 wrong dig, 1 hint"
export function describeRun({ ms, tries, mistakes, hints }) {
  const parts = [formatTime(ms)];
  if (tries > 1) parts.push(`${ordinal(tries)} try`);
  if (mistakes) parts.push(plural(mistakes, 'wrong dig'));
  if (hints) parts.push(plural(hints, 'hint'));
  return parts.join(', ');
}

// The message that goes with a shared link. Says nothing about where treasures lie.
const COINS = 3;
export function resultText(title, { ms, tries, mistakes, hints }, streak = 0) {
  const lost = Math.min(mistakes, COINS);
  const marks = ['🪙'.repeat(COINS - lost) + '❌'.repeat(lost)];
  if (hints) marks.push('💡'.repeat(Math.min(hints, 5)));
  if (streak >= 2) marks.push(`🔥 ${streak} days`);
  return `${title}\n${formatTime(ms)}${tries > 1 ? `, ${ordinal(tries)} try` : ''}  ${marks.join('  ')}\nCan you beat me?`;
}

// A retry already knows part of the answer, so it cannot beat a first try.
export function compareRuns(mine, theirs) {
  const gap = Math.floor(theirs.ms / 1000) - Math.floor(mine.ms / 1000);
  const friend = formatTime(theirs.ms);
  if (mine.tries > 1 && theirs.tries === 1) {
    return `This was your ${ordinal(mine.tries)} try, so your friend’s ${friend} on the first try still stands.`;
  }
  const how = mine.tries > 1 ? `, on your ${ordinal(mine.tries)} try` : '';
  if (gap > 0) return `You beat your friend’s ${friend} by ${formatTime(gap * 1000)}${how}.`;
  if (gap === 0) return `A tie with your friend at ${friend}${how}.`;
  return `Your friend’s ${friend} still stands, by ${formatTime(-gap * 1000)}.`;
}

// For a "paste a challenge" field: accepts the link alone or a whole chat message.
// Needed on iPhone, where a tapped link opens Safari and not the installed game.
export function readPastedChallenge(text) {
  for (const [link] of text.matchAll(/https?:\/\/\S+#\S+/g)) {
    const found = readChallenge(link);
    if (found) return found;
  }
  return null;
}

export function formatTime(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const mm = Math.floor(s / 60) % 60;
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

// Call straight from a tap; phones refuse the share sheet otherwise.
// Returns 'shared', 'cancelled', 'copied' or 'manual' (show the link for copying by hand).
/** file is an optional picture, sent along where the phone allows it. */
export async function shareLink({ title, text, url, file = null }, nav = navigator) {
  if (nav.share) {
    const files = file && nav.canShare?.({ files: [file] }) ? { files: [file] } : {};
    try {
      await nav.share({ title, text, url, ...files });
      return 'shared';
    } catch (e) {
      if (e.name === 'AbortError') return 'cancelled';
    }
  }
  return copyLink(url, nav);
}

export async function copyLink(url, nav = navigator) {
  try {
    await nav.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'manual';
  }
}

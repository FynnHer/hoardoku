// Challenge links: the link holds everything needed to rebuild the level, plus an
// optional time to beat. There is no server, so anyone can edit the time in a link.
//
// Example: https://fynnher.github.io/hoardoku/#level=1-8-hard-K7QX2MP&t=83500
//   level  level code from generator.js, t  time to beat in milliseconds
// It sits after the # so it works on any static host and page path, also offline.

import { GENERATOR_VERSION, formatLevelCode, parseLevelCode } from './generator.js';

const MAX_MS = 24 * 60 * 60 * 1000;

export function challengeUrl(pageUrl, spec, ms) {
  const url = new URL(pageUrl);
  url.search = '';
  url.hash = `level=${formatLevelCode(spec)}${ms ? `&t=${Math.round(ms)}` : ''}`;
  return url.href;
}

// Returns null when there is no challenge, { error } for a bad link, or { spec, ms }.
// error 'version': made by another version of the game. error 'damaged': anything else.
export function readChallenge(pageUrl) {
  const p = new URLSearchParams(new URL(pageUrl).hash.slice(1));
  const code = p.get('level');
  if (code === null) return null;
  const spec = parseLevelCode(code);
  if (!spec) {
    const version = /^(\d+)-/.exec(code);
    return { error: version && Number(version[1]) !== GENERATOR_VERSION ? 'version' : 'damaged' };
  }
  const t = p.get('t') || '';
  const ms = /^\d{1,8}$/.test(t) ? Number(t) : 0;
  return { spec, ms: ms > 0 && ms <= MAX_MS ? ms : null };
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
export async function shareLink({ title, text, url }, nav = navigator) {
  if (nav.share) {
    try {
      await nav.share({ title, text, url });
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

// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, previousKey, dailySpec, dailyDateOf, createDailyLog } from '../js/daily.js';
import { challengeUrl, readChallenge, readPastedChallenge, formatTime, describeRun, compareRuns, resultText, shareLink } from '../js/challenge.js';

const store = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m };
};

const run = (ms, tries = 1, mistakes = 0, hints = 0) => ({ ms, tries, mistakes, hints });

test('dates', () => {
  assert.equal(dateKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(previousKey('2028-03-01'), '2028-02-29');
  assert.equal(previousKey('2026-01-01'), '2025-12-31');
  assert.equal(dailySpec('2026-12-27').size, 12); // a Sunday
  assert.throws(() => dailySpec('2026-02-31'));
});

test('only the real daily spec counts as a daily level', () => {
  const spec = dailySpec('2026-12-27');
  assert.equal(dailyDateOf(spec), '2026-12-27');
  assert.equal(dailyDateOf({ ...spec, size: 6 }), null);
  assert.equal(dailyDateOf({ ...spec, seed: 'abc' }), null);
});

test('first time counts, streak runs over days and ignores late finishes', () => {
  const log = createDailyLog(store());
  for (const d of ['2026-12-24', '2026-12-25', '2026-12-26']) log.record(d, run(60000), d);
  assert.equal(log.streak('2026-12-27'), 3); // today still open
  assert.equal(log.streak('2026-12-28'), 0); // a day was missed
  log.record('2026-12-27', run(50000), '2026-12-28'); // begun a day late
  assert.equal(log.streak('2026-12-28'), 0);
  assert.equal(log.bestStreak(), 3);
  const again = log.record('2026-12-26', run(1000), '2026-12-26');
  assert.equal(again.first, false);
  assert.equal(log.get('2026-12-26').ms, 60000);
});

test('damaged or blocked storage does not break play', () => {
  const s = store();
  s.m.set('hoardoku:daily:v1', '{oops');
  assert.equal(createDailyLog(s).streak('2026-12-27'), 0);
  const blocked = createDailyLog({ getItem() { throw 1; }, setItem() { throw 1; } });
  assert.equal(blocked.record('2026-12-27', run(5000), '2026-12-27').saved, false);
  assert.equal(blocked.streak('2026-12-27'), 1);
});

test('links round-trip under a project path, and bad links are refused', () => {
  const spec = { size: 8, difficulty: 'hard', seed: 'K3X9' };
  const url = challengeUrl('https://fynnher.github.io/hoardoku/?a=1#old', spec, run(83500));
  assert.equal(url, 'https://fynnher.github.io/hoardoku/#level=1-8-hard-K3X9&t=83500');
  assert.deepEqual(readChallenge(url), { spec, run: run(83500) });
  assert.equal(readChallenge('https://fynnher.github.io/hoardoku/'), null);
  assert.equal(readChallenge(url.replace('=1-', '=2-')).error, 'version');
  assert.equal(readChallenge(url.replace('-8-', '-99-')).error, 'damaged');
  assert.equal(readChallenge(url.replace('K3X9', '%3Cb%3E')).error, 'damaged');
  assert.equal(readChallenge(url.replace('83500', '-5')).run, null);
});

test('ultra hard mode travels in the link, with and without a time', () => {
  const spec = { size: 8, difficulty: 'hard', seed: 'K3X9', blind: true };
  const url = challengeUrl('https://fynnher.github.io/hoardoku/', spec, run(83500));
  assert.match(url, /#level=1-8-hard-K3X9&blind=1&t=83500$/);
  assert.deepEqual(readChallenge(url), { spec, run: run(83500) });
  assert.deepEqual(readChallenge(challengeUrl(url, spec)), { spec, run: null });
});

test('retries travel in the link and never beat a first try', () => {
  const spec = { size: 8, difficulty: 'hard', seed: 'K3X9' };
  const url = challengeUrl('https://fynnher.github.io/hoardoku/', spec, run(83500, 2, 1, 3));
  assert.match(url, /&t=83500&try=2&miss=1&hint=3$/);
  assert.deepEqual(readChallenge(url).run, run(83500, 2, 1, 3));
  assert.equal(describeRun(run(83500, 2, 1, 3)), '1:23, 2nd try, 1 wrong dig, 3 hints');
  assert.match(compareRuns(run(10000, 2), run(83500)), /still stands/);
  assert.match(compareRuns(run(10000, 2), run(83500, 2)), /You beat .* on your 2nd try/);
  assert.match(compareRuns(run(10000), run(83500, 2)), /^You beat/);
});

test('the shared text shows coins, hints and a streak from two days', () => {
  assert.equal(resultText('Hoardoku', run(83500, 1, 1, 2), 3), 'Hoardoku\n1:23  🪙🪙❌  💡💡  🔥 3 days\nCan you beat me?');
  assert.equal(resultText('Hoardoku', run(83500, 2), 1), 'Hoardoku\n1:23, 2nd try  🪙🪙🪙\nCan you beat me?');
});

test('a daily found on a retry keeps its number of tries', () => {
  const log = createDailyLog(store());
  log.record('2026-12-27', run(5000, 2, 1), '2026-12-27');
  assert.equal(log.get('2026-12-27').tries, 2);
  assert.equal(log.streak('2026-12-27'), 1);
  assert.equal(log.week('2026-12-27').length, 7);
  assert.equal(log.week('2026-12-27')[6].result.tries, 2);
});

test('a pasted chat message works', () => {
  const link = 'https://fynnher.github.io/hoardoku/#level=1-8-hard-K3X9&t=83500';
  assert.equal(readPastedChallenge(`Beat 1:23!\n${link}\nGood luck`).run.ms, 83500);
  assert.equal(readPastedChallenge('hello'), null);
});

test('sharing falls back to copying, but not after a cancel', async () => {
  const d = { title: 'a', text: 'b', url: 'c' };
  const clipboard = { writeText: async () => {} };
  const fail = (name) => async () => { throw Object.assign(new Error(), { name }); };
  assert.equal(await shareLink(d, { share: async () => {} }), 'shared');
  assert.equal(await shareLink(d, { share: fail('AbortError'), clipboard }), 'cancelled');
  assert.equal(await shareLink(d, { share: fail('NotAllowedError'), clipboard }), 'copied');
  assert.equal(await shareLink(d, {}), 'manual');
  assert.equal(formatTime(83500), '1:23');
  assert.equal(formatTime(3725000), '1:02:05');
});

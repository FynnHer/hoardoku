/**
 * Wins, loses and replays maps, and checks what the log makes of it.
 *   node tests/log.mjs [folder for screenshots]
 */
import assert from 'node:assert/strict';
import { openGameInBrowser } from './browser.mjs';

const { page, errors, shot, ready, close, url } = await openGameInBrowser();
const dig = async (a) => {
  await page.waitForTimeout(360); // longer than a double tap
  await page.locator('.cell').nth(a).tap();
  await page.locator('.cell').nth(a).tap();
};
const read = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(`hoardoku.${k}`)), key);

/** Plays a 6 x 6 map with some wrong digs. Three are too many. */
async function play(seed, wrongDigs) {
  await page.evaluate(async (l) => (await import('./js/hooks.js')).startLevel(l), { size: 6, difficulty: 'easy', seed });
  await ready();
  const { solution } = (await read('saves'))[0].level;
  const lives = await page.locator('#lives > *').count();
  const wrong = [...Array(36).keys()].filter((a) => solution[Math.floor(a / 6)] !== a % 6).slice(0, Math.min(wrongDigs, lives));
  for (const a of wrong) await dig(a);
  const lost = wrong.length === lives;
  if (!lost) for (const [r, c] of solution.entries()) await dig(r * 6 + c);
  await page.waitForSelector(lost ? '#lose[open]' : '#win[open]');
  await page.evaluate(() => document.querySelector('dialog[open]').close());
  await page.evaluate(() => document.querySelector('#leave').click());
  await page.waitForSelector('#home', { state: 'visible' });
  return wrong.length;
}
const openLog = async () => {
  await page.locator('#tab-log').click();
  return {
    tiles: await page.locator('#log-stats b').allTextContents(),
    cell: await page.locator('#log-table td').first().textContent(),
    info: await page.locator('#log-info').textContent(),
  };
};
const view = (name) => page.locator(`[data-times="${name}"]`).click();

// A new player has nothing to see yet.
await page.goto(url);
await page.evaluate(() => localStorage.setItem('hoardoku.seenRules', 'true'));
await page.reload();
let log = await openLog();
assert.deepEqual(log.tiles.slice(4), ['·', '·', '·', '·']);
assert(!(await page.locator('#log-views').isVisible()), 'nothing to switch between yet');

// A win with one wrong dig, a loss, and a replay that sets no time.
await play('LOGA', 1);
const { ms } = (await read('stats')).kinds['6-easy'];
const coins = await play('LOGB', 99);
await play('LOGA', 0);
const { since, kinds } = await read('stats');
assert.equal(since, null, 'a new player needs no starting date');
assert.deepEqual(kinds, { '6-easy': { won: 2, lost: 1, timed: 1, ms, mistakes: 1 + coins, hints: 0 } });
assert.deepEqual((await read('runs')).map(([, ...run]) => run), [['6-easy', ms, 1], ['6-easy', 0, coins]], 'a replay is no progress');
log = await openLog();
const perMap = ((1 + coins) / 3).toFixed(1);
assert.deepEqual(log.tiles.slice(5), [String(1 + coins), perMap, '66%']);
await view('average');
assert.equal((await openLog()).cell, log.tiles[4], 'one kind of map: its average is the average of all');
await view('digs');
assert.equal((await openLog()).cell, perMap);
await shot('11-log');
await view('progress');
assert.match(await page.locator('#progress-text').textContent(), /Win 5 more maps/);
assert(!(await page.locator('#progress-chart').isVisible()));

// Getting faster at each kind of map shows, even while moving on to slower kinds.
await page.evaluate(() => {
  const runs = [];
  for (const [kind, ms] of [['6-easy', 60000], ['12-hard', 900000]]) for (let i = 0; i < 6; i++) runs.push([1.798e12 + runs.length * 1e7, kind, i < 3 ? ms : ms / 2, i < 3 ? 2 : 1]);
  localStorage.setItem('hoardoku.runs', JSON.stringify(runs));
});
await view('progress');
const progress = () => page.locator('#progress-text').innerText();
assert.match(await progress(), /50% faster\s+Wrong digs per map: 2.0 before, 1.0 now/);
await page.locator('#progress-kind').selectOption('12-hard');
assert.match(await progress(), /50% faster/);
await page.locator('#progress-plot').click({ position: { x: 3, y: 40 } });
assert.match(await page.locator('#progress-caption').textContent(), /^12×12 hard: 15:00, 2 wrong/);
await shot('11-log-progress');

// Five quick taps on the average time show the time spent on all maps, replays and lost ones too.
const time = page.locator('#log-stats li').nth(4);
for (let i = 0; i < 4; i++) await time.tap();
assert(!(await page.locator('#playtime').isVisible()), 'four taps are not enough');
await time.tap();
await page.waitForSelector('#playtime[open]');
const played = await read('playtime');
assert.equal(played.since, null);
const penalties = await page.evaluate(() => JSON.parse(localStorage.getItem('hoardoku.stats')).kinds['6-easy'].mistakes);
assert(penalties > 0 && played.ms > 3000 && played.ms < 60_000, `real time only, no penalties: ${played.ms}`);
assert.equal(await page.locator('#playtime-total').textContent(), `0 min ${Math.floor(played.ms / 1000)} s`);
await shot('11-playtime');
await page.locator('#playtime .primary').tap();

// The numbers travel with a copy of the progress, and broken ones are refused.
const copies = await page.evaluate(async () => {
  const { makeBackup, readBackup } = await import('./js/backup.js');
  const mine = localStorage.getItem('hoardoku.stats');
  const withStats = (stats) => readBackup(JSON.stringify({ what: 'Hoardoku progress', version: 1, data: { 'hoardoku.stats': JSON.stringify(stats) } }));
  return {
    same: readBackup(makeBackup(localStorage))['hoardoku.stats'] === mine,
    broken: [withStats({ since: '<b>', kinds: {} }), withStats({ since: null, kinds: { '6-easy': { won: '<b>' } } })],
    playtime: readBackup(makeBackup(localStorage))['hoardoku.playtime'] === localStorage.getItem('hoardoku.playtime'),
    runs: readBackup(makeBackup(localStorage))['hoardoku.runs'] === localStorage.getItem('hoardoku.runs'),
  };
});
assert.deepEqual(copies, { same: true, broken: [null, null], playtime: true, runs: true });

// Someone who played before there were averages is told from when they count.
await page.evaluate(() => {
  localStorage.removeItem('hoardoku.stats');
  localStorage.setItem('hoardoku.bests', '{"8-hard":90000}');
});
await page.reload();
log = await openLog();
assert.match(log.info, /from your next map/);
assert.deepEqual(log.tiles.slice(4), ['·', '·', '·', '·'], 'no made-up numbers');
await play('LOGC', 0);
log = await openLog();
assert.match(log.info, /since \d+ \w+ \d{4}/);
assert.equal((await read('bests'))['8-hard'], 90000);
await shot('11-log-since');

assert.deepEqual(errors, []);
await close();
console.log('The log counts right.');

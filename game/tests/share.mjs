/**
 * Two players in two separate browsers, on two sides of the world: do they get
 * the same daily map, and does a shared link bring the same map and time?
 *   PLAYWRIGHT=/path/to/playwright CHROME=/path/to/second/browser node tests/share.mjs [folder for screenshots]
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { generateLevel, parseLevelCode } from '../js/generator.js';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const shots = process.argv[2];
const root = path.resolve(import.meta.dirname, '..');
const TYPES = { '.webp': 'image/webp', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

// Served under /hoardoku/ because the real page lives under a project path too.
const server = http.createServer(async (req, res) => {
  const name = new URL(req.url, 'http://x').pathname.replace(/^\/hoardoku\//, '/').replace(/\/$/, '/index.html');
  try {
    const body = await readFile(path.join(root, path.normalize(name)));
    res.writeHead(200, { 'content-type': TYPES[path.extname(name)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, done));
const home = `http://localhost:${server.address().port}/hoardoku/`;
const errors = [];

async function player(name, options, timezoneId, now) {
  const browser = await chromium.launch(options);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, timezoneId });
  await context.addInitScript(() => {
    navigator.share = async (data) => { window.shared = data; };
  });
  const page = await context.newPage();
  await page.clock.install({ time: new Date(now) });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !m.location().url.endsWith('favicon.ico') && errors.push(`${name}: ${m.text()} ${m.location().url}`));
  await page.goto(home);
  const button = (text) => page.getByRole('button', { name: text, exact: true });
  return {
    page,
    browser,
    button,
    shot: async (file) => shots && page.screenshot({ path: `${shots}/${file}.png`, fullPage: true }),
    async daily() {
      await page.locator('#tab-daily').tap();
      await button('Play today’s map').tap();
    },
    // Reads the map from the screen, not from the generator.
    async map() {
      // The first map opens with the rules on top, and stays covered until they are closed.
      await page.waitForFunction(() => document.querySelector('#rules').open || document.querySelector('#cover').hidden, null, { timeout: 60000 });
      if (await page.locator('#rules[open]').count()) await page.locator('#rules .primary').tap();
      await page.waitForSelector('#cover', { state: 'hidden' });
      return page.locator('.cell').evaluateAll((cells) => cells.map((c) => c.getAttribute('aria-label') + getComputedStyle(c).backgroundColor));
    },
    async solve({ size, solution }) {
      for (const [r, c] of solution.entries()) {
        const cell = page.locator('.cell').nth(r * size + c);
        await cell.tap();
        await cell.tap();
        await page.clock.runFor(400); // longer than a double tap
      }
      await page.clock.runFor(2000);
      await page.waitForSelector('#win[open]');
      await page.clock.runFor(1000);
      await page.waitForTimeout(500);
      return page.locator('#win').innerText();
    },
    async share() {
      await page.locator('#win').getByRole('button', { name: 'Challenge a friend' }).tap();
      return page.evaluate(() => window.shared);
    },
  };
}

// The same calendar date, 27 December, but 17 hours apart.
const anne = await player('Anne', {}, 'Asia/Tokyo', '2026-12-27T00:30:00+09:00');
const ben = await player('Ben', process.env.CHROME ? { executablePath: process.env.CHROME } : {}, 'America/Los_Angeles', '2026-12-27T23:30:00-08:00');
console.log(`Anne: Chromium ${anne.browser.version()}, Ben: Chrome ${ben.browser.version()}`);
await anne.shot('s1-home');

await anne.page.locator('#tab-daily').tap();
assert(await anne.button('Warm up').isVisible(), 'a new player is offered a warm-up on a hard day');
await anne.daily();
await ben.daily();
const annesDaily = await anne.map();
assert.equal(annesDaily.length, 144);
assert(new Set(annesDaily).size > 12, 'the screen tells regions apart');
assert.deepEqual(await ben.map(), annesDaily);
console.log('ok  same date, same map');

const daily = generateLevel({ size: 12, difficulty: 'hard', seed: 'DAILY20261227' });
// Leaving shows the daily as begun, not as new.
await anne.page.clock.runFor(5000);
assert(await anne.page.evaluate(() => document.querySelector('#level-title').getClientRects()[0].height < 30), 'the title stays on one line');
await anne.page.locator('#leave').tap();
await anne.page.locator('#tab-daily').tap();
assert.match(await anne.page.locator('[data-slot="home"]').textContent(), /3 coins left\.Continue, 0:0\d so far/);
await anne.page.getByRole('button', { name: /^Continue, / }).last().tap();
assert.deepEqual(await anne.map(), annesDaily);
await anne.page.clock.runFor(78000);
const annesWin = await anne.solve(daily);
assert.match(annesWin, /Daily streak: 1 day\./);
await anne.shot('s2-daily-won');
const dailyLink = (await anne.share()).url;
assert.match(dailyLink, /\/hoardoku\/#level=1-12-hard-DAILY20261227&t=\d+$/);
await anne.page.reload();
assert.match(await anne.page.locator('[data-slot="home"]').textContent(), /Your time: 1:[2-5]\d/);
await anne.shot('s3-home-done');
console.log('ok  daily time and streak are kept after a reload');

// Ben, halfway through the daily, opens Anne's link for it: same map, now with a time to beat.
await ben.page.goto(dailyLink);
await ben.page.reload();
await ben.shot('s4-challenged');
await ben.page.getByRole('button', { name: /^Continue, .* so far$/ }).last().tap(); // he had begun it himself
assert.deepEqual(await ben.map(), annesDaily);
assert.match(await ben.page.locator('#level-title').innerText(), /beat 1:[2-5]\d/);
// Ben digs in three wrong places, loses, and is faster on the second try. That must not count as a win.
for (const a of [0, 1, 2, 3].filter((c) => c !== daily.solution[0]).slice(0, 3)) {
  await ben.page.locator('.cell').nth(a).tap();
  await ben.page.locator('.cell').nth(a).tap();
  await ben.page.clock.runFor(400);
}
await ben.page.clock.runFor(2000);
await ben.page.locator('#lose-retry').tap();
await ben.map();
const bensRetry = await ben.solve(daily);
assert.match(bensRetry, /2nd try, so your friend’s 1:[2-5]\d on the first try still stands/);
assert.match(bensRetry, /not a first-try time/);
assert.match((await ben.share()).url, /&try=2/);
await ben.shot('s5-challenge-lost');
console.log('ok  a daily link gives the same map and the time to beat, and a retry after a loss does not win');

// A free map, shared after winning it, then pasted instead of opened.
await anne.page.evaluate(async () => (await import('./js/hooks.js')).startLevel({ size: 8, difficulty: 'hard', seed: 'K7QX2MP' }));
const annesFree = await anne.map();
await anne.page.clock.runFor(60000);
await anne.solve(generateLevel({ size: 8, difficulty: 'hard', seed: 'K7QX2MP' }));
const { text, url } = await anne.share();
console.log(`    message: ${text} ${url}`);
await ben.page.locator('#win-home').tap();
await ben.page.locator('#tab-daily').tap();
await ben.button('Got a challenge link?').tap();
await ben.page.getByLabel('Challenge link from a friend').fill(`${text} ${url}`);
await ben.button('Open challenge').tap();
await ben.button('Accept').tap();
assert.deepEqual(await ben.map(), annesFree);
const code = new URL(url).hash.match(/level=([^&]+)/)[1];
assert.match(await ben.solve(generateLevel(parseLevelCode(code))), /You beat your friend’s/);
await ben.page.locator('#win-home').tap();
assert.equal(new URL(ben.page.url()).hash, '');
console.log('ok  a pasted link gives the same map, and the result compares times');

// Next day.
await anne.page.clock.setSystemTime(new Date('2026-12-28T09:00:00+09:00'));
await anne.page.reload();
await anne.daily();
await anne.map();
assert.match(await anne.solve(generateLevel({ size: 7, difficulty: 'easy', seed: 'DAILY20261228' })), /Daily streak: 2 days/);
console.log('ok  the next date brings a new map and a longer streak');

// Ben has the Daily tab open at midnight.
await ben.page.locator('#tab-daily').tap();
assert.match(await ben.page.locator('[data-slot="home"]').textContent(), /27 December/);
await ben.page.clock.setSystemTime(new Date('2026-12-28T00:00:05-08:00'));
await ben.page.clock.runFor(16000);
assert.match(await ben.page.locator('[data-slot="home"]').textContent(), /28 December: 7 × 7, easy.*Play today’s map/);
console.log('ok  the open Daily tab changes at midnight');

// A damaged link is explained, not followed.
await ben.page.goto(`${home}#level=1-99-hard-ABC`);
await ben.page.reload();
assert.match(await ben.page.locator('[data-slot="home"]').textContent(), /damaged/);
assert(await ben.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'scrolls sideways');
assert.deepEqual(errors, []);
console.log('ok  a damaged link is explained, and no page errors');

await anne.browser.close();
await ben.browser.close();
server.close();

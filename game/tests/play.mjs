/**
 * Plays real games by touch in a phone-sized Chromium.
 *   node tests/play.mjs [folder for screenshots]
 * Needs playwright; set PLAYWRIGHT to its path if it is not installed here.
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { generateLevel } from '../js/generator.js';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const shots = process.argv[2];
const root = path.resolve(import.meta.dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

const server = http.createServer(async (req, res) => {
  const name = new URL(req.url, 'http://x').pathname.replace(/\/$/, '/index.html');
  try {
    const body = await readFile(path.join(root, path.normalize(name)));
    res.writeHead(200, { 'content-type': TYPES[path.extname(name)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, done));

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !m.text().includes('favicon') && errors.push(m.text()));

const shot = async (name) => {
  if (!shots) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}/${name}.png` });
};
const state = (a) => page.locator('.cell').nth(a).getAttribute('data-state');
const tap = (a) => page.locator('.cell').nth(a).tap();
const start = (level) =>
  page.evaluate(async (l) => (await import('./js/hooks.js')).startLevel(l), level);
const ready = () => page.waitForSelector('#cover', { state: 'hidden', timeout: 60000 });
const noOverflow = async (what) =>
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${what} scrolls sideways`);

await page.goto(`http://localhost:${server.address().port}/`);
await page.evaluate(() => document.fonts.ready);
await noOverflow('home');
await shot('1-home');

// First game shows the rules, then plays through by touch alone.
await page.locator('#sizes button', { hasText: '8×8' }).tap();
await page.locator('#start').tap();
await ready();
await page.waitForSelector('#rules[open]');
await shot('2-rules');
await page.locator('#rules .primary').tap();
await page.locator('#leave').tap();
assert(await page.locator('#continue').isVisible(), 'continue is offered');

const options = { size: 8, difficulty: 'medium', seed: 'PLAY1' };
const level = generateLevel(options);
const treasures = level.solution.map((c, r) => r * 8 + c);
await start(options);
await ready();
await shot('3-new');

const wrong = treasures.includes(0) ? 1 : 0;
await tap(wrong);
assert.equal(await state(wrong), '1', 'first tap marks');
await page.locator('#undo').tap();
assert.equal(await state(wrong), '0', 'undo removes the mark');
await tap(wrong);
await tap(wrong);
assert.equal(await state(wrong), '3', 'second tap on a wrong field is a wrong dig');
assert.equal(await page.locator('#lives .lost').count(), 1);

// Swipe across a row marks it.
const box = await page.locator('#board').boundingBox();
const at = (r, c) => [box.x + ((c + 0.5) * box.width) / 8, box.y + ((r + 0.5) * box.height) / 8];
await page.mouse.move(...at(7, 0));
await page.mouse.down();
await page.mouse.move(...at(7, 3), { steps: 2 });
await page.mouse.up();
for (let c = 0; c < 4; c++) assert.equal(await state(56 + c), '1', 'swipe marks');
await page.locator('#undo').tap();
for (let c = 0; c < 4; c++) assert.equal(await state(56 + c), '0', 'one undo takes back the swipe');

await page.locator('#hint').tap();
assert((await page.locator('#message').textContent()).length > 20, 'hint explains itself');
await shot('4-hint');
await page.locator('#hint').tap();

for (const a of treasures.slice(0, 4)) {
  if ((await state(a)) === '0') await tap(a);
  if ((await state(a)) === '1') await tap(a);
  assert.equal(await state(a), '2', 'second tap finds the treasure');
}
await shot('5-playing');

await page.reload();
await page.locator('#continue').tap();
await ready();
for (const a of treasures.slice(0, 4)) assert.equal(await state(a), '2', 'progress survives a reload');
await page.locator('#pause').tap();
const paused = await page.locator('#clock').textContent();
await page.waitForTimeout(1300);
assert.equal(await page.locator('#clock').textContent(), paused, 'clock stops while paused');
await page.locator('#resume').tap();
for (const a of treasures.slice(4)) {
  if ((await state(a)) === '0') await tap(a);
  await tap(a);
}
await page.waitForSelector('#win[open]');
await page.waitForTimeout(1500);
await shot('6-win');
const bests = await page.evaluate(() => JSON.parse(localStorage.getItem('hoardoku.bests')));
assert(bests['8-medium'] >= 20000, 'best time saved, with the hint penalty');

// Next map, then lose it on purpose.
await page.locator('#win-next').tap();
await ready();
const nextCode = await page.evaluate(() => JSON.parse(localStorage.getItem('hoardoku.saves'))[0].level);
assert.notEqual(nextCode.code, level.code);
const empty = nextCode.regions.map((_, a) => a).filter((a) => nextCode.solution[Math.floor(a / 8)] !== a % 8);
for (const a of empty.slice(0, 3)) {
  await tap(a);
  await tap(a);
}
await page.waitForSelector('#lose[open]');
await shot('7-lose');
await page.locator('#lose-retry').tap();
await ready();
assert.equal(await page.locator('#lives .lost').count(), 0, 'retry starts with all coins');
await page.locator('#leave').tap();

// Biggest maps still fit, and the browser agrees with Node about a level.
for (const [size, difficulty] of [[12, 'hard'], [14, 'expert']]) {
  const big = { size, difficulty, seed: 'BIG2' };
  await start(big);
  await ready();
  const inBrowser = await page.evaluate(() => JSON.parse(localStorage.getItem('hoardoku.saves'))[0].level);
  assert.deepEqual(inBrowser, generateLevel(big), 'same level in browser and Node');
  await noOverflow(`${size}`);
  const cell = await page.locator('.cell').first().boundingBox();
  console.log(`${size}x${size}: cells are ${cell.width.toFixed(1)} px wide`);
  const spots = big.size && inBrowser.solution.map((c, r) => r * size + c);
  for (const a of spots.slice(0, 5)) {
    if ((await state(a)) === '0') await tap(a);
    await tap(a);
    assert.equal(await state(a), '2');
  }
  await shot(`8-ultra-${size}`);
  await page.locator('#leave').tap();
}

await page.locator('#open-log').tap();
await shot('9-times');
await page.locator('#log .primary').tap();

for (const [width, height] of [[320, 568], [844, 390], [1280, 800]]) {
  await page.setViewportSize({ width, height });
  await noOverflow(`home at ${width}`);
  await page.locator('#continue').click();
  await ready();
  await noOverflow(`game at ${width}`);
  await shot(`10-${width}`);
  await page.locator('#leave').click();
}

assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('A full game was played by touch, everything as expected.');

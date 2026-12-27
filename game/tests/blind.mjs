/**
 * Plays ultra hard mode, where no crosses can be placed.
 *   node tests/blind.mjs [folder for screenshots]
 * Needs playwright, see play.mjs.
 */
import assert from 'node:assert/strict';
import { openGameInBrowser } from './browser.mjs';
import { generateLevel } from '../js/generator.js';

const { page, errors, shot, ready, noOverflow, close, url } = await openGameInBrowser();
const spec = { size: 8, difficulty: 'medium', seed: 'BLIND2', blind: true };
const { solution, regions } = generateLevel(spec);
const spots = solution.map((c, r) => r * 8 + c);
const cell = (a) => page.locator('.cell').nth(a);
const state = (a) => cell(a).getAttribute('data-state');
const crosses = () => page.locator('.cell[data-state="1"]').count();
const message = () => page.locator('#message').textContent();
const dig = async (a) => {
  await page.waitForTimeout(360);
  await cell(a).tap();
  await cell(a).tap();
};
const start = async (level) => {
  await page.evaluate(async (l) => (await import('./js/hooks.js')).startLevel(l), level);
  await ready();
};

await page.goto(url);
await page.evaluate(() => {
  localStorage.setItem('hoardoku.seenRules', 'true');
  localStorage.setItem('hoardoku.settings', '{"autoCross":true}');
  localStorage.setItem('hoardoku.bests', '{"8-medium":1000}');
});
await page.reload();
await page.waitForTimeout(1900);

// The switch is on the sheet for free maps, and is remembered.
for (const [width, height] of [[320, 568], [375, 553], [375, 667], [390, 844], [1280, 800]]) {
  await page.setViewportSize({ width, height });
  await page.locator('#open-custom').click();
  if (!(await page.locator('#blind').isChecked())) await page.locator('#blind').click();
  await noOverflow(`the sheet at ${width}`);
  const spill = await page.locator('#custom').evaluate((e) => e.scrollHeight - e.clientHeight);
  assert(spill <= 1, `the sheet at ${width}x${height} spills by ${spill} px`);
  await shot(`blind-setup-${width}x${height}`);
  await page.locator('#custom .plain').click();
}
await page.setViewportSize({ width: 390, height: 844 });
await page.locator('#open-custom').tap();
await page.locator('#start').tap();
await ready();
assert.match(await page.locator('#badge').textContent(), /no crosses/);
await page.locator('#leave').tap();

// Neither tapping nor sliding leaves a cross.
await start(spec);
await shot('blind-start');
const empty = regions.map((_, a) => a).filter((a) => !spots.includes(a));
await cell(empty[0]).tap();
assert.equal(await state(empty[0]), '0', 'a tap leaves nothing');
await page.waitForFunction(() => document.querySelector('#message').textContent.startsWith('No crosses in ultra hard'));
await cell(empty[0]).tap();
await page.waitForTimeout(400);
assert.equal(await state(empty[0]), '0', 'two slow taps do not dig');
const box = await page.locator('#board').boundingBox();
await page.mouse.move(box.x + 10, box.y + box.height - 10);
await page.mouse.down();
await page.mouse.move(box.x + box.width - 10, box.y + box.height - 10, { steps: 12 });
await page.mouse.up();
await cell(0).evaluate((c) => c.focus());
await page.keyboard.press(' ');
await page.keyboard.press('u');
assert.equal(await crosses(), 0, 'sliding and Space leave nothing');
assert(!(await page.locator('#undo').isVisible()) && !(await page.locator('#clear').isVisible()), 'no buttons for crosses');

// Digging works as always. A field that is ruled out costs nothing and stays unmarked, even with automatic crosses.
await dig(spots[0]);
assert.equal(await state(spots[0]), '2');
assert.equal(await crosses(), 0, 'no automatic crosses');
const ruledOut = (spots[0] + 3) % 8;
await dig(ruledOut);
assert.equal(await state(ruledOut), '0');
assert.match(await message(), /already rules this field out/);
assert.equal(await page.locator('#lives .lost').count(), 0);
// Digs are moves: leaving keeps them. The same map with crosses is a game of its own.
await page.locator('#leave').tap();
await start({ ...spec, blind: false });
assert.equal(await state(spots[0]), '0');
await cell(empty[0]).tap();
assert.equal(await state(empty[0]), '1', 'normal maps still take crosses');
await page.locator('#leave').tap();
await start(spec);
assert.equal(await state(spots[0]), '2');
assert.equal(await page.locator('#lives b').count(), 1, 'one coin');
assert.equal(await crosses(), 0);
await page.reload();
await page.waitForSelector('.cell');
await page.locator('#resume').tap();
await ready();
assert.match(await page.locator('#badge').textContent(), /no crosses/, 'a reload keeps the mode');

// No hints, by button or by key.
assert(!(await page.locator('#hint').isVisible()));
await cell(0).evaluate((c) => c.focus());
await page.keyboard.press('h');
assert.equal(await page.locator('.cell.focus').count(), 0);
for (const a of spots) if ((await state(a)) !== '2') await dig(a);
await page.waitForSelector('#win[open]');
await page.waitForTimeout(2500);
await shot('blind-win');
assert.match(await page.locator('#win-info').textContent(), /^Ultra hard, 8×8 medium/);
const bests = await page.evaluate(() => JSON.parse(localStorage.getItem('hoardoku.bests')));
assert.equal(bests['8-medium'], 1000, 'the normal best time stays');
assert(bests['8-medium-blind'] > 0);

// A friend who opens the link plays without crosses, too.
await page.evaluate(() => { navigator.share = async (data) => { window.shared = data; }; });
await page.getByRole('button', { name: 'Challenge a friend' }).tap();
const { url: link, text } = await page.evaluate(() => window.shared);
assert.match(link, /&blind=1&t=\d+$/);
assert.match(text, /Ultra hard/);

// The log never mixes the two modes.
const kinds = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('hoardoku.stats')).kinds));
assert.deepEqual(kinds, ['8-medium-blind']);
await page.locator('#win-home').tap();
await page.locator('#tab-log').tap();
const row = () => page.locator('#log-table tr').nth(1).textContent();
assert.equal(await row(), '8×8·0:01··');
await shot('blind-log-normal');
await page.locator('#log-blind').tap();
assert.match(await row(), /^8×8·0:\d\d··$/);
assert.notEqual(await row(), '8×8·0:01··');
await shot('blind-log');
for (const [width, height] of [[320, 568], [375, 553]]) {
  await page.setViewportSize({ width, height });
  await noOverflow(`the log at ${width}`);
  await shot(`blind-log-${width}x${height}`);
}
await page.setViewportSize({ width: 390, height: 844 });

// The friend's side
await page.evaluate(() => localStorage.removeItem('hoardoku.saves'));
await page.goto(link);
await page.reload();
await page.waitForTimeout(1900);
assert.match(await page.locator('.social-challenge').textContent(), /Ultra hard, 8 × 8, medium\. No crosses/);
await shot('blind-challenge');
await page.getByRole('button', { name: 'Accept' }).tap();
await ready();
await cell(empty[0]).tap();
await page.waitForTimeout(400);
assert.equal(await crosses(), 0);

// One wrong dig ends it, and the next try is ultra hard again.
await dig(empty[0]);
await page.waitForSelector('#lose[open]');
await shot('blind-lose');
await page.locator('#lose-retry').tap();
await ready();
assert.match(await page.locator('#badge').textContent(), /no crosses/);

await page.locator('#leave').tap();
await page.waitForSelector('#home:not([hidden])');

// The open sea has a switch for all its maps. Unfinished ones of the other kind wait under Continue.
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem('hoardoku.seenRules', 'true');
  localStorage.setItem('hoardoku.voyage', '{"done":39,"stars":{}}');
});
await page.goto(url);
await page.reload();
await page.waitForTimeout(1900);
assert(!(await page.locator('#sea-blind').isVisible()), 'only after the voyage');
await page.evaluate(() => localStorage.setItem('hoardoku.voyage', '{"done":40,"stars":{}}'));
await page.reload();
await page.waitForTimeout(1900);
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('hoardoku.saves')));
const sail = async () => {
  await page.locator('#sail').tap();
  await ready();
};
const leave = async () => {
  await page.locator('#leave').tap();
  await page.waitForSelector('#home:not([hidden])');
};
await sail();
let [{ level, special, lives }] = await saved();
assert(await page.locator('#hint').isVisible());
assert.equal(lives, special === 'cursed' ? 1 : 3);
await cell(level.solution[0]).tap();
await leave();
await page.locator('#sea-blind').tap();
assert.match(await page.locator('#sail').textContent(), /^To the open sea.*Ultra hard/);
assert(await page.locator('#continue').isVisible(), 'the normal map is not lost');
for (const [width, height] of [[320, 568], [390, 844], [667, 375]]) {
  await page.setViewportSize({ width, height });
  await noOverflow(`the open sea at ${width}`);
  await shot(`blind-sea-${width}x${height}`);
}
await page.setViewportSize({ width: 390, height: 844 });
for (let map = 0; map < 2; map++) {
  if (map) await page.locator('#win-next').tap();
  else await sail();
  await ready();
  assert.match(await page.locator('#badge').textContent(), /ultra hard/i);
  [{ level, lives }] = await saved();
  assert.equal(lives, 1);
  await dig(level.solution[0]);
  assert.equal(await page.locator('.cell.focus').count(), 0, 'no free lesson either');
  if (!map) {
    await shot('blind-sea-map');
    await leave();
    assert.match(await page.locator('#sail').textContent(), /^Sail on.*Ultra hard/);
    await sail();
    assert.equal(await state(level.solution[0]), '2');
    for (let r = 1; r < level.size; r++) await dig(r * level.size + level.solution[r]);
    await page.waitForSelector('#win[open]');
    await page.waitForTimeout(2500);
  }
}
await leave();
await page.locator('#sea-blind').tap();
assert.match(await page.locator('#sail').textContent(), /^Sail on(?!.*Ultra hard)/, 'switched off, the normal map goes on');
assert.deepEqual(errors, []);
await close();
console.log('Ultra hard mode works without a single cross.');

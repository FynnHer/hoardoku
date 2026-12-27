/**
 * Plays real games by touch in a phone-sized Chromium.
 *   node tests/play.mjs [folder for screenshots]
 * Needs playwright; set PLAYWRIGHT to its path if it is not installed here.
 */
import assert from 'node:assert/strict';
import { openGameInBrowser } from './browser.mjs';
import { generateLevel } from '../js/generator.js';

const { page, context, errors, shot, ready, noOverflow, close, url } = await openGameInBrowser();
const state = (a) => page.locator('.cell').nth(a).getAttribute('data-state');
const tap = async (a) => {
  await page.waitForTimeout(360); // longer than a double tap
  await page.locator('.cell').nth(a).tap();
};
const dig = async (a) => {
  await tap(a);
  await page.locator('.cell').nth(a).tap();
};
const start = (level) =>
  page.evaluate(async (l) => (await import('./js/hooks.js')).startLevel(l), level);

await page.goto(url);
await page.evaluate(() => document.fonts.ready);
await noOverflow('home');
await shot('1-home');

// A new player is led through a first map.
await page.locator('#sail').tap();
await ready();
const lesson = generateLevel({ size: 6, difficulty: 'easy', seed: 'FIRST177' });
await shot('2-lesson');
const message = () => page.locator('#message').textContent();
const spot = lesson.solution[5] + 30;
await tap(spot);
await page.waitForFunction(() => document.querySelector('#message').textContent.includes('the cross is wrong'));
await tap(spot);
assert.equal(await state(spot), '0');
await dig(30 + ((lesson.solution[5] + 3) % 6));
assert.match(await message(), /costs nothing/, 'a wrong dig in the lesson is explained');
assert.equal(await page.locator('#lives .lost').count(), 0, 'and costs no coin');
for (let i = 0; i < 40 && (await page.locator('.cell[data-state="2"]').count()) < 2; i++) {
  const framed = await page.locator('.cell').evaluateAll((all) => all.findIndex((c) => c.classList.contains('focus')));
  assert(framed >= 0, 'the lesson shows where to tap');
  const place = (await page.locator('#message').textContent()).includes('Double tap');
  await (place ? dig : tap)(framed);
}
assert.equal(await page.locator('.cell[data-state="2"]').count(), 2, 'the lesson leads to two treasures');
assert.match(await page.locator('#message').textContent(), /The rest is yours/);
const spots = lesson.solution.map((c, r) => r * 6 + c);
const first = await page.locator('.cell').evaluateAll((all) => all.findIndex((c) => c.dataset.state === '2'));
const ruledOut = Math.floor(first / 6) * 6 + ((first % 6) + 3) % 6;
await dig(ruledOut);
assert.equal(await state(ruledOut), '1', 'a field that a treasure rules out cannot be dug');
await page.goBack();
await page.waitForSelector('#home:not([hidden])');
assert.match(await page.locator('#sail').textContent(), /^Sail on/, 'the main button goes on with the map');
await page.locator('#sail').tap();
await ready();
for (const a of spots) {
  if ((await state(a)) === '2') continue;
  await dig(a);
}
await page.waitForSelector('#win[open]');
await page.waitForTimeout(1000);
await shot('2b-lesson-won');
await page.locator('#win-home').tap();
await page.waitForSelector('#home:not([hidden])');
await shot('1b-home');
assert.match(await page.locator('#sail').textContent(), /Gull Rock 2\/5/, 'the voyage goes on');
assert.equal(await page.locator('#stops button:not(:disabled)').count(), 2);

// Golden maps never hold the same find twice.
assert(await page.evaluate(async () => {
  const { drawTreasure } = await import('./js/treasures.js');
  for (let map = 0; map < 200; map++) {
    const kinds = [];
    for (let i = 0; i < 7; i++) kinds.push(drawTreasure(kinds, {}, 'medium', true, true).kind);
    if (new Set(kinds).size < 7) return false;
  }
  return true;
}));

const options = { size: 8, difficulty: 'medium', seed: 'PLAY1' };
const level = generateLevel(options);
const treasures = level.solution.map((c, r) => r * 8 + c);
await start(options);
await ready();
await shot('3-new');

const outline = () => page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
await page.locator('.cell').first().evaluate((cell) => cell.focus({ focusVisible: true }));
assert.equal(await outline(), 'none', 'no frame around a field for players who touch');
await page.keyboard.press('ArrowRight');
assert.equal(await outline(), 'solid', 'but a frame with the keyboard');
const wrong = treasures.includes(0) ? 1 : 0;
await tap(wrong);
assert.equal(await state(wrong), '1', 'a tap marks');
await tap(wrong);
assert.equal(await state(wrong), '0', 'a slow second tap removes the mark');
await page.locator('#undo').tap();
assert.equal(await state(wrong), '1', 'undo brings it back');
await page.locator('#undo').tap();
assert.equal(await state(wrong), '0');
await dig(wrong);
assert.equal(await state(wrong), '3', 'a double tap digs');
assert.equal(await page.locator('#lives .lost').count(), 1);
assert(await page.locator('#undo').isDisabled(), 'nothing to undo after a wrong dig');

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
const advice = await page.locator('#message').textContent();
assert(advice.length > 20, 'hint explains itself');
const framed = page.locator('.cell.focus');
const paidFor = await framed.count();
await page.reload();
await page.waitForSelector('.cell');
await page.locator('#resume').tap(); // a reload comes back to the map, paused
await ready();
assert.equal(await framed.count(), paidFor, 'a hint survives a reload');
assert.equal(await page.locator('#message').textContent(), advice);
await shot('4-hint');
await page.locator('#hint').tap();

for (const a of treasures.slice(0, 4)) {
  if ((await state(a)) !== '2') await dig(a);
  assert.equal(await state(a), '2', 'second tap finds the treasure');
}
await shot('5-playing');

await page.reload();
await page.waitForSelector('.cell');
await page.locator('#resume').tap(); // a reload comes back to the map, paused
await ready();
for (const a of treasures.slice(0, 4)) assert.equal(await state(a), '2', 'progress survives a reload');
await page.locator('#pause').tap();
const paused = await page.locator('#clock').textContent();
await page.waitForTimeout(1300);
assert.equal(await page.locator('#clock').textContent(), paused, 'clock stops while paused');
await page.locator('#resume').tap();
for (const a of treasures.slice(4)) {
  if ((await state(a)) !== '2') await dig(a);
}
await page.waitForSelector('#win[open]');
await page.waitForTimeout(1500);
await shot('6-win');
const bests = await page.evaluate(() => JSON.parse(localStorage.getItem('hoardoku.bests')));
assert(bests['8-medium'] >= 40000, 'best time saved, with the penalties for a hint and a wrong dig');

// Next map, then lose it on purpose.
await page.locator('#win-next').tap();
await ready();
const nextCode = await page.evaluate(() => JSON.parse(localStorage.getItem('hoardoku.saves'))[0].level);
assert.notEqual(nextCode.code, level.code);
const empty = nextCode.regions.map((_, a) => a).filter((a) => nextCode.solution[Math.floor(a / nextCode.size)] !== a % nextCode.size);
for (const a of empty.slice(0, 3)) {
  await dig(a);
}
await page.waitForSelector('#lose[open]');
await shot('7-lose');
await page.locator('#lose-retry').tap();
await ready();
assert.equal(await page.locator('#lives .lost').count(), 0, 'retry starts with all coins');
await page.locator('#leave').tap();

// A hint left open must not darken the next map.
await start({ size: 6, difficulty: 'easy', seed: 'HINT1' });
await ready();
await page.locator('#hint').tap();
assert.equal(await page.locator('#board.hinting').count(), 1);
await page.locator('#leave').tap();
await start({ size: 6, difficulty: 'easy', seed: 'HINT2' });
await ready();
assert.equal(await page.locator('#board.hinting').count(), 0, 'a new map is not darkened by an old hint');

// Automatic crosses: one dig crosses out everything it rules out, one undo takes that back.
await page.evaluate(async () => { (await import('./js/store.js')).settings.autoCross = true; });
const auto = generateLevel({ size: 6, difficulty: 'easy', seed: 'HINT2' });
await dig(auto.solution[0]);
assert((await page.locator('.cell[data-state="1"]').count()) >= 10, 'automatic crosses');
await page.locator('#undo').tap();
assert.equal(await page.locator('.cell[data-state="1"]').count(), 0);
await page.evaluate(async () => { (await import('./js/store.js')).settings.autoCross = false; });
await page.locator('#leave').tap();

// Only the player crosses out: by default a dig marks nothing, and no island starts with crosses.
await start({ size: 6, difficulty: 'easy', seed: 'HINT1' });
await ready();
await dig(generateLevel({ size: 6, difficulty: 'easy', seed: 'HINT1' }).solution[0]);
assert.equal(await page.locator('.cell[data-state="1"]').count(), 0, 'a dig leaves no crosses by itself');
await page.locator('#leave').tap();
const { ruled, kept, left } = await page.evaluate(async () => {
  const { ruleOf, TOTAL_MAPS } = await import('./js/voyage.js');
  const store = await import('./js/store.js');
  const { restoreBackup } = await import('./js/backup.js');
  const before = { ...localStorage };
  const save = (code, stage) => store.putSave({ level: { code }, stage });
  save('voyage map', 9);
  for (let i = 0; i < 9; i++) save(`free map ${i}`);
  const kept = store.getSaves().map((s) => s.level.code);
  restoreBackup({ 'hoardoku.sea': '{"sailed":0,"stars":[]}' }, localStorage);
  const left = ['hoardoku.hoard', 'hoardoku.voyage', 'hoardoku.played', 'hoardoku.choice'].filter((key) => localStorage.getItem(key));
  localStorage.clear();
  for (const [key, value] of Object.entries(before)) localStorage.setItem(key, value);
  return { ruled: Array.from({ length: TOTAL_MAPS }, (_, n) => ruleOf(n)?.badge).filter(Boolean).length, kept, left };
});
assert.equal(ruled, 35, 'every island after the first has its own rule');
assert(kept.includes('voyage map') && !kept.includes('free map 0'), 'free maps never push out the voyage');
assert.deepEqual(left, [], 'a copy replaces the progress instead of mixing with it');

// A copy of the progress comes back complete, and a broken one is refused.
const copied = await page.evaluate(async () => {
  const { makeBackup, readBackup } = await import('./js/backup.js');
  const text = makeBackup(localStorage);
  const bad = JSON.stringify({ what: 'Hoardoku progress', version: 1, data: { 'hoardoku.sea': '{"sailed":1,"stars":["<img>"]}' } });
  return { good: readBackup(text)?.['hoardoku.hoard'] === localStorage.getItem('hoardoku.hoard'), bad: readBackup(bad), none: readBackup('hello') };
});
assert.deepEqual(copied, { good: true, bad: null, none: null });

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
    await dig(a);
    assert.equal(await state(a), '2');
  }
  await shot(`8-ultra-${size}`);
  await page.locator('#leave').tap();
}

await page.locator('#tab-log').tap();
await shot('9-times');

// Performance mode: chests instead of finds, tenths on the clock.
await page.locator('#tab-log').tap();
await page.locator('#open-settings').tap();
await shot('9b-settings');
await page.locator('[data-setting="performance"]').tap();
await page.locator('#settings .primary').tap();
await page.locator('#tab-play').tap();
await page.locator('#continue').tap();
await ready();
assert.match(await page.locator('#clock').textContent(), /\.\d$/);
assert.equal(new Set(await page.locator('.cell .find').evaluateAll((all) => all.map((e) => e.outerHTML))).size, 1, 'the same chest everywhere');
await shot('9c-performance');
await page.locator('#game-settings').tap();
await page.locator('[data-setting="performance"]').tap();
await page.locator('#settings .primary').tap();
assert((await page.locator('.cell .find').count()) > 0);
await page.locator('#leave').tap();
await page.locator('#tab-hoard').tap();
await shot('9d-hoard');
await page.locator('#tab-play').tap();

// With luck, the main button finds a special map.
await context.addInitScript(() => {
  if (localStorage.getItem('test.lucky')) Math.random = () => 0.01;
});
await page.evaluate(() => {
  localStorage.setItem('test.lucky', '1');
  localStorage.setItem('hoardoku.voyage', '{"done":40,"stars":{}}');
});
await page.reload();
await page.locator('#sail').tap();
await ready();
assert.equal(await page.locator('#level-title').textContent(), 'Golden map');

// Holding a field digs, too.
const seaLevel = await page.evaluate(() => JSON.parse(localStorage.getItem('hoardoku.saves'))[0].level);
const held = page.locator('.cell').nth(seaLevel.solution[0]);
await held.click({ delay: 700 });
assert.equal(await state(seaLevel.solution[0]), '2', 'holding digs');
await shot('9e-golden');
await page.evaluate(() => localStorage.removeItem('test.lucky'));
await page.reload();

assert.deepEqual(errors, []);
await close();
console.log('A full game was played by touch, everything as expected.');

/**
 * Finds the secret notebook and works through it by touch, on phones of every size.
 *   node tests/training.mjs [folder for screenshots]
 * PART=play or PART=fit runs one half, so that both can run side by side.
 */
import assert from 'node:assert/strict';
import { openGameInBrowser } from './browser.mjs';
import { CHAPTERS } from '../js/notebook.js';

const { page, errors, shot, ready, noOverflow, close, url } = await openGameInBrowser();
const { PART } = process.env;
const text = (id) => page.locator(id).textContent();
const kept = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !/notebook|audio/.test(k)).sort()));

await page.goto(url);
await page.evaluate(() => {
  localStorage.setItem('hoardoku.wins', '20');
  localStorage.setItem('hoardoku.seenRules', 'true');
});
await page.reload();
await page.waitForTimeout(1900);
assert(await page.locator('#notebook').isHidden(), 'nothing gives the notebook away');
const before = await kept();

const knock = async (times) => { for (let i = 0; i < times; i++) await page.locator('#home h1').tap(); };
await knock(4);
await page.waitForTimeout(1600);
await knock(4);
assert(await page.locator('#training').isHidden(), 'four knocks are not enough');
await page.waitForTimeout(1600);
await knock(5);
await page.waitForSelector('#training:not([hidden])');
assert.match(await text('#nb-intro'), /board gives way/);
await shot('t1-found');

// The way back, and the way in that stays
await page.goBack();
await page.waitForSelector('#home:not([hidden])');
assert(await page.locator('#training').isHidden());
await shot('t2-home');
await page.locator('#notebook').tap();
assert.equal(await page.locator('.nb-tiles button').count(), CHAPTERS.length);

const cell = (a) => page.locator('#nb-board .cell').nth(a);
const right = page.locator('#nb-right');
const spills = () => page.evaluate(() => {
  const seen = [...document.querySelectorAll('#training .bar, #training .paper, #training .nb-tiles button, #training .board-wrap, #training .message, #training .tools, #nb-hands-next, #nb-cover')].filter((e) => e.offsetParent);
  return seen.filter((e) => {
    const box = e.getBoundingClientRect();
    return box.bottom > innerHeight + 1 || box.top < -1 || box.right > innerWidth + 1 || (!e.matches('.board-wrap') && (e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2));
  }).map((e) => `${e.id || e.className} ${e.scrollWidth}x${e.scrollHeight}/${e.clientWidth}x${e.clientHeight} bottom ${Math.round(e.getBoundingClientRect().bottom)}`);
});

if (PART !== 'fit') {
// Every page of every lesson, then one round of practice, solved with the help button alone
for (const [i, { id, drill, name }] of CHAPTERS.entries()) {
  await page.locator('.nb-tiles button').nth(i).tap();
  assert.equal(await text('#nb-title'), name);
  if (!drill) {
    await shot(`t3-${id}`);
    await page.goBack();
    continue;
  }
  let pages = 1;
  while ((await right.textContent()) === 'Next') {
    if (pages < 14) await shot(`t4-${id}-${String(pages).padStart(2, '0')}`);
    await right.tap();
    pages++;
  }
  await shot(`t4-${id}-${pages}`);
  await right.tap();
  for (let presses = 0; (await right.textContent()) !== 'All pages' && !(await page.locator('.nb-result').count()); presses++) {
    assert(presses < 150, `${id} comes to an end`);
    await page.waitForFunction(() => !document.querySelector('#nb-right').disabled, null, { timeout: 30000 });
    if (presses === 0) await shot(`t5-${id}-ask`);
    await right.tap();
  }
  assert.match(await text('#nb-message'), /With help/);
  if (id === 'pair') await shot('t6-result');
  await page.goBack();
  await page.waitForSelector('#nb-contents:not([hidden])');
}
const book = () => page.evaluate(() => JSON.parse(localStorage.getItem('hoardoku.notebook')));
assert(Object.values((await book()).chapters).every((c) => c.seals === 1 && c.best === undefined), 'help earns one seal and no time');

// By hand: wrong crosses are explained, right ones solve the map, a clean fast round earns all seals.
const map = () => page.evaluate(async () => {
  // The board tells what it shows; the tricks tell what is right.
  const cells = [...document.querySelectorAll('#nb-board .cell')];
  const names = cells.map((c) => c.getAttribute('aria-label'));
  const size = Math.sqrt(cells.length);
  const colours = [...new Set(names.map((n) => n.split(', ')[2]))];
  return { size, regions: names.map((n) => colours.indexOf(n.split(', ')[2])), treasures: cells.flatMap((c, a) => (c.dataset.state === '2' ? [a] : [])), crosses: cells.flatMap((c, a) => (c.dataset.state === '1' ? [a] : [])) };
});
const { findings, read } = await import('../js/drills.js');
const { solveByLogic, nextStep } = await import('../js/generator.js');
const settled = () => page.waitForFunction(() => document.querySelector('#nb-cover').hidden && document.querySelector('#nb-right').textContent === 'Show me', null, { timeout: 30000 });
async function treasuresOf({ size, regions }) {
  const found = [];
  const crosses = [];
  while (found.length < size) {
    const step = nextStep(size, regions, found, crosses);
    if (step.place === undefined) crosses.push(...step.remove);
    else found.push(step.place);
  }
  assert(solveByLogic(size, regions).solved);
  return found;
}

await page.locator('.nb-tiles button', { hasText: 'Flat colours' }).tap();
await page.locator('#nb-left').tap();
await settled();
let p = await map();
const treasure = (await treasuresOf(p)).find((a) => read(p).open[a]);
await cell(treasure).tap();
assert.match(await text('#nb-message'), /could lie here. 5 seconds/);
assert.equal(await cell(treasure).getAttribute('data-state'), '0', 'a wrong cross does not stay');
for (let i = 0; i < 5; i++) {
  await settled();
  p = await map();
  for (const a of findings(p, 'confined')[0].remove) if ((await text('#nb-right')) === 'Show me') await cell(a).tap();
  assert.match(await text('#nb-right'), /Next map|Finish/, 'crossing out all of it solves the map');
  if (!i) await shot('t7-solved');
  await right.tap();
}
assert.equal((await book()).chapters.line.seals & 2, 0, 'a mistake costs the second seal');
await page.locator('#nb-left').tap();
for (let i = 0; i < 5; i++) {
  await settled();
  for (const a of findings(await map(), 'confined')[0].remove) if ((await text('#nb-right')) === 'Show me') await cell(a).tap();
  await right.tap();
}
await shot('t8-sealed');
assert.equal((await book()).chapters.line.seals, 7, 'a clean, fast round earns every seal');
await page.goBack();

// Digging by double tap, with a wrong dig in between
await page.locator('.nb-tiles button', { hasText: 'Last three' }).tap();
await page.locator('#nb-left').tap();
await settled();
p = await map();
const left = (await treasuresOf(p)).filter((a) => !p.treasures.includes(a));
const wrong = read(p).open.findIndex((yes, a) => yes && !left.includes(a));
const dig = async (a) => {
  const box = await cell(a).boundingBox();
  for (let i = 0; i < 2; i++) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(320);
};
await dig(wrong);
assert.equal(await cell(wrong).getAttribute('data-state'), '3', `${wrong}: ${await text('#nb-message')} ${JSON.stringify(p)}`);
for (const a of left) await dig(a);
assert.match(await text('#nb-message'), /All three/);
await page.goBack();

// Leaving in the middle, and coming back
await page.locator('.nb-tiles button', { hasText: 'Triples' }).tap();
await page.locator('#nb-left').tap();
await page.goBack();
await page.waitForTimeout(1500);
assert(await page.locator('#nb-contents').isVisible(), 'a map that arrives late opens nothing');
await shot('t9-contents');
await page.goBack();
assert(await page.locator('#home').isVisible());
assert.equal(await kept(), before, 'voyage, hoard, times and saves are as they were');

// A backup takes the notebook along.
assert(await page.evaluate(async () => {
  const { makeBackup, readBackup } = await import('./js/backup.js');
  return readBackup(makeBackup(localStorage))['hoardoku.notebook'] === localStorage.getItem('hoardoku.notebook');
}));

} else await page.goBack();

if (PART !== 'play') {
// No page scrolls or runs over, on any phone.
for (const [width, height] of [[320, 568], [375, 553], [375, 667], [360, 640], [390, 664], [390, 844], [430, 932], [1280, 800], [667, 375], [844, 390]]) {
  const name = `${width}x${height}`;
  await page.setViewportSize({ width, height });
  const check = async (what) => {
    await noOverflow(`${what} at ${name}`);
    const out = await spills();
    if (out.length) console.log(`  ${what} at ${name} spills: ${out.join('; ')}`), (process.exitCode = 1);
  };
  await page.locator('#notebook').click();
  await page.waitForTimeout(400); // it slides in
  await check('contents');
  await shot(`u-${name}-contents`);
  for (const [i, { id, drill }] of CHAPTERS.entries()) {
    await page.locator('.nb-tiles button').nth(i).click();
    await check(id);
    if (!drill) await shot(`u-${name}-hands`);
    while (drill && (await right.textContent()) === 'Next') {
      await right.click();
      await check(id);
    }
    if (id === 'close') await shot(`u-${name}-shapes`);
    if (id === 'triple') await shot(`u-${name}-triple`);
    await page.goBack();
    await page.waitForSelector('#nb-contents:not([hidden])');
  }
  await page.goBack();
  await page.waitForSelector('#home:not([hidden])');
  await noOverflow(`home at ${name}`);
  await shot(`u-${name}-home`);
}

}

// Whoever loses a map gets the clue, until the notebook is found.
await page.setViewportSize({ width: 390, height: 844 });
for (const found of [true, false]) {
  await page.evaluate((yes) => localStorage.setItem('hoardoku.notebook', JSON.stringify({ found: yes, chapters: {} })), found);
  await page.evaluate(async () => (await import('./js/hooks.js')).startLevel({ size: 6, difficulty: 'easy', seed: `CLUE${Math.floor(Math.random() * 1e6)}`, mode: 'custom' }));
  await ready();
  const level = await page.evaluate(() => JSON.parse(localStorage.getItem('hoardoku.saves'))[0].level);
  for (let row = 0; row < 3; row++) {
    const c = page.locator('#board .cell').nth(row * 6 + ((level.solution[row] + 1) % 6));
    await page.waitForTimeout(350);
    await c.tap();
    await c.tap();
  }
  await page.waitForSelector('#lose[open]');
  assert.equal(await page.locator('.nb-clue').isVisible(), !found);
  if (!found) await shot('t10-clue');
  await page.locator('#lose-home').tap();
}

assert.deepEqual(errors, []);
await close();
console.log(process.exitCode ? 'Some pages do not fit.' : 'The notebook works, and every page fits.');

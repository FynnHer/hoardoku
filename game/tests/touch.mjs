/**
 * Breaks off touches in every way a phone can, then checks that sliding, tapping and digging still work.
 *   node tests/touch.mjs
 * IPHONE=1 imitates one. Needs playwright, see play.mjs.
 */
import { openGameInBrowser } from './browser.mjs';
import { generateLevel } from '../js/generator.js';

const { page, context, errors, ready, close, url } = await openGameInBrowser();
const cdp = await context.newCDPSession(page);
let maps = 0;
let level; // a new one each time, because saved maps come back as they were
const start = async () => {
  const spec = { size: 8, difficulty: 'easy', seed: `TESTTE${'ABCDEFGHJKMNPQRSTVWXYZ'[maps++]}2` };
  level = generateLevel(spec);
  await page.evaluate(async (l) => (await import('./js/hooks.js')).startLevel(l), spec);
  await ready();
};
let box;
const at = (a, id = 1) => ({ x: box.x + ((a % 8) + 0.5) * (box.width / 8), y: box.y + (Math.floor(a / 8) + 0.5) * (box.height / 8), id });
const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type: `touch${type}`, touchPoints });
const state = (a) => page.locator('.cell').nth(a).getAttribute('data-state');
const row = async (r) => (await Promise.all([0, 1, 2, 3].map((c) => state(r * 8 + c)))).join('');
const slide = async (r, id = 1) => {
  await send('Start', at(r * 8, id));
  for (let c = 1; c < 4; c++) await send('Move', at(r * 8 + c, id));
  await send('End');
};
/** The page never hears that the finger left. */
const loseLift = (on) => page.evaluate((lose) => {
  window.swallow ??= (e) => e.stopImmediatePropagation();
  for (const type of ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'lostpointercapture']) (lose ? addEventListener : removeEventListener)(type, window.swallow, true);
}, on);
const background = async () => {
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
};
const resume = () => page.locator('#resume').click();

const breaks = {
  'nothing special': async () => {},
  'a cancelled touch': async () => { await send('Start', at(0)); await send('Cancel'); },
  'the app goes to the background under a finger': async () => {
    await send('Start', at(0)); await background(); await send('End'); await resume();
  },
  'the app goes to the background and the lift is lost': async () => {
    await send('Start', at(0)); await background(); await loseLift(true); await send('End'); await loseLift(false); await resume();
  },
  'two lifts are lost': async () => {
    await loseLift(true);
    for (const a of [0, 9]) { await send('Start', at(a)); await send('End'); }
    await loseLift(false);
  },
  'a lift is lost in the middle of a slide': async () => {
    await send('Start', at(0)); await send('Move', at(1)); await send('Move', at(2));
    await loseLift(true); await send('End'); await loseLift(false);
  },
  'another map opens under a finger': async () => { await send('Start', at(0)); await start(); await send('End'); },
  'the player goes home under a finger': async () => {
    await send('Start', at(0)); await page.goBack(); await page.waitForSelector('#home:not([hidden])'); await send('End'); await start();
  },
  'a sheet opens under a finger': async () => {
    await send('Start', at(0));
    await page.evaluate(() => document.querySelector('#over, dialog').showModal());
    await send('End');
    await page.evaluate(() => document.querySelector('dialog[open]').close());
  },
  'two fingers land and lift': async () => {
    await send('Start', at(0), at(9, 2)); await send('End', at(0)); await send('End');
  },
  'one of two fingers is lost': async () => {
    await send('Start', at(0), at(9, 2)); await loseLift(true); await send('End', at(0)); await loseLift(false); await send('End');
  },
};

await page.goto(url);
await page.evaluate(() => {
  localStorage.setItem('hoardoku.seenRules', 'true');
});
let failed = 0;
for (const [name, act] of Object.entries(breaks)) {
  await page.reload();
  await page.waitForTimeout(1900);
  await start();
  await page.waitForTimeout(150);
  box = await page.locator('#board').boundingBox();
  await act();
  await page.waitForTimeout(700);
  const before = await row(5);
  await slide(5);
  const slid = `${before} to ${await row(5)}`;
  await page.waitForTimeout(400);
  const spot = level.solution[6] + 48;
  await send('Start', at(spot)); await page.waitForTimeout(600); await send('End');
  const held = await state(spot);
  await page.waitForTimeout(400);
  const next = level.solution[7] + 56;
  for (let i = 0; i < 2; i++) { await send('Start', at(next)); await send('End'); }
  const doubled = await state(next);
  const good = slid === '0000 to 1111' && held === '2' && doubled === '2';
  if (!good) failed++;
  console.log(good ? 'ok  ' : 'FAIL', name, good ? '' : `slide ${slid}, hold ${held}, double tap ${doubled}`);
}
// Two quick taps on a cross leave it there and say why.
await page.reload();
await page.waitForTimeout(1900);
await start();
await page.waitForTimeout(150);
box = await page.locator('#board').boundingBox();
for (const pause of [500, 0, 0]) { await send('Start', at(0)); await send('End'); await page.waitForTimeout(pause); }
const told = await page.locator('#message').textContent();
if ((await state(0)) !== '1' || !told.startsWith('A cross protects')) { failed++; console.log('FAIL two quick taps on a cross:', await state(0), told); }
if (errors.length) console.log(errors.join('\n'));
await close();
console.log(failed || errors.length ? `${failed} failed` : 'Touches recover.');
process.exit(failed || errors.length ? 1 : 0);

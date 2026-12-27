/**
 * Checks that the Daily tab and its sheets need no scrolling in their fullest states.
 *   node tests/fit-social.mjs [folder for screenshots]
 */
import { openGameInBrowser } from './browser.mjs';
import { generateLevel } from '../js/generator.js';

const { page, ready, shot, noOverflow, close, url } = await openGameInBrowser();
const LINK = '#level=1-12-expert-DAILY20261227&t=5025000&try=12&miss=2&hint=3';
await page.clock.setFixedTime(new Date(2026, 11, 27, 12)); // a Sunday, the biggest daily
await page.goto(url);
await page.evaluate(async () => {
  const { dateKey } = await import('./js/daily.js');
  const run = { ms: 5025000, onDay: true, tries: 12, mistakes: 2, hints: 3 };
  localStorage.setItem('hoardoku:daily:v1', JSON.stringify({ [dateKey()]: run }));
  localStorage.setItem('hoardoku.wins', '20');
  localStorage.setItem('hoardoku.seenRules', 'true');
});
for (const [width, height] of [[320, 568], [375, 553], [375, 667], [360, 640], [390, 664], [390, 844], [1280, 800]]) {
  const name = `${width}x${height}`;
  await page.setViewportSize({ width, height });
  const check = async (what) => {
    await page.waitForTimeout(300);
    const spill = await page.evaluate(() => {
      const box = document.querySelector('dialog[open]') ?? document.querySelector('.home-body');
      return box.scrollHeight - box.clientHeight;
    });
    if (spill > 1) console.log(`  ${what} at ${name} spills by ${spill} px`), (process.exitCode = 1);
    await noOverflow(`${what} at ${name}`);
    await shot(`20-${name}-${what}`);
  };
  await page.goto(url);
  await page.reload();
  await page.locator('#tab-daily').click();
  await check('finished');
  await page.getByRole('button', { name: 'Got a challenge link?' }).click();
  await page.getByLabel('Challenge link from a friend').fill('hello');
  await page.getByRole('button', { name: 'Open challenge' }).click();
  await check('paste');
  // A new player on a hard day, then the same map half done.
  await page.evaluate(async () => {
    localStorage.setItem('hoardoku:keep', localStorage.getItem('hoardoku:daily:v1'));
    localStorage.removeItem('hoardoku:daily:v1');
    localStorage.setItem('hoardoku.wins', '0');
  });
  await page.goto(url);
  await page.reload();
  await page.locator('#tab-daily').click();
  await check('new');
  await page.getByRole('button', { name: 'Play today’s map' }).click();
  await ready();
  await page.locator('#leave').click();
  await page.locator('#tab-daily').click();
  await check('begun');
  await page.evaluate(() => {
    localStorage.setItem('hoardoku:daily:v1', localStorage.getItem('hoardoku:keep'));
    localStorage.setItem('hoardoku.wins', '20');
    localStorage.removeItem('hoardoku.saves');
  });
  await page.goto(url + LINK);
  await page.reload();
  await check('challenge');
  // A real win of the daily, challenged, on the smallest phones.
  if (height > 568) continue;
  await page.evaluate(async () => {
    const { startLevel } = await import('./js/hooks.js');
    const target = { ms: 4000, tries: 1, mistakes: 0, hints: 0 };
    startLevel({ size: 7, difficulty: 'easy', seed: 'DAILY20261228', mode: 'daily', meta: { startedKey: '2026-12-28', target } });
  });
  await ready();
  const { solution } = generateLevel({ size: 7, difficulty: 'easy', seed: 'DAILY20261228' });
  for (const [r, c] of solution.entries()) {
    await page.locator('.cell').nth(r * 7 + c).dblclick();
    await page.waitForTimeout(400);
  }
  await page.waitForSelector('#win[open]');
  await page.waitForTimeout(1500);
  await check('win');
}
await close();
console.log(process.exitCode ? 'Some states do not fit.' : 'Every state fits.');

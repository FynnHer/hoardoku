/**
 * The sea chart and the buttons must stay in place whichever island or route is chosen.
 * PLAYWRIGHT=<path to playwright> node tests/steady.mjs
 */
import assert from 'node:assert/strict';
import { openGameInBrowser } from './browser.mjs';

const { page, errors, close, url } = await openGameInBrowser();
const PHONES = [[320, 568], [375, 667], [375, 812], [390, 664], [390, 844], [393, 852], [402, 874], [430, 932], [440, 894], [440, 956], [667, 375], [820, 1180]];

const positions = () => page.evaluate(() => {
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10).join(); };
  const parts = ['#sea-chart', '#view-play .island', '#stops', '#sail', '#view-play .pair', '.tabs'].map((s) => `${s} ${box(document.querySelector(s))}`);
  const islands = [...document.querySelectorAll('#sea-chart .spots button')].slice(0, 8).map((b, i) => `island ${i} ${box(b)}`);
  const story = document.querySelector('#island-text');
  if (story.offsetHeight && story.scrollHeight > story.clientHeight + 1) parts.push(`story cut: ${story.textContent}`);
  return [...parts, ...islands];
});

await page.emulateMedia({ reducedMotion: 'reduce' }); // measure resting places
await page.goto(url);
for (const [width, height] of PHONES) {
  await page.setViewportSize({ width, height });
  let first = null;
  for (const [done, sailed] of [[0, 0], [2, 0], [23, 0], [40, 0], [40, 13], [40, 27], [40, 45], [40, 74]]) {
    await page.evaluate(([done, sailed]) => {
      localStorage.clear();
      localStorage.setItem('hoardoku.seenRules', 'true');
      localStorage.setItem('hoardoku.voyage', JSON.stringify({ done, stars: Object.fromEntries(Array.from({ length: done }, (_, i) => [i, 1 + (i % 3)])) }));
      localStorage.setItem('hoardoku.sea', JSON.stringify({ sailed, stars: Array(sailed).fill(2) }));
    }, [done, sailed]);
    await page.reload();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(120);
    const choices = await page.locator('#sea-chart .spots button').count();
    for (let i = 0; i < choices; i++) {
      if (sailed && i < 7) continue; // the islands were checked before the open sea
      await page.locator('#sea-chart .spots button').nth(i).dispatchEvent('click');
      const now = await positions();
      const cut = now.find((line) => line.startsWith('story cut'));
      assert(!cut, `${width}x${height}: ${cut}`);
      first ??= now;
      assert.deepEqual(now, first, `${width}x${height}: something moved at choice ${i} with ${done} maps done and ${sailed} sailed`);
    }
  }
  console.log(`${width}x${height}: steady, ${first[0]}`);
}
assert.deepEqual(errors, []);
await close();
console.log('Nothing moves.');

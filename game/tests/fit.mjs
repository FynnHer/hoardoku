/**
 * Checks that no screen needs scrolling on phones of any size.
 *   node tests/fit.mjs [folder for screenshots]
 */
import { openGameInBrowser } from './browser.mjs';

const { page, shot, ready, noOverflow, close, url } = await openGameInBrowser();
await page.goto(url);
await page.evaluate(() => {
  localStorage.setItem('hoardoku.wins', '20');
  localStorage.setItem('hoardoku.seenRules', 'true');
  // A full log: every kind of map played.
  const kinds = [6, 7, 8, 9, 10, 12, 14].flatMap((n) => ['easy', 'medium', 'hard', 'expert'].map((d) => `${n}-${d}`));
  const each = (value) => Object.fromEntries(kinds.map((kind) => [kind, value]));
  localStorage.setItem('hoardoku.bests', JSON.stringify(each(1_505_000)));
  localStorage.setItem('hoardoku.stats', JSON.stringify({ since: '2026-12-27', kinds: each({ won: 90, lost: 9, timed: 80, ms: 140_000_000, mistakes: 120, hints: 80 }) }));
  // Forty maps of two kinds, solved faster and faster.
  localStorage.setItem('hoardoku.runs', JSON.stringify(Array.from({ length: 40 }, (_, i) =>
    [1.798e12 + i * 4e7, i % 3 ? '8-easy' : '12-expert', (i % 3 ? 2e5 : 9e5) * (1.3 - i / 60 + (i * 7 % 5) / 12), (i * 3) % 4 > i / 14 ? 2 : 0])));
});
await page.reload();
await page.locator('#sail').tap();
await ready();
await page.locator('#leave').tap();

// Every screen fits without scrolling, from the smallest phones up.
const SCREENS = [[320, 568], [375, 553], [375, 667], [360, 640], [390, 664], [390, 844], [430, 932], [1280, 800]];
for (const [width, height] of SCREENS) {
  const name = `${width}x${height}`;
  await page.setViewportSize({ width, height });
  const spill = () =>
    page.evaluate(() => {
      const seen = [...document.querySelectorAll('.tabs, .tools, .board-wrap, .message, .bar')].filter((e) => e.offsetParent);
      const out = seen.filter((e) => e.getBoundingClientRect().bottom > innerHeight + 1 || e.getBoundingClientRect().top < -1);
      const inner = [...document.querySelectorAll('.home-body')].filter((e) => e.offsetParent && e.scrollHeight > e.clientHeight + 1);
      return [...out, ...inner].map((e) => `${e.className} ${e.scrollHeight}/${e.clientHeight}`);
    });
  for (const tab of ['log', 'hoard', 'daily', 'play']) {
    await page.locator(`#tab-${tab}`).click();
    await noOverflow(`${tab} at ${name}`);
    const out = await spill();
    if (out.length) console.log(`  ${tab} at ${name} spills: ${out}`), (process.exitCode = 1);
    await shot(`10-${name}-${tab}`);
    if (tab !== 'log') continue;
    for (const view of ['average', 'digs', 'progress', 'best']) {
      await page.locator(`[data-times="${view}"]`).click();
      const over = await spill();
      await shot(`10-${name}-log-${view}`);
      if (over.length) console.log(`  log, ${view}, at ${name} spills: ${over}`), (process.exitCode = 1);
    }
  }
  await page.locator('#sail').click();
  await ready();
  const out = await spill();
  const board = await page.locator('#board').boundingBox();
  console.log(`${name}: board ${Math.round(board.width)} px`);
  if (out.length) console.log(`  map at ${name} spills: ${out}`), (process.exitCode = 1);
  await shot(`10-${name}-map`);
  await page.locator('#leave').click();
}

await close();
console.log(process.exitCode ? 'Some screens do not fit.' : 'Every screen fits.');

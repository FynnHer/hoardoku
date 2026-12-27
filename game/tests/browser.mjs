/** Serves the game and opens it in a phone-sized Chromium. IPHONE=1 imitates one. */
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');

export async function openGameInBrowser() {
  const shots = process.argv[2];
  const root = path.resolve(import.meta.dirname, '..');
  const TYPES = { '.webp': 'image/webp', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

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
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, ...(process.env.IPHONE && { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' }) });
  // Safari's switch control, which audio/haptics.js uses for a tick.
  if (process.env.IPHONE) await context.addInitScript(() => (HTMLInputElement.prototype.switch = false));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('favicon') && errors.push(m.text()));

  const shot = async (name) => {
    if (!shots) return;
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${shots}/${name}.png` });
  };
  const ready = () => page.waitForSelector('#cover', { state: 'hidden', timeout: 60000 });
  const noOverflow = async (what) =>
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${what} scrolls sideways`);

  const close = async () => {
    await browser.close();
    server.close();
  };
  return { page, context, errors, shot, ready, noOverflow, close, url: `http://localhost:${server.address().port}/` };
}

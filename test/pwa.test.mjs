// Checks a build in Chromium under a GitHub Pages style subpath.
//   node test/pwa.test.mjs [--game <folder>]      (needs Playwright: npm i --no-save playwright)
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = await import(process.env.PLAYWRIGHT ?? "playwright");

const here = fileURLToPath(new URL("..", import.meta.url));
const g = process.argv.indexOf("--game");
const source = g > 0 ? process.argv[g + 1] : join(here, "placeholder");
const tmp = mkdtempSync(join(tmpdir(), "pwa-"));
cpSync(source, join(tmp, "game"), { recursive: true });
const build = (name) => execFileSync("node", [join(here, "build.mjs"), "--game", join(tmp, "game"), "--out", join(tmp, name)], { stdio: ["ignore", "ignore", "inherit"] });
build("v1");
writeFileSync(join(tmp, "game/index.html"), readFileSync(join(tmp, "game/index.html"), "utf8").replace("</body>", '<i id="v2-marker"></i></body>'));
build("v2");

let live = "v1", corrupt = false;
const BASE = "/some-repo/";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/manifest+json" };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = path.startsWith(BASE) && join(tmp, live, path.slice(BASE.length) || "index.html");
  if (!file || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
  // Same browser caching as GitHub Pages, so stale-file bugs show up here too.
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "max-age=600" });
  res.end(corrupt && path.endsWith("pwa.css") ? "/* from another deployment */" : readFileSync(file));
}).listen(0);
await new Promise((r) => server.once("listening", r));
const url = `http://localhost:${server.address().port}${BASE}`;

let failed = 0;
const check = (name, ok, detail = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${detail}`}`); };
const profile = join(tmp, "profile");
const context = await chromium.launchPersistentContext(profile, { channel: "chromium", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const page = context.pages()[0] ?? (await context.newPage());
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));

await page.goto(url);
await page.evaluate(() => navigator.serviceWorker.ready);
await page.evaluate(() => caches.open("another-project"));
await page.waitForTimeout(500);
const cdp = await context.newCDPSession(page);
const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
check("Chromium reports no installability errors", installabilityErrors.length === 0, JSON.stringify(installabilityErrors));
const manifest = await cdp.send("Page.getAppManifest");
check("manifest parses cleanly", manifest.url.startsWith(url) && manifest.errors.length === 0, JSON.stringify(manifest.errors));
const { appId } = await cdp.send("Page.getAppId");
check("app identity stays inside the subpath", appId === url, appId);
check("apple touch icon loads at 180px", await page.evaluate(async () => { const i = new Image(); i.src = document.querySelector("link[rel=apple-touch-icon]").href; await i.decode(); return i.naturalWidth === 180; }));

await page.reload();
check("page is controlled by the service worker", await page.evaluate(() => Boolean(navigator.serviceWorker.controller)));
await new Promise((r) => { server.close(r); server.closeAllConnections(); }); // A real outage, not a browser flag.
const port = new URL(url).port;
for (const path of ["", "?seed=abc&size=8", "#level=abc", "index.html?seed=abc"]) {
  const ok = await page.goto("about:blank").then(() => page.goto(url + path)).then(() => true, () => false);
  const kept = ok && page.url() === url + path && (await page.evaluate(() => Boolean(document.querySelector("link[rel=manifest]"))));
  check(`opens offline: ./${path}`, kept, page.url());
}
const missing = await page.evaluate(async () => {
  const urls = [...document.querySelectorAll("link[href],script[src],img[src]")].map((e) => e.href || e.src);
  return (await Promise.all(urls.map((u) => fetch(u).then((r) => (r.ok ? null : u), () => u)))).filter(Boolean);
});
check("all page files load offline", missing.length === 0, missing.join());

await new Promise((r) => server.listen(port, r));
live = "v2"; corrupt = true;
const update = () => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => 0, () => 0));
await page.goto(url);
await update();
await page.waitForTimeout(1500);
check("a half-published update is rejected", (await page.locator(".pwa-toast").count()) === 0 && (await page.evaluate(() => caches.keys())).filter((k) => k.startsWith("pwa:")).length === 1);
corrupt = false;
const other = await context.newPage();
await other.goto(url);
await update();
await page.locator(".pwa-toast .pwa-update").waitFor({ timeout: 10000 });
check("the update waits for the player", (await page.locator("#v2-marker").count()) === 0);
await page.reload();
check("a plain reload keeps the old version while it waits", (await page.locator("#v2-marker").count()) === 0);
await other.evaluate(() => { window.stillHere = true; });
await page.locator(".pwa-toast .pwa-update").click();
await page.locator("#v2-marker").waitFor({ state: "attached", timeout: 10000 });
check("accepting the update shows the new version", true);
await other.waitForTimeout(500);
check("a second open tab is not reloaded", await other.evaluate(() => window.stillHere === true));
const names = await page.evaluate(() => caches.keys());
check("old files are removed, other projects' caches kept", names.length === 2 && names.includes("another-project"), names.join());
check("no page errors", errors.length === 0, errors.join("; "));

await context.close();
server.close(); server.closeAllConnections();
rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `${failed} failed` : "All passed");
process.exit(failed ? 1 : 0);

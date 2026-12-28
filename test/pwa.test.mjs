// Checks a build in Chromium under a GitHub Pages style subpath.
//   node test/pwa.test.mjs [--game <folder>]      (needs Playwright: npm i --no-save playwright)
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = await import(process.env.PLAYWRIGHT ?? "playwright");

const here = fileURLToPath(new URL("..", import.meta.url));
const g = process.argv.indexOf("--game");
const source = g > 0 ? process.argv[g + 1] : join(here, "game");
const tmp = mkdtempSync(join(tmpdir(), "pwa-"));
cpSync(source, join(tmp, "game"), { recursive: true });
const build = (name) => execFileSync("node", [join(here, "build.mjs"), "--game", join(tmp, "game"), "--out", join(tmp, name)], { stdio: ["ignore", "ignore", "inherit"] });
mkdirSync(join(tmp, "game/audio"), { recursive: true });
writeFileSync(join(tmp, "game/audio/zz-test.mp3"), Buffer.alloc(5000, 7));
build("v1");
writeFileSync(join(tmp, "game/index.html"), readFileSync(join(tmp, "game/index.html"), "utf8").replace("</body>", '<i id="v2-marker"></i></body>'));
build("v2");
for (const [from, to] of [["v2", "v3"], ["v3", "v4"]]) {
  const file = join(tmp, "game/index.html");
  writeFileSync(file, readFileSync(file, "utf8").replace(`${from}-marker`, `${to}-marker`));
  build(to);
}

let live = "v1", corrupt = false, holdSound = true;
const requests = [];
const BASE = "/some-repo/";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/manifest+json" };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  requests.push(path);
  if (holdSound && path.endsWith(".mp3")) return res.destroy();
  const file = path.startsWith(BASE) && join(tmp, live, path.slice(BASE.length) || "index.html");
  if (!file || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
  // Same browser caching as GitHub Pages, so stale-file bugs show up here too.
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "max-age=600" });
  res.end(corrupt && !path.endsWith("sw.js") ? "from another deployment" : readFileSync(file));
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

check("the game is ready offline even when sound can't be loaded", await page.evaluate(async (u) => Boolean(await caches.match(u + "index.html")) && !(await caches.match(u + "audio/zz-test.mp3")), url));
holdSound = false;
await page.reload();
const sounds = JSON.parse(readFileSync(join(tmp, "v1/sw.js"), "utf8").match(/const EXTRAS = (\[[\s\S]*?\n\]);/)[1]).map(([p]) => url + p);
const stored = await page.evaluate(async (list) => {
  for (let i = 0; i < 60; i++) {
    if ((await Promise.all(list.map((u) => caches.match(u)))).every(Boolean)) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}, sounds);
check(`the next start stores all ${sounds.length} sounds`, stored);
check("page is controlled by the service worker", await page.evaluate(() => Boolean(navigator.serviceWorker.controller)));
await new Promise((r) => { server.close(r); server.closeAllConnections(); }); // A real outage, not a browser flag.
const port = new URL(url).port;
for (const path of ["", "?seed=abc&size=8", "#level=abc", "index.html?seed=abc"]) {
  const ok = await page.goto("about:blank").then(() => page.goto(url + path)).then(() => true, () => false);
  const kept = ok && page.url() === url + path && (await page.evaluate(() => Boolean(document.querySelector("link[rel=manifest]"))));
  check(`opens offline: ./${path}`, kept, page.url());
}
const missing = await page.evaluate(async () => {
  const urls = [...document.querySelectorAll("link[href]:not([rel=apple-touch-startup-image]),script[src],img[src]")].map((e) => e.href || e.src);
  return (await Promise.all(urls.map((u) => fetch(u).then((r) => (r.ok ? null : u), () => u)))).filter(Boolean);
});
check("all page files load offline", missing.length === 0, missing.join());

await new Promise((r) => server.listen(port, r));
live = "v2"; corrupt = true; requests.length = 0;
const update = () => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => 0, () => 0));
await page.goto(url);
await update();
await page.waitForTimeout(1500);
check("a half-published update is rejected", (await page.locator(".pwa-toast").count()) === 0 && (await page.evaluate(() => caches.keys())).filter((k) => k.startsWith("pwa:")).length === 1);
corrupt = false;
const showMap = (open) => page.evaluate((on) => { document.querySelector("#game").hidden = !on; }, open);
await showMap(true);
const other = await context.newPage();
await other.goto(url);
await update();
await other.locator(".pwa-toast .primary").waitFor({ timeout: 10000 });
check("no message covers an open map", (await page.locator(".pwa-toast").count()) === 0);
await showMap(false);
await page.locator(".pwa-toast .primary").waitFor({ timeout: 10000 });
check("the update waits for the player", (await page.locator("#v2-marker").count()) === 0);
await other.evaluate(() => { window.stillHere = true; });
// A scripted click, so the game doesn't start its sound: Playwright keeps a busy service worker open,
// which blocks the switch. Checked by hand in a Chromium without Playwright attached: 2 seconds with sound.
await page.locator(".pwa-toast .primary").dispatchEvent("click");
await page.locator("#v2-marker").waitFor({ state: "attached", timeout: 10000 });
check("accepting the update shows the new version", true);
await other.waitForTimeout(500);
check("a second open tab is not reloaded", await other.evaluate(() => window.stillHere === true));
check("an update downloads only what changed", !requests.some((p) => /\.(mp3|png|woff2)$/.test(p)) && (await page.evaluate(async (u) => Boolean(await caches.match(u)), url + "audio/zz-test.mp3")), requests.filter((p) => /\.(mp3|png|woff2)$/.test(p)).join());

// Without a tap on the button: at the next start, and on the way back from the background in the middle of a map.
await other.close();
const waiting = () => page.waitForFunction(() => navigator.serviceWorker.getRegistration().then((r) => Boolean(r.waiting)));
live = "v3";
await update();
await waiting();
await page.reload();
await page.locator("#v3-marker").waitFor({ state: "attached", timeout: 10000 });
check("the next start brings the new version by itself", true);
live = "v4";
await showMap(true);
await update();
await waiting();
check("a new version leaves an open map alone", (await page.locator("#v4-marker").count()) === 0);
// Only that the page asks for the switch. Playwright can hold up the switch itself, see above;
// in a Chromium without Playwright it takes 1.3 seconds and the map comes back paused.
const asked = await page.evaluate(() => {
  return new Promise((done) => {
    const post = ServiceWorker.prototype.postMessage;
    ServiceWorker.prototype.postMessage = function (m) { if (m.type === "SKIP_WAITING") done(this.state); return post.call(this, { type: "NOTHING" }); };
    const back = setInterval(() => document.dispatchEvent(new Event("visibilitychange")), 300);
    setTimeout(() => { clearInterval(back); done("not asked"); }, 6000);
  });
});
check("coming back to the app asks for the new version", asked === "installed", asked);
const names = await page.evaluate(() => caches.keys());
check("only the current and the waiting version are kept, and other projects' caches", names.length === 3 && names.includes("another-project"), names.join());
check("no page errors", errors.length === 0, errors.join("; "));

// The page about installing on a phone's first visit. The user agents are imitated.
const browser = await chromium.launch();
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ";
const SAFARI = `${IPHONE}Version/26.1 Mobile/15E148 Safari/604.1`;
async function visit(userAgent, hash = "", installed = false) {
  const phone = await browser.newContext({ userAgent, viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, serviceWorkers: "block" });
  if (installed) await phone.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  const tab = await phone.newPage();
  await tab.goto(url + hash);
  await tab.waitForTimeout(2300);
  return { phone, tab, text: () => tab.evaluate(() => document.querySelector(".pwa-welcome")?.innerText ?? "") };
}
{
  const { phone, tab, text } = await visit(SAFARI);
  check("the first visit on an iPhone shows how to install", /Add to Home Screen/.test(await text()), await text());
  await tab.click(".pwa-welcome [data-do=play]");
  await tab.reload();
  await tab.waitForTimeout(2300);
  check("the second visit goes straight to the game", (await text()) === "");
  await phone.close();
}
for (const [name, args, wanted] of [
  ["a browser inside another app is sent to Safari", [`${IPHONE}Mobile/15E148 Instagram 400.0.0`], /Copy link/],
  ["a friend's challenge comes before the install page", [SAFARI, "#level=1-6-easy-K7QX2MP"], /^$/],
  ["the installed app never shows the install page", [SAFARI, "", true], /^$/],
]) {
  const { phone, text } = await visit(...args);
  check(name, wanted.test(await text()), await text());
  await phone.close();
}

// The visitor counter. The live address is imitated and nothing reaches the real counter.
for (const [name, hash, counter] of [
  ["a visit is counted once under the game's path", "", "works"],
  ["a challenge link does not reach the counter", "index.html#level=1-6-easy-K7QX2MP&t=83500", "works"],
  ["the game starts when the counter is blocked", "", "blocked"],
  ["the game starts when the counter never answers", "", "hangs"],
]) {
  const visitor = await browser.newContext({ serviceWorkers: "block" });
  const hits = [], broken = [];
  await visitor.route("**/*", async (route) => {
    const to = new URL(route.request().url());
    if (to.hostname === "example.com") {
      const file = join(tmp, "v1", decodeURIComponent(to.pathname).slice("/hoardoku/".length) || "index.html");
      return existsSync(file) ? route.fulfill({ body: readFileSync(file), contentType: TYPES[extname(file)] ?? "application/octet-stream" }) : route.fulfill({ status: 404 });
    }
    hits.push(to.href);
    if (counter === "hangs") return;
    if (counter === "blocked") return route.abort();
    // Stands in for GoatCounter's script and reports what that would send.
    return to.hostname === "gc.zgo.at"
      ? route.fulfill({ contentType: "text/javascript", body: `new Image().src = document.querySelector("script[data-goatcounter]").dataset.goatcounter + "?p=" + encodeURIComponent(goatcounter.path) + "&r=" + encodeURIComponent(document.referrer)` })
      : route.fulfill({ status: 200, body: "" });
  });
  const tab = await visitor.newPage();
  tab.on("pageerror", (e) => broken.push(e.message));
  await tab.goto("https://example.com/hoardoku/" + hash, { timeout: 15000 });
  await tab.waitForSelector("#sail b:not(:empty)", { state: "attached" });
  await tab.waitForTimeout(500);
  const sent = hits.filter((h) => !h.startsWith("https://gc.zgo.at/"));
  const right = counter === "works"
    ? hits.length === 2 && sent.length === 1 && sent[0].startsWith(JSON.parse(readFileSync(join(here, "app.config.json"), "utf8")).counter) && new URL(sent[0]).searchParams.get("p") === "/hoardoku/" && !sent[0].includes("level")
    : hits.length === 1;
  check(name, right && broken.length === 0, [...hits, ...broken].join(" "));
  await visitor.close();
}
check("test runs on localhost are not counted", !(await page.evaluate(() => "goatcounter" in window)));
await browser.close();

await context.close();
server.close(); server.closeAllConnections();
rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `${failed} failed` : "All passed");
process.exit(failed ? 1 : 0);

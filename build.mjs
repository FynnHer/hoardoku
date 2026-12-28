// Joins the game with the installable shell and writes a ready-to-publish site.
//   node build.mjs [--game <folder>] [--out <folder>]
// Without --game it uses ./game.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? resolve(process.argv[i + 1]) : null;
};
const game = arg("game") ?? join(here, "game");
const out = arg("out") ?? join(here, "dist");
const config = JSON.parse(readFileSync(join(here, "app.config.json"), "utf8"));
if (!existsSync(join(game, "index.html"))) throw new Error(`No index.html in ${game}`);
if (game === out || game.startsWith(out + sep)) throw new Error("The output folder would overwrite the game");
const generated = existsSync(join(out, "sw.js")) && existsSync(join(out, "manifest.webmanifest"));
if (existsSync(out) && readdirSync(out).length && !generated) throw new Error(`${out} is not empty and is not an earlier build`);

// Development files that players don't need.
const SKIP = /^(\..*|node_modules|tests?|tools|scripts|dist|package(-lock)?\.json|.*\.md|.*\.test\.m?js|.*\.map)$/i;
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "pwa"), { recursive: true });
cpSync(game, out, {
  recursive: true,
  filter: (src) => src === game || !relative(game, src).split(sep).some((part) => SKIP.test(part)),
});
cpSync(join(here, "icons"), join(out, "icons"), { recursive: true });
cpSync(join(here, "splash"), join(out, "splash"), { recursive: true });
for (const f of ["pwa.js", "pwa.css", ...(config.counter ? ["count.js"] : [])]) cpSync(join(here, "src", f), join(out, "pwa", f));

const icon = (name, size, purpose) => ({ src: `icons/${name}.png`, sizes: `${size}x${size}`, type: "image/png", purpose });
writeFileSync(
  join(out, "manifest.webmanifest"),
  JSON.stringify(
    {
      // No "id": it would resolve against the domain root, which all your GitHub Pages projects share.
      name: config.name,
      short_name: config.shortName,
      description: config.description,
      lang: config.language,
      start_url: "./",
      scope: "./",
      display: "standalone",
      orientation: "portrait",
      background_color: config.backgroundColor,
      theme_color: config.themeColor,
      categories: ["games", "puzzle"],
      icons: [icon("icon-192", 192, "any"), icon("icon-512", 512, "any"), icon("maskable-192", 192, "maskable"), icon("maskable-512", 512, "maskable")],
    },
    null,
    2,
  ),
);

// iPhones only show a launch screen that matches their exact screen size.
const splash = readdirSync(join(here, "splash")).filter((f) => f.endsWith(".png")).map((f) => {
  const [, w, h, dpr] = /^(\d+)x(\d+)@(\d)\.png$/.exec(f);
  return `  <link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)" href="splash/${f}">`;
}).join("\n");

// Add the tags to the page, replacing any the game already has.
const escape = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
let html = readFileSync(join(out, "index.html"), "utf8")
  .replace(/[ \t]*<link\b[^>]*\brel=["']?(?:manifest|icon|shortcut icon|apple-touch-icon)\b[^>]*>\n?/gi, "")
  .replace(/[ \t]*<meta\b[^>]*\bname=["']?(?:viewport|theme-color|(?:apple-)?mobile-web-app-[a-z-]+)\b[^>]*>\n?/gi, "");
const tags = `
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <link rel="manifest" href="manifest.webmanifest">
  <meta name="theme-color" content="${escape(config.themeColor)}">
  <link rel="icon" type="image/png" sizes="32x32" href="icons/favicon-32.png">
  <link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="apple-mobile-web-app-title" content="${escape(config.shortName)}">
${splash}
  <link rel="stylesheet" href="pwa/pwa.css">
  <script src="pwa/pwa.js"></script>
${config.counter ? `  <script src="pwa/count.js" data-counter="${escape(config.counter)}"></script>\n` : ""}`;
if (!/<\/head>/i.test(html)) throw new Error("index.html needs a </head> tag");
html = html.replace(/<\/head>/i, () => `${tags}</head>`);
// The number of the publishing run, to tell versions apart on a phone
html = html.replace('data-version="test"', `data-version="${escape(process.env.GITHUB_RUN_NUMBER ?? "test")}"`);
writeFileSync(join(out, "index.html"), html);

// List every file with its checksum, so the service worker can store the whole site.
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
// Launch screens are left out: the phone fetches its own one when installing.
const files = walk(out).filter((f) => !relative(out, f).startsWith("splash")).map((f) => {
  const body = readFileSync(f);
  return { path: relative(out, f).split(sep).join("/"), body, integrity: `sha256-${createHash("sha256").update(body).digest("base64")}` };
}).sort((a, b) => (a.path < b.path ? -1 : 1));
const entries = (some) => some.map((f) => [f.path.split("/").map(encodeURIComponent).join("/"), f.integrity]);
const isSound = (f) => /\.(mp3|m4a|ogg|wav)$/i.test(f.path);
const core = entries(files.filter((f) => !isSound(f)));
const extras = entries(files.filter(isSound).sort((a, b) => a.body.length - b.body.length)); // Short effects before music.
const version = createHash("sha256").update(JSON.stringify([core, extras])).digest("hex").slice(0, 12);
writeFileSync(
  join(out, "sw.js"),
  readFileSync(join(here, "src/sw.js"), "utf8").replace("__VERSION__", version).replace("__FILES__", () => JSON.stringify(core, null, 2)).replace("__EXTRAS__", () => JSON.stringify(extras, null, 2)),
);

const warnings = [];
for (const f of files) {
  if (!/\.(html|css|m?js)$/.test(f.path) || f.path.startsWith("pwa/")) continue;
  const text = f.body.toString("utf8");
  if (/(?:src|href)=["']\/(?!\/)|url\(["']?\/(?!\/)|(?:from|import|fetch\()\s*["']\/(?!\/)/.test(text)) warnings.push(`${f.path}: a path starts with "/" and will break under username.github.io/repo/`);
  if (/(?:src=|url\(|@import|from|fetch\()\s*["']?(?:https?:)?\/\/|<link\b[^>]*href=["'](?:https?:)?\/\//i.test(text)) warnings.push(`${f.path}: loads something from another website, which won't work offline`);
}
if (!files.some((f) => /\.(html|m?js)$/.test(f.path) && !f.path.startsWith("pwa/") && f.body.includes("data-pwa-install"))) warnings.push("no element has data-pwa-install, so players won't see an install button");
if (!files.some((f) => /\.(html|css|m?js)$/.test(f.path) && !f.path.startsWith("pwa/") && f.body.includes("safe-area-inset"))) warnings.push("no safe-area-inset spacing found, so the notch may cover part of the page");

const kb = (some) => Math.round(some.reduce((n, f) => n + f.body.length, 0) / 1024);
console.log(`Built ${out}\n  from ${game}\n  version ${version}, ${core.length} files (${kb(files.filter((f) => !isSound(f)))} KB) needed to play offline, ${extras.length} sounds (${kb(files.filter(isSound))} KB) stored afterwards`);
for (const w of warnings) console.warn(`  Warning: ${w}`);

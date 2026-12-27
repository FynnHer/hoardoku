/**
 * Lights the drawings in treasure-art.mjs like solid objects and writes img/finds.webp.
 *   PLAYWRIGHT=/path/to/playwright node tools/bake-treasures.mjs      (needs ImageMagick's convert)
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { KINDS, SPRITES, SPRITE_COLUMNS } from '../js/treasures.js';
import { EXTRAS, drawTreasureArt } from './treasure-art.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const CELL = 300;

const pictures = SPRITES.map((key) => {
  const id = key.slice(0, -1);
  const variant = Number(key.at(-1));
  if (EXTRAS[id]) return `<svg viewBox="0 0 ${EXTRAS[id].box} ${EXTRAS[id].box}"><g stroke-width=".7">${EXTRAS[id].art}</g></svg>`;
  const i = KINDS.findIndex((k) => k.id === id);
  const { length } = KINDS[i].variants;
  return drawTreasureArt(id, length === 3 ? variant : 0, length === 4 ? variant : id === 'eye' ? 3 : i % 4);
});

// Each part of a drawing gets its own rounded relief, lit from the upper left.
const relief = (id, size) => `<filter id="${id}" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB">
  <feGaussianBlur in="SourceAlpha" stdDeviation="${size}" result="wide"/><feGaussianBlur in="SourceAlpha" stdDeviation="${size / 3.4}" result="tight"/>
  <feComposite in="wide" in2="tight" operator="arithmetic" k2=".85" k3=".22" result="height"/>
  <feDiffuseLighting in="height" surfaceScale="${size * 2}" diffuseConstant="1.12" lighting-color="#fff0d8" result="light"><feDistantLight azimuth="235" elevation="55"/></feDiffuseLighting>
  <feComposite in="SourceGraphic" in2="light" operator="arithmetic" k1=".88" k2=".26" result="lit"/>
  <feSpecularLighting in="height" surfaceScale="${size * 1.6}" specularConstant=".75" specularExponent="22" lighting-color="#fff6df" result="shine"><feDistantLight azimuth="235" elevation="46"/></feSpecularLighting>
  <feComposite in="shine" in2="SourceAlpha" operator="in" result="gloss"/>
  <feComposite in="lit" in2="gloss" operator="arithmetic" k2="1" k3=".8" result="all"/><feComposite in="all" in2="SourceAlpha" operator="in"/></filter>`;

const rows = Math.ceil(pictures.length / SPRITE_COLUMNS);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: SPRITE_COLUMNS * CELL, height: rows * CELL } });
await page.setContent(`<style>
  body { margin: 0; display: grid; grid-template-columns: repeat(${SPRITE_COLUMNS}, ${CELL}px); grid-auto-rows: ${CELL}px; }
  div { padding: 21px; } div > svg { display: block; width: 258px; height: 258px; overflow: visible; filter: url(#drop); }
  div > svg > g > *:not(g) { filter: url(#solid); } div > svg > g > g > * { filter: url(#small); }
</style><svg style="position:absolute;width:0;height:0"><defs>${relief('solid', 9)}${relief('small', 5)}
  <filter id="drop" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="4" dy="8" stdDeviation="6" flood-color="#1a0d05" flood-opacity=".5"/></filter>
</defs></svg>${pictures.map((p) => `<div>${p}</div>`).join('')}`);
const sheet = path.join(tmpdir(), 'finds.png');
await page.screenshot({ path: sheet, omitBackground: true });
await browser.close();
execFileSync('convert', [sheet, '-resize', '48%', '-quality', '86', '-define', 'webp:alpha-quality=90', path.resolve(import.meta.dirname, '../img/finds.webp')]);
console.log(`${pictures.length} pictures in ${rows} rows`);

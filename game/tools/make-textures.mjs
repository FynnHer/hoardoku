/**
 * Paints img/wood.jpg and img/parchment.jpg from noise. Both tile seamlessly.
 * Only needed to change them: PLAYWRIGHT=<path> node tools/make-textures.mjs
 */
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const out = path.resolve(import.meta.dirname, '../img');

function paint(kind) {
  const N = 640;
  const hash = (x, y, s) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  // Noise with px by py lattice points across the tile, so the edges match.
  const noise = (u, v, px, py, s) => {
    const x = u * px;
    const y = v * py;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = smooth(x - xi);
    const fy = smooth(y - yi);
    const at = (i, j) => hash((((xi + i) % px) + px) % px, (((yi + j) % py) + py) % py, s);
    const top = at(0, 0) + (at(1, 0) - at(0, 0)) * fx;
    const low = at(0, 1) + (at(1, 1) - at(0, 1)) * fx;
    return top + (low - top) * fy;
  };
  const cloud = (u, v, p, s) =>
    noise(u, v, p, p, s) * 0.5 + noise(u, v, p * 2, p * 2, s + 1) * 0.25 + noise(u, v, p * 4, p * 4, s + 2) * 0.15 + noise(u, v, p * 8, p * 8, s + 3) * 0.1;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(N, N);
  const PLANKS = 5;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      let r, g, b;
      if (kind === 'wood') {
        const plank = Math.floor(v * PLANKS);
        const inside = v * PLANKS - plank;
        const shift = hash(plank, 7, 3);
        const uu = u + shift;
        const bend = cloud(uu, v, 3, 10 + plank) * 0.5;
        const rings = Math.sin((inside * 5 + bend * 7) * 6.283) * 0.5 + 0.5;
        const fibre = noise(uu, v, 14, 320, 20) * 0.6 + noise(uu, v, 40, 640, 30) * 0.4;
        let light = 0.5 + rings * 0.16 + (fibre - 0.5) * 0.5 + (shift - 0.5) * 0.22 + (cloud(u, v, 2, 40) - 0.5) * 0.4;
        const edge = Math.min(inside, 1 - inside) * (N / PLANKS);
        if (edge < 2.2) light *= 0.28;
        else if (edge < 5) light *= 0.8;
        const joint = Math.abs(((uu + plank * 0.37) % 1) - 0.5) * N;
        if (joint < 1.5) light *= 0.3;
        const ny = Math.min(Math.abs(inside - 0.22), Math.abs(inside - 0.78)) * (N / PLANKS);
        const nail = Math.hypot(Math.abs(joint - 13), ny);
        if (nail < 4) light = 0.2 + (nail < 2 ? 0.25 : 0);
        r = 26 + light * 62;
        g = 15 + light * 38;
        b = 10 + light * 23;
      } else {
        const stain = cloud(u, v, 3, 50);
        const fibre = noise(u, v, 200, 60, 60) * 0.5 + noise(u, v, 60, 200, 61) * 0.5;
        const grit = noise(u, v, 320, 320, 62);
        const crease = Math.abs(cloud(u, v, 4, 70) - 0.5);
        let light = 0.9 + (stain - 0.5) * 0.42 + (fibre - 0.5) * 0.12 + (grit - 0.5) * 0.08;
        if (crease < 0.012) light -= 0.07 * (1 - crease / 0.012);
        if (hash(x, y, 63) > 0.9994) light -= 0.25;
        r = 247 * light;
        g = 225 * light ** 1.12;
        b = 180 * light ** 1.35;
      }
      const i = (y * N + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.8);
}

const browser = await chromium.launch();
const page = await browser.newPage();
for (const kind of ['wood', 'parchment']) {
  const url = await page.evaluate(paint, kind);
  await writeFile(`${out}/${kind}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();

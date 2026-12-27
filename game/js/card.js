/** Draws a result as a square picture to share. It shows nothing about where the treasures lie. */
import { SPRITES, SPRITE_COLUMNS } from './treasures.js';

const load = (src) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = reject;
  image.src = new URL(src, import.meta.url);
});

/** lines: { title, subtitle, time, coins, lost, note }. Gives a PNG file. */
export async function drawCard({ title, subtitle, time, coins, lost, note, finds: found = [] }) {
  const [wood, paper, finds] = await Promise.all([
    load('../img/materials/table.jpg'), load('../img/materials/paper.jpg'), load('../img/materials/finds.webp'),
    document.fonts.load('700 100px "Grenze Gotisch"'), document.fonts.load('700 40px "Alegreya Sans"'),
  ]);
  const size = 1080;
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const c = canvas.getContext('2d');
  c.fillStyle = c.createPattern(wood, 'repeat');
  c.fillRect(0, 0, size, size);

  // A sheet of paper with torn edges
  const edge = 78;
  const points = [];
  const side = (at) => { for (let i = 0; i < 40; i++) points.push(at(edge + ((size - 2 * edge) * i) / 40, Math.random() * 11)); };
  side((p, d) => [p, edge + d]);
  side((p, d) => [size - edge - d, p]);
  side((p, d) => [size - p, size - edge - d]);
  side((p, d) => [edge + d, size - p]);
  c.save();
  c.shadowColor = 'rgb(0 0 0 / .7)';
  c.shadowBlur = 40;
  c.shadowOffsetY = 14;
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.fillStyle = '#e9cf98';
  c.fill();
  c.restore();
  c.save();
  c.clip();
  c.drawImage(paper, 0, 0, size, size);
  c.restore();

  const sprite = (name, x, y, s) => {
    const i = SPRITES.indexOf(name);
    const w = finds.width / SPRITE_COLUMNS;
    c.drawImage(finds, (i % SPRITE_COLUMNS) * w, Math.floor(i / SPRITE_COLUMNS) * w, w, w, x - s / 2, y - s / 2, s, s);
  };
  const text = (words, y, font, colour = '#2b170d') => {
    c.font = font;
    c.fillStyle = colour;
    c.textAlign = 'center';
    c.fillText(words, size / 2, y, size - 2 * edge - 80);
  };
  if (found.length) {
    // What this map held, in one or two rows
    const rows = found.length > 7 ? [found.slice(0, Math.ceil(found.length / 2)), found.slice(Math.ceil(found.length / 2))] : [found];
    const s = rows.length > 1 ? 116 : 140;
    rows.forEach((row, r) => row.forEach((name, i) => sprite(name, size / 2 + (i - (row.length - 1) / 2) * (s - 4), 250 + (r - (rows.length - 1) / 2) * (s + 4), s)));
  } else sprite('chest0', size / 2, 240, 290);
  text(title, 465, '700 118px "Grenze Gotisch"');
  text(subtitle, 535, '700 42px "Alegreya Sans"');
  text(time, 720, '800 170px "Alegreya Sans"', '#8e1b25');
  for (let i = 0; i < 3; i++) {
    c.globalAlpha = i < 3 - lost ? 1 : 0.22;
    sprite('coin0', size / 2 + (i - 1) * 110, 810, 96);
  }
  c.globalAlpha = 1;
  text(note, 935, '600 58px "Grenze Gotisch"');
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
  return new File([blob], 'hoardoku.jpg', { type: 'image/jpeg' });
}

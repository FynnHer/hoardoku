/**
 * Paints the map for quick reading: one colour per region with a faint inked
 * texture of its own, soft lines inside a region and wide paper-coloured gaps
 * between regions.
 */

const PAPER = '#f6e6bf';

const mix = (hex, other, share) => {
  const part = (i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - share) + parseInt(other.slice(i, i + 2), 16) * share);
  return `rgb(${part(1)} ${part(3)} ${part(5)})`;
};

const line = (c, ...points) => {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
};
const arc = (c, x, y, r, from = 0, to = Math.PI * 2) => {
  c.beginPath();
  c.arc(x, y, r, from, to);
  c.stroke();
};
const thirds = [1 / 6, 1 / 2, 5 / 6];

/* One texture per colour of the palette, drawn into a field of 1 x 1. They meet at the edges. */
const TEXTURES = [
  (c) => thirds.forEach((y) => line(c, [0, y], [0.25, y - 0.07], [0.5, y], [0.75, y - 0.07], [1, y])), // red: roof tiles
  (c) => [[0.2, 0.25], [0.7, 0.18], [0.45, 0.5], [0.85, 0.6], [0.18, 0.75], [0.6, 0.84]].forEach(([x, y]) => arc(c, x, y, 0.012)), // yellow: sand
  (c) => [0.25, 0.75].forEach((y) => [0.25, 0.75].forEach((x) => arc(c, x, y + 0.1, 0.25, Math.PI, 0))), // dark blue: scales
  (c) => [[0.2, 0.4], [0.65, 0.3], [0.4, 0.8], [0.85, 0.78]].forEach(([x, y]) => [-0.06, 0, 0.06].forEach((d) => line(c, [x, y], [x + d, y - 0.14]))), // green: grass
  (c) => [[0.25, 0.3], [0.75, 0.3], [0.5, 0.75]].forEach(([x, y]) => arc(c, x, y, 0.1)), // pink: coral
  (c) => thirds.forEach((y) => { arc(c, 0.25, y + 0.1, 0.2, Math.PI * 1.2, Math.PI * 1.8); arc(c, 0.75, y + 0.1, 0.2, Math.PI * 1.2, Math.PI * 1.8); }), // light blue: waves
  (c) => [0.2, 0.4, 0.6, 0.8].forEach((x) => line(c, [x, 0], [x + 0.04, 0.35], [x - 0.02, 0.7], [x, 1])), // brown: bark
  (c) => [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].forEach(([x, y]) => line(c, [x - 0.1, y], [x, y - 0.1], [x + 0.1, y], [x, y + 0.1], [x - 0.1, y])), // magenta: diamonds
  (c) => [0, 0.33, 0.66].forEach((d) => line(c, [d, 1], [d + 0.34, 0])), // orange: slanted strokes
  (c) => [[0.3, 0.3], [0.75, 0.7]].forEach(([x, y]) => { line(c, [x, y + 0.16], [x, y - 0.14]); [-0.02, 0.07].forEach((d) => line(c, [x - 0.12, y + d - 0.06], [x, y + d + 0.04], [x + 0.12, y + d - 0.06])); }), // teal: ferns
  (c) => [[0.3, 0.35], [0.7, 0.75]].forEach(([x, y]) => line(c, [x - 0.18, y + 0.1], [x - 0.02, y - 0.15], [x + 0.18, y + 0.1])), // grey: rocks
  (c) => [[0.3, 0.3], [0.7, 0.7]].forEach(([x, y]) => { line(c, [x - 0.1, y], [x + 0.1, y]); line(c, [x, y - 0.1], [x, y + 0.1]); }), // violet: stars
  (c) => thirds.forEach((x) => line(c, [x, 0], [x, 1])), // black: planks
  (c) => thirds.forEach((y) => line(c, [0, y], [1, y])), // olive: furrows
];

const isDark = (hex) => parseInt(hex.slice(1, 3), 16) * 0.3 + parseInt(hex.slice(3, 5), 16) * 0.59 + parseInt(hex.slice(5, 7), 16) * 0.11 < 110;

/** hexOf(g) gives the colour of region g, textureOf(g) the number of its texture. */
export function paintChart(canvas, size, regions, hexOf, textureOf = null) {
  const px = Math.round(Math.max(canvas.clientWidth, 280) * Math.min(devicePixelRatio || 1, 3));
  canvas.width = canvas.height = px;
  const c = canvas.getContext('2d');
  const s = px / size;
  const gap = s * (size > 10 ? 0.045 : 0.035); // each side of a field
  const edge = (i) => Math.round(i * s);

  c.fillStyle = PAPER;
  c.fillRect(0, 0, px, px);

  // Soft bridges first, so fields of one region read as one piece.
  regions.forEach((g, a) => {
    const x = a % size;
    const y = Math.floor(a / size);
    const right = x < size - 1 && regions[a + 1] === g;
    const below = y < size - 1 && regions[a + size] === g;
    c.fillStyle = mix(hexOf(g), PAPER, 0.42);
    if (right) c.fillRect(edge(x + 0.5), edge(y) + gap, s, s - 2 * gap);
    if (below) c.fillRect(edge(x) + gap, edge(y + 0.5), s - 2 * gap, s);
    if (right && below && regions[a + size + 1] === g) c.fillRect(edge(x + 0.5), edge(y + 0.5), s, s);
  });
  regions.forEach((g, a) => {
    c.fillStyle = hexOf(g);
    c.beginPath();
    c.roundRect(edge(a % size) + gap, edge(Math.floor(a / size)) + gap, s - 2 * gap, s - 2 * gap, s * 0.09);
    c.fill();
    if (!textureOf) return;
    // Light from the top left, then the ink.
    c.save();
    c.clip();
    c.translate(edge(a % size), edge(Math.floor(a / size)));
    c.scale(s, s);
    const light = c.createLinearGradient(0, 0, 0.6, 1);
    light.addColorStop(0, 'rgb(255 246 220 / .2)');
    light.addColorStop(0.5, 'rgb(255 246 220 / 0)');
    light.addColorStop(1, 'rgb(40 18 6 / .13)');
    c.fillStyle = light;
    c.fillRect(0, 0, 1, 1);
    c.strokeStyle = isDark(hexOf(g)) ? 'rgb(255 236 200 / .2)' : 'rgb(50 22 8 / .17)';
    c.lineWidth = 0.028;
    c.lineCap = c.lineJoin = 'round';
    TEXTURES[textureOf(g)](c);
    c.restore();
  });
}

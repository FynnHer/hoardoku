/**
 * Paints the map for quick reading: one flat colour per region, soft lines
 * inside a region and wide paper-coloured gaps between regions.
 */

const PAPER = '#f6e6bf';

const mix = (hex, other, share) => {
  const part = (i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - share) + parseInt(other.slice(i, i + 2), 16) * share);
  return `rgb(${part(1)} ${part(3)} ${part(5)})`;
};

/** hexOf(g) gives the colour of region g. */
export function paintChart(canvas, size, regions, hexOf) {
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
  });
}

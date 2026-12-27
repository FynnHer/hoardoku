/**
 * Paints the map for quick reading: one flat colour per region, soft lines inside
 * a region and wide paper-coloured gaps between regions. One scan of paper lies over
 * the whole map, so its grain never repeats from field to field.
 */

const PAPER = '#f6e6bf';

const mix = (hex, other, share) => {
  const part = (i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - share) + parseInt(other.slice(i, i + 2), 16) * share);
  return `rgb(${part(1)} ${part(3)} ${part(5)})`;
};

const grain = new Image();
grain.src = new URL('../img/materials/grain.jpg', import.meta.url).href;

/** hexOf(g) gives the colour of region g. Without textureOf the paper grain is left out, as in performance mode. */
export function paintChart(canvas, size, regions, hexOf, textureOf = null) {
  const px = Math.round(Math.max(canvas.clientWidth, 280) * Math.min(devicePixelRatio || 1, 3));
  canvas.width = canvas.height = px;
  const c = canvas.getContext('2d');
  const s = px / size;
  const inner = s * (size > 10 ? 0.04 : 0.028); // each side of a field, within a region
  const border = s * (size > 10 ? 0.075 : 0.055); // the same between two regions
  const edge = (i) => Math.round(i * s);
  const same = (x, y, g) => x >= 0 && y >= 0 && x < size && y < size && regions[y * size + x] === g;

  c.fillStyle = PAPER;
  c.fillRect(0, 0, px, px);

  regions.forEach((g, a) => {
    const x = a % size;
    const y = Math.floor(a / size);
    // The region as one piece, with its soft lines
    c.fillStyle = mix(hexOf(g), PAPER, 0.42);
    const [l, r, t, b] = [same(x - 1, y, g), same(x + 1, y, g), same(x, y - 1, g), same(x, y + 1, g)].map((is) => (is ? 0 : border));
    c.fillRect(edge(x) + l, edge(y) + t, edge(x + 1) - edge(x) - l - r, edge(y + 1) - edge(y) - t - b);
    // The field itself
    const [fl, fr, ft, fb] = [l, r, t, b].map((gap) => gap || inner);
    c.fillStyle = hexOf(g);
    c.beginPath();
    c.roundRect(edge(x) + fl, edge(y) + ft, edge(x + 1) - edge(x) - fl - fr, edge(y + 1) - edge(y) - ft - fb, s * 0.05);
    c.fill();
  });
  // Where a region turns a corner, its border turns with it.
  c.fillStyle = PAPER;
  regions.forEach((g, a) => {
    const x = a % size;
    const y = Math.floor(a / size);
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
      if (!same(x + dx, y, g) || !same(x, y + dy, g) || same(x + dx, y + dy, g)) continue;
      c.fillRect(dx < 0 ? edge(x) : edge(x + 1) - border, dy < 0 ? edge(y) : edge(y + 1) - border, border, border);
    }
  });
  if (!textureOf) return;
  const lay = () => {
    c.save();
    c.globalCompositeOperation = 'soft-light';
    c.globalAlpha = 0.36;
    c.drawImage(grain, 0, 0, px, px);
    c.restore();
  };
  if (grain.complete && grain.naturalWidth) return lay();
  const drawn = (canvas.painted = {});
  grain.addEventListener('load', () => canvas.painted === drawn && lay(), { once: true });
}

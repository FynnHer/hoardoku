/** Draws the voyage as an old sea chart in brown ink. Everything is computed, so it fits any screen. */
import { ISLANDS, PER_ISLAND } from './voyage.js';

const INK = '#4a2a14';
const RED = '#a31f2b';

/** The same wobble every time: a small fixed random sequence per island. */
function wobble(seed) {
  let a = seed * 9301 + 49297;
  return () => (a = (a * 9301 + 49297) % 233280) / 233280;
}

const f = (n) => n.toFixed(1);

/** A closed, natural looking coast line. */
function coast(cx, cy, r, seed) {
  const next = wobble(seed);
  const waves = Array.from({ length: 5 }, (_, i) => [i + 2, (next() * 0.24) / (i + 1.4), next() * 6.28]);
  const points = Array.from({ length: 46 }, (_, i) => {
    const angle = (i / 46) * Math.PI * 2;
    const reach = r * (1 + waves.reduce((sum, [k, size, shift]) => sum + size * Math.sin(k * angle + shift), 0) + (next() - 0.5) * 0.09);
    return [cx + Math.cos(angle) * reach * 1.18, cy + Math.sin(angle) * reach * 0.82];
  });
  return `M${points.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;
}

/* Little ink drawings, about 20 units wide around 0, 0 */
const PALM = '<path d="M0 8C1 2 1-3-1-8M-1-8c-3-4-7-4-9-1 4-1 6 0 9 1zM-1-8c-2-5 0-8 3-9-1 3-2 5-3 9zM-1-8c3-4 7-3 9 0-4-1-6-1-9 0zM-1-8c-4 0-7 2-7 6 3-3 5-4 7-6zM-1-8c4 1 6 3 6 6-3-2-5-3-6-6z"/>';
const SIGNS = {
  palm: PALM,
  palms: `<g transform="translate(-6 1)">${PALM}</g><g transform="translate(7 3) scale(.8)">${PALM}</g>`,
  cave: '<path d="M-13 8C-12-3-7-9 0-9S12-3 13 8z" fill="none"/><path d="M-5 8c0-7 2-9 5-9s5 2 5 9z"/><path d="M-9 1l3-5M8-2l-3-4" fill="none"/>',
  skull: '<path d="M-8-3c0-6 4-9 8-9s8 3 8 9c0 3-1 5-3 6v5H-5V3c-2-1-3-3-3-6z" fill="none"/><path d="M-5-3a2 2 0 1 0 4 0 2 2 0 1 0-4 0M1-3a2 2 0 1 0 4 0 2 2 0 1 0-4 0M0 0l-1 3h2z"/>',
  fort: '<path d="M-11 8V-5h4v3h3v-3h4v3h3v-3h4v3h3v-3M-11 8h21V-5" fill="none"/><path d="M-2 8V3c0-3 4-3 4 0v5zM4-5v-9l7 3-7 3"/>',
  volcano: '<path d="M-14 9L-4-7l3 2 3-2L13 9" fill="none"/><path d="M-9 7l5-9M-4 8l3-8M4 8L2 0M9 7L4-2" fill="none" stroke-width=".7"/><path d="M-1-9c-3-3 2-4-1-8 5 2 1 5 4 7z"/>',
  lagoon: `<ellipse cx="2" cy="4" rx="9" ry="4" fill="none"/><path d="M-3 4c2-1 3 1 5 0M3 5c2-1 3 1 4 0" fill="none" stroke-width=".7"/><g transform="translate(-9 -2) scale(.75)">${PALM}</g>`,
  deep: '<path d="M-12 9c-1-9 1-15 6-15 4 0 4 5 1 5M0 9c-3-10-2-19 4-19 5 0 4 6 1 5M11 9c0-5-1-9 3-10" fill="none" stroke-width="2.200" stroke-linecap="round"/>',
};

/** An island's sign as a picture for CSS, in one colour. */
export const signUrl = (id, colour) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-18 -20 36 34"><g fill="${colour}" stroke="${colour}" stroke-width="1.1" stroke-linejoin="round" stroke-linecap="round">${SIGNS[id]}</g></svg>`)}")`;

const SHIP = '<path d="M-12 4h24c-2 6-5 8-9 8H-4c-4 0-7-3-8-8z" fill="#4a2a14"/><path d="M-5 4v-17M5 4v-14" stroke-width="1.300"/><path d="M-10-10c5 2 7 2 10 0 1 5 1 8 0 11-3-2-6-2-10 0 2-4 2-7 0-11zM1-8c4 2 6 2 9 0 1 4 1 6 0 9-3-2-6-2-9 0 1-4 1-6 0-9z" fill="#f7ead0"/><path d="M-5-13c3-2 5 1 8-1v-4c-3 2-5-1-8 1z" fill="#a31f2b" stroke="none"/>';

function compassRose(x, y, r) {
  const point = (turn, length, wide) => `<g transform="rotate(${turn})"><path d="M0 ${-length}L${wide} ${-wide}H0z" fill="${INK}"/><path d="M0 ${-length}L${-wide} ${-wide}H0z" fill="#f3dfb0"/></g>`;
  const star = (length, wide, from) => [0, 90, 180, 270].map((t) => point(t + from, length, wide)).join('');
  return `<g transform="translate(${f(x)} ${f(y)})" stroke="${INK}" stroke-width=".7">
    <circle r="${f(r * 0.72)}" fill="none"/><circle r="${f(r * 0.64)}" fill="none" stroke-width=".4"/>
    ${star(r * 0.68, r * 0.15, 45)}${star(r, r * 0.2, 0)}
    <text y="${f(-r - 3)}" text-anchor="middle" stroke="none" fill="${INK}" font-size="${f(r * 0.42)}">N</text></g>`;
}

const SERPENT = '<g fill="#d9bd85"><path d="M-30 6c1-13 13-13 14 0zM-12 6c1-17 16-17 17 0zM9 6c1-14 13-14 14 0z"/><path d="M27 6c-2-12 0-22 8-22 6 0 10 4 9 8l-9 1c-3 2-2 7-1 13z"/><path d="M-33 6c-3-5-7-6-10-5 3 1 4 3 5 5z"/></g><path d="M38-12h.1" stroke-width="2.400" stroke-linecap="round"/><path d="M-48 7c4-2 6 2 10 0s6 2 10 0 6 2 10 0 6 2 10 0 6 2 10 0 6 2 10 0 6 2 10 0 6 2 10 0" fill="none"/>';

/** The kraken rises around a place: arms first, then the head. */
function kraken(x, y, scale) {
  const arms = [
    ['M-34 40C-52 14-58-12-40-26c12-8 24 4 14 13', 0], ['M-14 44C-26 22-40 2-30-22c6-14 22-10 18 2', 0.25],
    ['M16 44c10-22 26-40 16-64-6-13-21-9-17 3', 0.4], ['M36 40c20-22 26-48 8-64-11-9-24 1-15 11', 0.12],
    ['M-52 42c-20-14-34-30-26-46 6-10 18-6 14 4', 0.5], ['M54 42c20-12 34-28 28-44-5-11-18-8-15 3', 0.6],
  ];
  const arm = ([d, wait]) => `<g style="--wait:${wait}s">
    <path pathLength="1" d="${d}" stroke="#2a1020" stroke-width="13"/><path pathLength="1" d="${d}" stroke="#84405f" stroke-width="9.5"/>
    <path pathLength="1" class="shine" d="${d}" stroke="#b76f86" stroke-width="3" transform="translate(-1.5 -1)"/></g>`;
  return `<g class="kraken-art" transform="translate(${f(x)} ${f(y)}) scale(${f(scale)})" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <clipPath id="above-water"><path d="M-130-120H130V46H96q-8-7-16 0t-16 0q-8-7-16 0t-16 0q-8-7-16 0t-16 0q-8-7-16 0t-16 0q-8-7-16 0t-16 0q-8-7-16 0t-16 0H-130z"/></clipPath><g clip-path="url(#above-water)">
    <g class="head"><path d="M-30 52c-4-14-22-30-20-56C-48-32-26-46 0-46s48 14 50 42c2 26-16 42-20 56z" fill="#84405f" stroke="#2a1020" stroke-width="3"/>
      <path d="M-38-10c2-16 14-26 28-28" stroke="#b76f86" stroke-width="4"/><g fill="#5f2a48"><circle cx="16" cy="-30" r="3.5"/><circle cx="26" cy="-20" r="2.5"/><circle cx="6" cy="-36" r="2"/></g>
      ${[-19, 19].map((ex) => `<ellipse cx="${ex}" cy="10" rx="11" ry="12.5" fill="#f3c64f" stroke="#2a1020" stroke-width="2.5"/><ellipse class="pupil" cx="${ex}" cy="10" rx="3" ry="9.5" fill="#1a0a14"/><circle cx="${ex - 4}" cy="4" r="2" fill="#fff8e0"/>`).join('')}
      <path d="M-32-4l22 6M32-4L10 2" stroke="#2a1020" stroke-width="3.5"/></g>
    ${arms.map(arm).join('')}
    </g><path d="M-96 46q8-7 16 0t16 0q8-7 16 0t16 0q8-7 16 0t16 0q8-7 16 0t16 0q8-7 16 0t16 0q8-7 16 0t16 0" stroke="${INK}" stroke-width="2"/><path d="M-70 54q8-7 16 0t16 0M24 54q8-7 16 0t16 0" stroke="${INK}" stroke-width="1.4" opacity=".6"/></g>`;
}

/** voyage: { done, stars }. Returns the markup and where the islands are, for the buttons on top. */
export function drawSeaChart(width, height, voyage, chosen, routes = 0, finale = false) {
  const edge = 13;
  const w = width - 2 * edge;
  const h = height - 2 * edge;
  const unit = Math.min(w / 340, h / 300); // 1 on a common phone
  const spots = ISLANDS.map((i) => ({ ...i, cx: edge + i.x * w, cy: edge + i.y * h, size: 25 * unit * i.r }));
  const here = Math.min(ISLANDS.length - 1, Math.floor(voyage.done / PER_ISLAND));

  const rose = { x: edge + w * 0.86, y: edge + h * 0.46, r: 21 * unit };
  const lines = Array.from({ length: 32 }, (_, i) => {
    const angle = (i / 32) * Math.PI * 2;
    return `M${f(rose.x)} ${f(rose.y)}l${f(Math.cos(angle) * 900)} ${f(Math.sin(angle) * 900)}`;
  }).join('');

  const course = [];
  const legs = spots.slice(1).map((to, i) => {
    const from = spots[i];
    const bend = i % 2 ? 0.16 : -0.16;
    const mx = (from.cx + to.cx) / 2 + (to.cy - from.cy) * bend;
    const my = (from.cy + to.cy) / 2 - (to.cx - from.cx) * bend;
    course.push({ from: [from.cx, from.cy], bend: [mx, my], to: [to.cx, to.cy] });
    const sailed = i < here;
    return `<path d="M${f(from.cx)} ${f(from.cy)}Q${f(mx)} ${f(my)} ${f(to.cx)} ${f(to.cy)}" fill="none" stroke="${sailed ? RED : INK}" stroke-width="${sailed ? 2.2 : 1.4}" stroke-dasharray="${sailed ? '7 5' : '1.500 6'}" stroke-linecap="round" opacity="${sailed ? 0.95 : 0.55}"/>`;
  });

  const islands = spots.map((s, i) => {
    const d = coast(s.cx, s.cy, s.size, i + 3);
    const known = i <= here;
    // Alternating strokes make the water lines that engravers drew around a coast.
    const water = [15, 13.6, 10, 8.8, 5.6, 4.6]
      .map((wide, k) => `<path d="${d}" fill="none" stroke="${k % 2 ? '#e8d09b' : INK}" stroke-width="${f(wide * unit)}" stroke-linejoin="round" opacity="${k % 2 ? 1 : 0.35 + k * 0.1}"/>`)
      .join('');
    const name = `<text x="${f(s.cx)}" y="${f(s.cy + s.size * 0.82 + 19 * unit)}" text-anchor="middle" font-size="${f(Math.max(12.5, 15.5 * unit))}" class="name">${known ? s.name : '?'}</text>`;
    const done = voyage.done >= (i + 1) * PER_ISLAND;
    return `<g style="--i:${i}" class="isle${known ? '' : ' far'}${i === chosen ? ' chosen' : ''}">${water}
      <path d="${d}" fill="${done ? '#d8b56a' : '#efdcae'}" stroke="${INK}" stroke-width="1.300"/>
      <g transform="translate(${f(s.cx)} ${f(s.cy)}) scale(${f(unit * s.r * 1.05)})" fill="${INK}" stroke="${INK}" stroke-width="1.100" stroke-linejoin="round" stroke-linecap="round">${SIGNS[s.sign]}</g>${name}</g>`;
  });

  const at = spots[here];
  const ticks = [];
  for (let x = 0; x < w / 14 - 1; x += 2) ticks.push(`M${f(edge + x * 14)} ${edge - 3.5}h14M${f(edge + x * 14)} ${f(height - edge + 3.5)}h14`);
  for (let y = 0; y < h / 14 - 1; y += 2) ticks.push(`M${edge - 3.5} ${f(edge + y * 14)}v14M${f(width - edge + 3.5)} ${f(edge + y * 14)}v14`);

  let svg = `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">
    <defs><clipPath id="sheet"><rect x="${edge}" y="${edge}" width="${f(w)}" height="${f(h)}"/></clipPath></defs>
    <g clip-path="url(#sheet)"><path d="${lines}" stroke="${INK}" stroke-width=".6" opacity=".22"/>
    <g class="open-sea">${compassRose(rose.x, rose.y, rose.r)}${voyage.done >= ISLANDS.length * PER_ISLAND ? `<text x="${f(rose.x)}" y="${f(rose.y + rose.r + 17 * unit)}" text-anchor="middle" font-size="${f(Math.max(12.5, 15.5 * unit))}" class="name">Open sea</text>` : ''}</g>${legs.join('')}
    ${islands.join('')}
    <g class="serpent" style="transform-origin:${f(edge + w * 0.35)}px ${f(edge + h * 0.385)}px"><g transform="translate(${f(edge + w * 0.35)} ${f(edge + h * 0.385)}) scale(${f(unit * 0.86)})" stroke="${INK}" stroke-width="1.200" stroke-linejoin="round" fill="none">${SERPENT}</g></g></g>
    ${Array.from({ length: Math.min(8, routes) }, (_, i) => {
      // One wax seal around the compass for every route sailed
      const turn = ((i - 3.5) / 8) * Math.PI * 1.25 - Math.PI / 2;
      const [x, y] = [rose.x + Math.cos(turn) * rose.r * 1.75, rose.y + Math.sin(turn) * rose.r * 1.75];
      return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(unit)})"><circle r="6.5" fill="${RED}" stroke="#6d0f1a"/><path d="M0-3.6l1 2.3 2.6.3-1.9 1.7.5 2.5L0 1.9l-2.200 1.3.5-2.5-1.9-1.7 2.6-.3z" fill="#f3c9a0"/></g>`;
    }).join('')}
    <g class="gulls" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linecap="round"><path d="M0 0q4-5 8 0q4-5 8 0M22 9q3-4 6 0q3-4 6 0M9 17q3-4 6 0q3-4 6 0"/></g>
    <rect x="${edge}" y="${edge}" width="${f(w)}" height="${f(h)}" fill="none" stroke="${INK}" stroke-width="1"/>
    <rect x="${edge - 7}" y="${edge - 7}" width="${f(w + 14)}" height="${f(h + 14)}" fill="none" stroke="${INK}" stroke-width="1.400"/>
    <path d="${ticks.join('')}" stroke="${INK}" stroke-width="4" opacity=".75"/>
    <g class="sail-in"><g class="token" transform="translate(${f(at.cx + at.size * 1.25)} ${f(at.cy - at.size * 0.75)}) scale(${f(unit * 1.15)})"><g class="bob" stroke="${INK}" stroke-width="1" stroke-linejoin="round">${SHIP}</g></g></g></svg>`;
  // Behind the ship, in front of everything else
  const rising = finale ? kraken(Math.min(at.cx, width - edge - 125 * unit), at.cy + at.size * 1.6, unit * 1.35) : '';
  svg = svg.replace('<g class="sail-in">', `${rising}<g class="sail-in">`);
  return { svg, rose, spots: spots.map(({ cx, cy, size }) => ({ x: cx, y: cy, r: Math.max(24, size * 1.3) })), legs: course, serpent: { x: edge + w * 0.35, y: edge + h * 0.385 } };
}

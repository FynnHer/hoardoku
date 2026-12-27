/** What stands in Isa Vane's notebook: the tricks, their examples, and the words that explain a finding. No DOM. */
import { nextStep } from './generator.js';
import { describeStep, unitNames } from './hints.js';
import { findings, read, rulesOut, suppose, unitsOf } from './drills.js';

/* par: seconds per map for the third seal. dig: the drill asks for a treasure, not for crosses. */
export const CHAPTERS = [
  { id: 'hands', name: 'Fast hands' },
  {
    id: 'last', drill: true, dig: true, par: 5, name: 'The last field', trick: 'last field',
    idea: 'Every row, column and colour needs a treasure. If only one free field is left in it, dig there.',
    ask: 'One field is certain. Dig it up.',
    tip: 'Faster: after each dig, look at the small colours beside it first. They run out of fields soonest.',
  },
  {
    id: 'bare', drill: true, dig: true, par: 9, name: 'Read, don’t cross',
    idea: 'Crosses cost time. A treasure already rules out its row, column, colour and neighbours, so read them instead.',
    ask: 'No crosses here. Which field is certain? Dig it up.',
    tip: 'Faster: count the free fields of a colour, and move on as soon as you reach two. Ultra hard maps are won this way.',
  },
  {
    id: 'line', drill: true, par: 9, name: 'Flat colours', trick: 'flat colour',
    idea: 'If all free fields of a colour lie in one row, its treasure is in that row, and so nothing else there is.',
    ask: 'A colour fits into one line, or a line into one colour. Cross out what that empties.',
    tip: 'Faster: check the flat colours before anything else. On a new map they are the cheapest crosses you can get.',
  },
  {
    id: 'close', drill: true, par: 10, name: 'Shapes that block', trick: 'shape',
    idea: 'Some fields would block every free field of a colour or line. No treasure can lie there.',
    ask: 'A small group of free fields blocks something nearby. Cross that out.',
    tip: 'Faster: know these four by heart. If only the gold fields are left for a colour, the crossed ones are empty.',
    shapes: true,
  },
  {
    id: 'pair', drill: true, par: 18, name: 'Pairs', trick: 'pair',
    idea: 'Two colours that fit only into the same two rows or columns use both up.',
    ask: 'Two share two. Cross out everything they push aside.',
    tip: 'Faster: count from the edge. Two colours that lie entirely in the outer two rows or columns empty the rest of them.',
  },
  {
    id: 'triple', drill: true, par: 30, name: 'Triples', trick: 'triple',
    idea: 'The same with three: three colours in three columns, or three rows that hold only three colours.',
    ask: 'Three share three. Cross out everything they push aside.',
    tip: 'Faster: start at an edge again, and look both ways. How many colours end within three lines? How many colours do three lines touch?',
  },
  {
    id: 'suppose', drill: true, par: 25, name: 'Suppose', trick: 'suppose',
    idea: 'When nothing else works, suppose a treasure lay somewhere and follow it. If something runs out of fields, it cannot be there.',
    ask: 'One of the two framed fields leads to ruin. Follow them in your head and cross that one out.',
    tip: 'Faster: only test where two fields are left. One of them is wrong, so if it breaks you have found a treasure.',
  },
  {
    id: 'opening', drill: true, dig: true, par: 60, scene: true, name: 'First treasure',
    idea: 'On hard maps, about three of four hard thoughts come before the first treasure. Watch one opening.',
    ask: 'An untouched map. Find the first treasure and dig it up.',
    tip: 'So be patient until the first treasure, and run after it. Always in this order: flat colours, shapes, pairs, triples, suppose.',
  },
  {
    id: 'becalmed', drill: true, dig: true, par: 45, scene: true, name: 'Becalmed',
    idea: 'No wind: everything easy is done, and nothing moves. This is where patience runs out.',
    ask: 'Nothing easy is left. Find the next treasure and dig it up.',
    tip: 'When you are stuck, the easy tricks are used up. Do not check them again: go straight to pairs from the edge.',
  },
  {
    id: 'finish', drill: true, dig: true, par: 15, scene: true, name: 'Last three',
    idea: 'With two treasures left, look where the free rows and columns meet. Only four fields remain.',
    ask: 'Three treasures are left. Dig them all up.',
    tip: 'Do not cross out anything any more. Read the free rows and columns, and dig.',
  },
];

export const HANDS = [
  ['Dig at once.', 'A double tap digs on an empty field. No cross needed first.'],
  ['Swipe.', 'One stroke crosses out a whole row. Start on a cross to erase.'],
  ['Use both thumbs.', 'Each can tap its own half of the map.'],
  ['Let it sweep.', 'Automatic crosses, in Settings, cross out what a treasure rules out.'],
  ['Look at colours first.', 'In 7 of 10 hard maps, the first treasure comes from a colour, not from a row or column.'],
  ['Buy time.', 'A hint costs 20 seconds. Stuck for longer than that? Take it.'],
];

/* n: size, map: colours row by row, at: column of the treasure in each row, t: treasures found, x: crosses, u: the units to look at. */
export const EXAMPLES = {
  last: [
    { n: 6, map: 'eaaaaaeeaabbcaaabdcaddddcfddddcffddd', at: '314052', t: [], x: [0, 6], u: [16] },
    { n: 6, map: 'ccccccccccacbbbeaabdeeafbddfffbbffff', at: '240315', t: [], x: [6, 7, 8, 9, 11], u: [1] },
  ],
  bare: [
    { n: 6, map: 'aaccccaabcddabbbbbbbbbfbbbbbfbeebbbb', at: '350241', t: [3, 11], x: [], u: [12] },
    { n: 6, map: 'eeeebbddbbbbdbbbbbddfbcbddffcaffffaa', at: '130425', t: [1, 9], x: [], u: [2] },
  ],
  line: [
    { n: 6, map: 'dddbbbdddffbdfffeedfffeefffffaffccaa', at: '304152', t: [], x: [], u: [14] },
    { n: 6, map: 'eebccfebbbcfaabbdfaddddfddddffddffff', at: '142035', t: [], x: [], u: [11] },
  ],
  close: [
    { n: 6, map: 'bbffffbbbfffbbbcccbbbdcceeaddceeaacc', at: '415302', t: [], x: [], u: [15] },
    { n: 6, map: 'aaeeeeaaaeeeaaabbbaaaccdfffccdfffddd', at: '205314', t: [], x: [12, 13, 14], u: [2] },
  ],
  pair: [
    { n: 6, map: 'aaafffbbafffbbaaafbeedaacceddaccedda', at: '514203', t: [], x: [14, 25], u: [13, 14] },
    { n: 6, map: 'aabbbbcabbbbccccbbcdffbbddfffeddeeee', at: '053142', t: [], x: [2, 6], u: [0, 1] },
  ],
  triple: [
    { n: 7, map: 'fbbbcccffbccaafffccaaggccaaagccceeegdcceeegddeeee', at: '3146052', t: [], x: [37, 42, 14, 29], u: [17, 19, 20] },
    { n: 7, map: 'eeeeeeaebeeaeaebeaaaaebfccagefffcggefdfffgefddfgg', at: '0613524', t: [], x: [1, 29, 36, 43, 2, 3, 4, 5, 9, 10, 12, 16, 38, 18, 26, 31, 14], u: [0, 1, 2] },
  ],
  suppose: [
    { n: 6, map: 'eedbbbcedbabcedaabccaaafcaaaffccccff', at: '251304', t: [], x: [20, 26, 32, 7, 9, 6, 10, 12, 15, 16, 28, 3, 22], frame: [4, 34], u: [15], r: 4 },
    { n: 6, map: 'bfffffbffffcbbbcfcaaacccaeeccdeeeedd', at: '403152', t: [], x: [28, 25, 24, 27, 21, 22, 23, 10, 16, 13, 7], frame: [4, 34], u: [13], r: 34 },
  ],
  opening: [{ n: 7, map: 'ccggfbbdcggfbbdccgfffdcggaffdcddaffdcdaaeeddddaae', at: '5142036', t: [], x: [] }],
  becalmed: [{ n: 7, map: 'bbbbbbfbbbabffbbaabccbaacddcaaacdccgaaccceggggeee', at: '1625304', t: [], x: [5, 20, 18, 24, 33, 40] }],
  finish: [{ n: 6, map: 'aaaaaaaadaaaeedebbeeeefbeeefffeeccff', at: '024153', t: [29, 33, 19, 16], x: [] }],
};

export const unpack = ({ n, map, at, t, x, frame }) => ({
  size: n,
  regions: [...map].map((c) => c.charCodeAt(0) - 97),
  solution: [...at].map(Number),
  treasures: [...t],
  crosses: [...x],
  ...(frame && { frame }),
});

const capital = (text) => text[0].toUpperCase() + text.slice(1);

/**
 * A finding as pages to turn: { text, area, focus, crosses?, ghosts?, done? }.
 * area stays bright, focus is framed, ghosts are treasures that are only supposed.
 */
export function explain(finding, position, colourName) {
  const { size, regions } = position;
  const { kind, units, targets, remove, place } = finding;
  const known = read(position);
  const all = (list) => regions.flatMap((_, a) => (unitsOf(position, a).some((u) => list.includes(u)) ? [a] : []));
  const free = (list) => [...new Set(list.flatMap((u) => known.units.get(u) ?? []))];
  const { unit, target } = unitNames(finding, size, colourName);
  const last = { text: describeStep(finding, size, colourName), area: [...all([...units, ...targets]), ...remove], focus: remove, crosses: remove, done: true };
  switch (kind) {
    case 'single':
      return [
        { text: `Look at ${unit}. What is still free there?`, area: all(units), focus: [] },
        { ...last, focus: [place], crosses: [] },
      ];
    case 'blocker':
      return [
        { text: `Look at ${unit}. Its treasure lies in one of these fields.`, area: all(units), focus: free(units) },
        { ...last, text: remove.length > 1 ? `A treasure on any of these would block every free field of ${unit}, so they are empty.` : last.text },
      ];
    case 'deadend': {
      const chain = finding.chain ?? suppose(position, remove[0], size).chain;
      const names = (u) => unitNames({ units: [u], targets: [] }, size, colourName).unit;
      return [
        { text: 'Suppose the treasure lay here.', area: all(unitsOf(position, remove[0])), focus: remove, ghosts: remove },
        ...chain.slice(1).map((link, i) => ({
          text: `Then ${names(link.unit)} has only this field left.`,
          area: all([link.unit]), focus: [link.cell], ghosts: chain.slice(0, i + 2).map((c) => c.cell),
        })),
        { text: `Now ${unit} has no free field at all. That cannot be.`, area: all(units), focus: [], ghosts: chain.map((c) => c.cell) },
        { ...last, area: remove, text: 'So the first field was wrong, and it is empty.' },
      ];
    }
    default:
      return [
        { text: `Look at ${unit}. ${units.length > 1 ? 'Their' : 'Its'} free fields are framed.`, area: all(units), focus: free(units) },
        { text: `${units.length > 1 ? 'They all lie' : 'All of them lie'} in ${target}.`, area: all([...units, ...targets]), focus: free(units) },
        { ...last, text: units.length > 1 ? `${capital(unit)} share ${target} between them, one each. Everything else there is empty.` : last.text },
      ];
  }
}

/** The next step from what is known, in the shape of a finding. */
export function nextFinding(position) {
  const { size, regions, treasures, crosses } = position;
  return nextStep(size, regions, treasures, crosses);
}

/** The lesson of a chapter: [{ position, stage }], turned one by one. */
export function lessonOf(chapter, colourNameFor) {
  const pages = [];
  const examples = EXAMPLES[chapter.id];
  examples.forEach((packed, i) => {
    const position = unpack(packed);
    const colourName = colourNameFor(position);
    if (!i) pages.push({ position, stage: { text: chapter.idea, area: [], focus: [] } });
    if (chapter.scene) {
      let now = position;
      for (;;) {
        const step = nextFinding(now);
        const stage = explain(step, now, colourName).at(-1);
        pages.push({ position: now, stage });
        now = { ...now, treasures: [...now.treasures], crosses: [...now.crosses, ...step.remove] };
        if (step.place !== undefined) now.treasures.push(step.place);
        if (step.place !== undefined && (chapter.id !== 'finish' || now.treasures.length === now.size)) break;
      }
      pages.push({ position: now, stage: { text: chapter.tip, area: [], focus: [] } });
      return;
    }
    const kind = { last: 'single', bare: 'single', line: 'confined', close: 'blocker', suppose: 'deadend' }[chapter.id] ?? chapter.id;
    const shown = findings(position, kind).find((f) => f.units.join() === packed.u.join() && (packed.r === undefined || f.remove[0] === packed.r));
    for (const stage of explain(shown, position, colourName)) pages.push({ position, stage });
    if (i === examples.length - 1) pages.push({ position, stage: { text: chapter.tip, area: [], focus: [], shapes: chapter.shapes } });
  });
  return pages;
}

/* The shapes to know by heart, on a 5 by 5 patch. What they block follows from the rules. */
export const SHAPES = [
  ['Two', [11, 12]],
  ['Three', [11, 12, 13]],
  ['Corner', [11, 12, 16]],
  ['Gap', [11, 13]],
].map(([name, cells]) => {
  const patch = { size: 5, regions: Array.from({ length: 25 }, (_, a) => a) };
  return { name, cells, blocked: patch.regions.filter((a) => !cells.includes(a) && cells.every((b) => rulesOut(patch, a, b))) };
});

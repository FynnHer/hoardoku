/** Turns a logic step from the generator into a sentence for the player. */

const list = (items) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

export function describeStep(step, size, colourName) {
  const name = (u) => {
    if (u < size) return `row ${u + 1}`;
    if (u < 2 * size) return `column ${u - size + 1}`;
    return colourName(u - 2 * size);
  };
  const names = (units) => {
    const kind = (u) => Math.floor(u / size);
    if (units.length > 1 && units.every((u) => kind(u) === kind(units[0])) && kind(units[0]) < 2) {
      const word = kind(units[0]) === 0 ? 'rows' : 'columns';
      return `${word} ${list(units.map((u) => (u % size) + 1))}`;
    }
    return list(units.map(name));
  };
  const capital = (text) => text[0].toUpperCase() + text.slice(1);
  const units = names(step.units);
  const targets = names(step.targets);

  switch (step.kind) {
    case 'single':
      return `${capital(units)} has only one free field left. The treasure is there.`;
    case 'confined':
      return `The treasure of ${units} must lie in ${targets}. The rest of ${targets} is empty.`;
    case 'blocker':
      return `A treasure here would block every free field of ${units}, so it is empty.`;
    case 'pair':
    case 'triple':
      return `${capital(units)} share ${targets} between them. Everything else in ${targets} is empty.`;
    default:
      return `Suppose a treasure lay here. Follow it through and ${units} ends up with no free field, so this is empty.`;
  }
}

/** Every cell of the given units, for highlighting. */
export function cellsOfUnits(units, size, regions) {
  return regions.flatMap((g, a) => {
    const row = Math.floor(a / size);
    const col = size + (a % size);
    return units.includes(row) || units.includes(col) || units.includes(2 * size + g) ? [a] : [];
  });
}

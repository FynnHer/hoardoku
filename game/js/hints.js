/** Turns a logic step from the generator into a sentence for the player. */

const list = (items) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

/** The names of a step's units and targets, such as "rows 2 and 3". */
export function unitNames(step, size, colourName) {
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
  return { unit: names(step.units), target: names(step.targets) };
}

export function describeStep(step, size, colourName) {
  const capital = (text) => text[0].toUpperCase() + text.slice(1);
  const { unit: units, target: targets } = unitNames(step, size, colourName);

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

/** The same in a few words, for the first map. */
export function shortStep(step, size, colourName) {
  if (step.kind !== 'confined') return describeStep(step, size, colourName);
  const name = (u) => (u < size ? `row ${u + 1}` : u < 2 * size ? `column ${u - size + 1}` : colourName(u - 2 * size).replace(' region', ''));
  const [unit, target] = [list(step.units.map(name)), list(step.targets.map(name))];
  const text = `${unit.replace('the ', '')} fits only into ${target}, so the rest of ${target} is empty.`;
  return text[0].toUpperCase() + text.slice(1);
}

/** Every cell of the given units, for highlighting. */
export function cellsOfUnits(units, size, regions) {
  return regions.flatMap((g, a) => {
    const row = Math.floor(a / size);
    const col = size + (a % size);
    return units.includes(row) || units.includes(col) || units.includes(2 * size + g) ? [a] : [];
  });
}

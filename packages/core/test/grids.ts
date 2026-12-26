import { cleanClue, numberGrid, puzzleId, type Cell, type Clue, type Puzzle } from '../src';

/** Makes a puzzle from rows such as `CAMP#`. Clues come from `clue`, or are left short and plain. */
export function buildFromRows(rows: string[], clue: (n: number, dir: string, word: string) => string = (n, d) => `Clue ${n} ${d}`, extra: Partial<Puzzle> = {}): Puzzle {
  const width = rows[0]!.length;
  const height = rows.length;
  const letters = rows.join('');
  const { numbers, slots } = numberGrid(width, height, i => letters[i] === '#');
  const cells: Cell[] = [...letters].map((ch, i) => {
    const cell: Cell = { row: Math.floor(i / width), col: i % width, block: ch === '#' };
    if (numbers[i] !== undefined) cell.number = numbers[i];
    if (!cell.block) cell.solution = ch;
    return cell;
  });
  const clues: Clue[] = slots
    .map(s => ({ dir: s.dir, number: s.number, cells: s.cells, text: cleanClue(clue(s.number, s.dir, s.cells.map(i => letters[i]).join(''))) }))
    .sort((a, b) => (a.dir === b.dir ? a.number - b.number : a.dir === 'across' ? -1 : 1));
  return {
    schema: 1,
    id: puzzleId(width, height, cells, clues),
    title: 'Test puzzle',
    author: 'InkCross',
    copyright: '© InkCross',
    notes: '',
    width,
    height,
    cells,
    clues,
    solutionState: 'present',
    origin: { sourceId: 'test' },
    ...extra,
  };
}

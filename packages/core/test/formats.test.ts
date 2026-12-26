import { FormatError, parsePuzzle, puzzleProblems, sniff, unlockPuz, type Puzzle } from '../src';
import { fixture, fixtureNames, open } from './files';
import { latin1 } from './helpers';

const rows = (p: Puzzle) => Array.from({ length: p.height }, (_, r) => p.cells.slice(r * p.width, (r + 1) * p.width).map(c => (c.block ? '#' : c.solution ?? '?')).join(''));
const clue = (p: Puzzle, n: number, dir: string) => p.clues.find(c => c.number === n && c.dir === dir)?.text;
const failure = (run: () => unknown): FormatError => {
  try {
    run();
  } catch (e) {
    if (e instanceof FormatError) return e;
    throw e;
  }
  throw new Error('expected a FormatError');
};

test('every good file opens cleanly and is sound', () => {
  const good = fixtureNames.filter(n => !/^(broken|other)-/.test(n));
  expect(good.length).toBeGreaterThanOrEqual(16);
  for (const name of good) {
    const { puzzle, warnings } = open(name);
    expect([name, puzzleProblems(puzzle)]).toEqual([name, []]);
    expect([name, warnings]).toEqual([name, name === 'stray-bytes.puz' ? ['9 stray bytes before the header'] : []]);
    expect(puzzle.clues.every(c => c.cells.length >= 2 && c.text !== '')).toBe(true);
  }
});

test('a 15×15 puzzle, read in full', () => {
  const { puzzle } = open('fifteen.puz');
  expect(puzzle).toMatchObject({ title: 'First Page', author: 'InkCross', width: 15, height: 15, solutionState: 'present', origin: { sourceId: 'test' } });
  expect(rows(puzzle)).toEqual([
    'TOFU#CARB##AWAY', 'OPEN#ALOE#SLOPE', 'PULL#MEAL#PLOTS', '#SLIDE#DISH####', '###KEROSENE#AND',
    'SIDEBAR#FORESEE', 'TOO#TSAR#WEASEL', 'ODOR##LED##RUDE', 'LIMITS#DIME#MET', 'ENEMIES#CONCEDE',
    'NED#PRESERVE###', '####PART#TYLER#', 'PASTE#MAYA#EYED', 'ASKED#OVER#BREE', 'SKIN##NETS#SELF',
  ]);
  expect(puzzle.clues).toHaveLength(80);
  expect(clue(puzzle, 1, 'across')).toBe('Block of bean curd');
  expect(clue(puzzle, 67, 'down')).toBe('Letters on the number 3 of a phone');
  expect(clue(puzzle, 70, 'across')).toBe('Town with the Prancing Pony inn, in <i>The Lord of the Rings</i>');
});

test('the same puzzle as .puz and as .ipuz has the same identity', () => {
  const a = open('fifteen.puz').puzzle;
  const b = open('fifteen.ipuz').puzzle;
  expect(b.id).toBe(a.id);
  expect(b.date).toBe('2026-10-09');
  expect({ ...b, date: undefined }).toEqual({ ...a, date: undefined });
  expect(open('five.puz').puzzle.id).not.toBe(a.id);
  // A new title or a corrected answer is still the same puzzle, so saved ink stays with it.
  expect(open('no-answers.puz').puzzle.id).toBe(open('five.puz').puzzle.id);
});

test('rebus, circles, shading and notes', () => {
  for (const name of ['rebus.puz', 'rebus.ipuz']) {
    const { puzzle } = open(name);
    expect(puzzle.cells[3]!.solution).toBe('HEART');
    expect(puzzle.cells[12]!.solution).toBe('HEART');
    expect(puzzle.cells.flatMap((c, i) => (c.circled ? [i] : []))).toEqual([6, 8]);
    expect(puzzle.notes).toBe('One word is written\nin a single square.');
    expect(puzzle.cells[7]!.shaded).toBe(name === 'rebus.ipuz' ? true : undefined);
  }
});

test('a locked puzzle shows no answers until the right key is given', () => {
  const file = fixture('locked.puz');
  const { puzzle } = open('locked.puz');
  expect(puzzle.solutionState).toBe('locked');
  expect(puzzle.cells.some(c => c.solution !== undefined)).toBe(false);
  const origin = { sourceId: 'test' };
  for (const key of ['2719', '8172', '', '27181', 'abcd']) expect(unlockPuz(file, key, origin)).toBeNull();
  const opened = unlockPuz(file, '2718', origin)!;
  expect(opened.solutionState).toBe('present');
  expect(rows(opened)).toEqual(rows(open('nine.puz').puzzle));
  expect(unlockPuz(fixture('nine.puz'), '2718', origin)).toBeNull();
});

test('a puzzle published without answers says so', () => {
  const { puzzle } = open('no-answers.puz');
  expect(puzzle.solutionState).toBe('none');
  expect(puzzle.cells.some(c => c.solution !== undefined)).toBe(false);
});

test('text beyond plain English survives', () => {
  const cafe = open('accents.puz').puzzle;
  expect(cafe.title).toBe('Café Ñandú');
  expect(rows(cafe)).toEqual(['CAFÉ', 'A##T', 'NOTÉ']);
  expect(clue(cafe, 2, 'down')).toBe('Årets varmeste tid, på fransk');
  const kot = open('cyrillic.ipuz').puzzle;
  expect(rows(kot)).toEqual(['КОТ', 'И#О', 'ТОК']);
  expect(clue(kot, 1, 'down')).toBe('Самое большое животное (鯨, φάλαινα)');
  const mixed = open('scripts.puz').puzzle;
  expect(mixed.title).toBe('猫と牛 😀');
  expect(clue(mixed, 2, 'down')).toBe('تل صخري');
});

test('a one-row grid has Across words only', () => {
  const { puzzle } = open('one-row.puz');
  expect([puzzle.width, puzzle.height]).toEqual([9, 1]);
  expect(puzzle.clues.map(c => [c.dir, c.number, c.cells])).toEqual([
    ['across', 1, [0, 1, 2, 3, 4]],
    ['across', 2, [6, 7, 8]],
  ]);
});

test('HTML in clues becomes plain text with italics only', () => {
  const { puzzle } = open('html-clues.puz');
  expect(puzzle.title).toBe('Marked Up');
  expect(clue(puzzle, 1, 'across')).toBe("Pet in <i>Alice's Adventures</i> & elsewhere");
  expect(clue(puzzle, 3, 'across')).toBe('<i>Peace</i>’s opposite for Tolstoy');
  expect(clue(puzzle, 1, 'down')).toBe('Is 1 < 2 > 0? Moo');
  expect(clue(puzzle, 2, 'down')).toBe('<i>Rocky hill</i>');
});

test('broken files say what is wrong, in words a solver can use', () => {
  const bad = fixtureNames.filter(n => /^(broken|other)-/.test(n) && n !== 'broken-checksum.puz');
  const said = bad.map(name => {
    const e = failure(() => open(name));
    return `${name}: ${e.code}: ${e.message}`;
  });
  expect(said).toEqual([
    'broken-cut-clue.puz: damaged: This file is cut short: clue 8 of 10 is missing. Try downloading it again.',
    'broken-cut-grid.puz: damaged: This file is cut short: the player grid is missing. Try downloading it again.',
    'broken-cut.ipuz: damaged: This .ipuz file is damaged or cut short. Try downloading it again.',
    'broken-empty.puz: damaged: This file is empty. Try downloading it again.',
    'broken-huge-grid.ipuz: too-large: This grid is 5000×5000. The limit is 50×50.',
    'broken-huge-grid.puz: too-large: This grid is 255×255. The limit is 50×50.',
    'broken-no-size.puz: damaged: This file does not say how big its grid is.',
    'broken-short-row.ipuz: damaged: This .ipuz file has an incomplete grid.',
    'other-barred.ipuz: unsupported: This crossword separates words with bars or splits squares, which cannot be printed yet.',
    'other-jpz.jpz: unsupported: This looks like a .jpz puzzle, which cannot be opened yet. Look for a .puz version.',
    'other-sudoku.ipuz: unsupported: This is an ipuz "sudoku" puzzle. Only ordinary crosswords can be opened.',
    'other-web-page.puz: not-a-puzzle: This is a web page, not a puzzle. The puzzle may not be published yet.',
  ]);
});

test('a wrong checksum is only a warning', () => {
  const { puzzle, warnings } = open('broken-checksum.puz');
  expect(rows(puzzle)).toEqual(rows(open('five.puz').puzzle));
  expect(warnings).toEqual(['the file checksum is wrong']);
});

test('the kind of file is decided by its bytes', () => {
  expect(sniff(latin1('\ufeff'.replace('\ufeff', 'ï»¿') + '  {"version":'))).toBe('ipuz');
  expect(sniff(latin1('ipuz({'))).toBe('ipuz');
  expect(sniff(latin1('PK\u0003\u0004....'))).toBe('jpz');
  expect(sniff(latin1('<html>ACROSS'))).toBe('web-page');
  expect(sniff(latin1('hello'))).toBe('unknown');
  expect(sniff(new Uint8Array())).toBe('empty');
  const big = failure(() => parsePuzzle(new Uint8Array(5 * 1024 * 1024 + 1), { sourceId: 'test' }));
  expect(big.code).toBe('too-large');
});

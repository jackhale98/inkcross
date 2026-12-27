import { checkPuzzle, settle, summarize, type LetterGuess, type Puzzle } from '../src';
import { buildFromRows } from './helpers';

const sure = (letter: string): LetterGuess => ({ candidates: [{ letter, confidence: 0.95 }, { letter: letter === 'Q' ? 'O' : 'Q', confidence: 0.03 }] });
const torn = (a: string, b: string): LetterGuess => ({ candidates: [{ letter: a, confidence: 0.5 }, { letter: b, confidence: 0.45 }] });
const rows = ['CAMP#', 'ALERT', 'RATIO', 'ERROR', '#MORE'];
const puzzle = buildFromRows(rows);
const answers = (p: Puzzle) => new Map(p.cells.flatMap((c, i) => (c.block ? [] : [[i, sure(c.solution![0]!)] as [number, LetterGuess]])));
const run = (p: Puzzle, guesses: Map<number, LetterGuess>, confirmed?: Map<number, string>) =>
  checkPuzzle(p, { written: guesses.keys(), guesses, ...(confirmed ? { confirmed } : {}) });

test('a full and correct grid is complete', () => {
  const r = run(puzzle, answers(puzzle));
  expect(r).toMatchObject({ total: 23, filled: 23, right: 23, complete: true });
  expect(r.verdicts[4]).toBeUndefined();
  expect(summarize(puzzle, r)).toBe('Finished. All 23 squares are right.');
});

test('empty, wrong and unsure squares are told apart', () => {
  const guesses = answers(puzzle);
  guesses.delete(0);
  guesses.set(1, sure('B'));
  guesses.set(2, torn('M', 'N'));
  const r = run(puzzle, guesses);
  expect(r.verdicts.slice(0, 5)).toEqual(['empty', 'wrong', 'unsure', 'right', undefined]);
  expect(summarize(puzzle, r)).toBe('22 of 23 filled. 1 wrong, 1 unsure.');
  expect(r.complete).toBe(false);
});

test('the solution never settles a doubtful reading', () => {
  // M is the answer, and M is the best guess, but not by enough. It must stay unsure.
  const guess = torn('M', 'N');
  expect(settle(guess)).toBeNull();
  expect(run(puzzle, new Map([[2, guess]])).verdicts[2]).toBe('unsure');
  // The same doubtful ink gives the same verdict whatever the answer is.
  const other = buildFromRows(rows.map(r => r.replace(/M/g, 'N')));
  expect(run(other, new Map([[2, guess]])).verdicts[2]).toBe('unsure');
  // And settle() is given nothing it could cheat with.
  expect(settle.length).toBeLessThanOrEqual(2);
});

test('ink that could not be read at all is unsure, not empty', () => {
  const r = checkPuzzle(puzzle, { written: [0, 1], guesses: new Map() });
  expect(r).toMatchObject({ filled: 2, unsure: 2 });
});

test('a rebus takes its first letter or the whole of it', () => {
  const p = buildFromRows(['ABC', 'D#E', 'FGH']);
  p.cells[0]!.solution = 'HEART';
  expect(run(p, new Map([[0, sure('H')]])).verdicts[0]).toBe('right');
  expect(run(p, new Map([[0, sure('T')]])).verdicts[0]).toBe('wrong');
  // Written small, all in one square.
  expect(['HEART', 'HEAT', 'EART'].map(w => run(p, new Map([[0, sure(w)]])).verdicts[0])).toEqual(['right', 'wrong', 'wrong']);
  expect(run(p, new Map([[1, sure('BE')]])).verdicts[1]).toBe('wrong');
  p.cells[2]!.solution = 'R2D2';
  expect(['R', 'RD', 'T'].map(w => run(p, new Map([[2, sure(w)]])).verdicts[2])).toEqual(['right', 'unsure', 'unsure']);
  const typed = (s: string) => checkPuzzle(p, { written: [], guesses: new Map(), confirmed: new Map([[0, s]]) }).verdicts[0];
  expect([typed('heart'), typed('h'), typed('HEAT')]).toEqual(['right', 'right', 'wrong']);
});

test('a confirmed letter outranks the reading', () => {
  const r = checkPuzzle(puzzle, { written: [0], guesses: new Map([[0, sure('G')]]), confirmed: new Map([[0, 'C']]) });
  expect(r.verdicts[0]).toBe('right');
});

test('accents are ignored, and answers that are not letters are never called wrong', () => {
  const p = buildFromRows(['ABC', 'D#E', 'FGH']);
  p.cells[0]!.solution = 'É';
  p.cells[1]!.solution = '7';
  const r = run(p, new Map([[0, sure('E')], [1, sure('T')]]));
  expect(r.verdicts.slice(0, 2)).toEqual(['right', 'unsure']);
  const typed = checkPuzzle(p, { written: [], guesses: new Map(), confirmed: new Map([[1, '7']]) });
  expect(typed.verdicts[1]).toBe('right');
});

test('locked puzzles and puzzles without answers are never judged', () => {
  for (const [state, words] of [['locked', 'locked'], ['none', 'without answers']] as const) {
    const p: Puzzle = { ...puzzle, solutionState: state, cells: puzzle.cells.map(c => ({ row: c.row, col: c.col, block: c.block })) };
    const r = run(p, answers(puzzle));
    expect(r).toMatchObject({ filled: 23, right: 0, wrong: 0, unjudged: 23, complete: false });
    expect(summarize(p, r)).toContain(words);
  }
});

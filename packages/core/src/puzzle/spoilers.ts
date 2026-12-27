import type { Puzzle } from '../model';

const LONG_ENOUGH = 4;

/**
 * Some makers explain every answer in the notes of the file. InkCross prints notes on the page, so notes
 * like that would give the puzzle away. A normal note names at most a few answers.
 */
export function notesGiveAnswers(puzzle: Puzzle): boolean {
  if (!puzzle.notes) return false;
  // Each line on its own, letters only: "AP(PEAR + ANC)E (CAN anag)" holds APPEARANCE.
  const lines = puzzle.notes.split('\n').map(l => l.toUpperCase().replace(/[^\p{L}]/gu, ''));
  const answers = new Set(
    puzzle.clues.map(c => c.cells.map(i => puzzle.cells[i]?.solution ?? '').join('')).filter(a => a.length >= LONG_ENOUGH),
  );
  let told = 0;
  answers.forEach(a => {
    if (lines.some(l => l.includes(a))) told++;
  });
  return told >= 4 && told >= answers.size / 4;
}

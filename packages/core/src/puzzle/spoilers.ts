import type { Puzzle } from '../model';

const LONG_ENOUGH = 4;

const letters = (line: string) => line.toUpperCase().replace(/[^\p{L}]/gu, '');

/** How many answers these lines name, and of how many. Each line on its own, letters only: "AP(PEAR + ANC)E (CAN anag)" holds APPEARANCE. */
function told(puzzle: Puzzle, lines: readonly string[]): { told: number; of: number } {
  const bare = lines.map(letters);
  const answers = new Set(
    puzzle.clues.map(c => c.cells.map(i => puzzle.cells[i]?.solution ?? '').join('')).filter(a => a.length >= LONG_ENOUGH),
  );
  let n = 0;
  answers.forEach(a => {
    if (bare.some(l => l.includes(a))) n++;
  });
  return { told: n, of: answers.size };
}

/**
 * Some makers explain every answer in the notes of the file. InkCross prints notes on the page, so notes
 * like that would give the puzzle away. A normal note names at most a few answers.
 */
export function notesGiveAnswers(puzzle: Puzzle): boolean {
  if (!puzzle.notes) return false;
  const n = told(puzzle, puzzle.notes.split('\n'));
  return n.told >= 4 && n.told >= n.of / 4;
}

/** "Answers below", "Across:" on a line of its own, or "6 WACO (anag)". */
const ANSWERS_START = /^\W*(?:(?:the )?(?:answers?|solutions?|explanations?|parsings?)\b|(?:across|down)\W*$|\d{1,3}[.):]?\s+\S)/i;

/**
 * What stands above the answers. It is often how to solve the puzzle, which nobody can do without. Empty
 * when it is not clear where the answers start.
 */
export function notesBeforeAnswers(puzzle: Puzzle): string {
  const lines = (puzzle.notes ?? '').split('\n');
  const start = lines.findIndex(l => ANSWERS_START.test(l));
  const above = start < 0 ? [] : lines.slice(0, start);
  // An answer or two can be in there by chance, as "ONCE" is in "on certain".
  return told(puzzle, above).told > 2 ? '' : above.join('\n').trim();
}

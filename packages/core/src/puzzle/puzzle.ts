import type { Cell, Clue, Puzzle } from '../model';
import { MAX_GRID_SIDE } from '../formats/errors';
import { utf8Encode } from '../util/bytes';
import { sha256Hex } from '../util/sha256';

/** Stable across titles, dates and sources: only the size, the blocks and the clues count. */
export function puzzleId(width: number, height: number, cells: Cell[], clues: Clue[]): string {
  const parts = [`${width}x${height}`, cells.map(c => (c.block ? '#' : '.')).join('')];
  for (const c of clues) parts.push(`${c.dir}\u0000${c.number}\u0000${c.text}`);
  return sha256Hex(utf8Encode(parts.join('\u0001'))).slice(0, 16);
}

/** Every rule a Puzzle must keep. Empty when it is sound. Parsers run this before handing one over. */
export function puzzleProblems(p: Puzzle): string[] {
  const out: string[] = [];
  const total = p.width * p.height;
  if (!(p.width >= 1 && p.height >= 1 && p.width <= MAX_GRID_SIDE && p.height <= MAX_GRID_SIDE)) out.push('grid size out of range');
  if (p.cells.length !== total) out.push(`expected ${total} cells, found ${p.cells.length}`);
  if (!p.cells.some(c => !c.block)) out.push('no white squares');
  p.cells.forEach((c, i) => {
    if (c.row !== Math.floor(i / p.width) || c.col !== i % p.width) out.push(`cell ${i} is out of place`);
    if (c.block && (c.solution !== undefined || c.number !== undefined)) out.push(`block ${i} has a letter or a number`);
    if (c.solution !== undefined && c.solution.length === 0) out.push(`cell ${i} has an empty solution`);
    if (c.solution !== undefined && p.solutionState !== 'present') out.push(`cell ${i} has a solution in a puzzle without one`);
  });
  for (const clue of p.clues) {
    if (!Number.isInteger(clue.number) || clue.number < 1) out.push(`a clue has the number ${clue.number}`);
    if (clue.cells.some(i => !(i >= 0 && i < total) || p.cells[i]!.block)) out.push(`${clue.number} ${clue.dir} covers a block`);
  }
  return out;
}

/** Upper case, but never longer than it was: 'ß' must not quietly become a rebus. */
export function upper(text: string): string {
  let out = '';
  for (const ch of text) {
    const up = ch.toUpperCase();
    out += up.length === ch.length ? up : ch;
  }
  return out;
}

/** Publishers without answers often fill the solution with one repeated letter. */
export function looksLikePlaceholder(solutions: (string | undefined)[]): boolean {
  const first = solutions.find(s => s !== undefined);
  if (first === undefined) return true;
  return solutions.length >= 9 && (first === 'X' || first === '-' || first === '?') && solutions.every(s => s === undefined || s === first);
}

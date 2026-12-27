/**
 * Compares what was written with the solution.
 *
 * Honest checking: a reading is settled from the ink alone, before the solution is looked at. Nothing
 * in this file feeds the solution back to a recogniser or lets it break a tie.
 */
import type { Cell, Puzzle } from '../model';
import type { LetterGuess } from '../ink/types';

export type Verdict =
  | 'empty'
  | 'right'
  | 'wrong'
  /** Written, but not read with enough confidence. */
  | 'unsure'
  /** Written, but there is no answer to compare with. */
  | 'unjudged';

export interface ReadingRules {
  /** A reading below this confidence is unsure. */
  confidence: number;
  /** So is one whose runner-up is closer than this. */
  lead: number;
}

/** Found by tools/letter-model/evaluate.py: fewer than 1 letter in 100 is read with this confidence and wrong. */
export const DEFAULT_RULES: ReadingRules = { confidence: 0.85, lead: 0 };

/** What the ink says, or null when it is not clear enough. Knows nothing of the solution. */
export function settle(guess: LetterGuess | undefined, rules: ReadingRules = DEFAULT_RULES): string | null {
  const [first, second] = guess?.candidates ?? [];
  if (!first || first.confidence < rules.confidence) return null;
  if (second && first.confidence - second.confidence < rules.lead) return null;
  return first.letter;
}

/** 'É' is written as E. Returns null for answers that no A–Z reading can match, such as digits. */
function plainLetter(ch: string): string | null {
  const base = ch.normalize('NFD')[0]!.toUpperCase();
  return /^[A-Z]$/.test(base) ? base : null;
}

const plain = (text: string) => [...text].map(ch => plainLetter(ch) ?? ch.toUpperCase()).join('');

export interface CheckInput {
  /** Squares that have ink in them. */
  written: Iterable<number>;
  /** From the recogniser. */
  guesses: Map<number, LetterGuess>;
  /** Letters the solver confirmed or typed, which outrank any guess. May be a whole rebus. */
  confirmed?: Map<number, string>;
  rules?: ReadingRules;
}

export interface CheckResult {
  /** By cell index. Blocks are undefined. */
  verdicts: (Verdict | undefined)[];
  /** White squares. */
  total: number;
  filled: number;
  right: number;
  wrong: number;
  unsure: number;
  unjudged: number;
  /** Every square is filled, and every one is right. */
  complete: boolean;
}

function judge(cell: Cell, puzzle: Puzzle, reading: string | null, typed: boolean): Verdict {
  if (puzzle.solutionState !== 'present' || cell.solution === undefined) return 'unjudged';
  const answer = cell.solution;
  if (typed && reading !== null) {
    const said = plain(reading);
    return said === plain(answer) || (answer.length > 1 && said === plain(answer)[0]) ? 'right' : 'wrong';
  }
  // An answer such as "7" cannot come out of an A–Z recogniser, so a reading proves nothing.
  const wanted = plainLetter([...answer][0]!);
  if (wanted === null || reading === null) return 'unsure';
  return reading === wanted ? 'right' : 'wrong';
}

export function checkPuzzle(puzzle: Puzzle, input: CheckInput): CheckResult {
  const written = new Set(input.written);
  const result: CheckResult = { verdicts: [], total: 0, filled: 0, right: 0, wrong: 0, unsure: 0, unjudged: 0, complete: false };
  puzzle.cells.forEach((cell, i) => {
    if (cell.block) {
      result.verdicts.push(undefined);
      return;
    }
    result.total++;
    const typed = input.confirmed?.get(i);
    if (typed === undefined && !written.has(i)) {
      result.verdicts.push('empty');
      return;
    }
    const verdict = judge(cell, puzzle, typed ?? settle(input.guesses.get(i), input.rules), typed !== undefined);
    result.verdicts.push(verdict);
    result.filled++;
    if (verdict !== 'empty') result[verdict]++;
  });
  result.complete = result.total > 0 && result.right === result.total;
  return result;
}

/** One line for the solver. `partly` is for a check of only some squares. */
export function summarize(puzzle: Puzzle, r: CheckResult, partly = false): string {
  if (partly && r.filled === 0) return 'There are no letters in your selection.';
  if (partly && r.filled === r.right) return r.filled === 1 ? 'That letter is right.' : `All ${r.filled} letters are right.`;
  if (r.complete) return `Finished. All ${r.total} squares are right.`;
  const filled = partly ? `${r.filled} ${r.filled === 1 ? 'letter' : 'letters'} checked.` : `${r.filled} of ${r.total} filled.`;
  if (puzzle.solutionState === 'locked') return `${filled} The answers are locked, so letters cannot be checked.`;
  if (puzzle.solutionState === 'none') return `${filled} This puzzle came without answers, so letters cannot be checked.`;
  if (r.filled === 0) return `${filled}`;
  const parts: string[] = [];
  if (r.wrong) parts.push(`${r.wrong} wrong`);
  if (r.unsure) parts.push(`${r.unsure} unsure`);
  if (r.unjudged) parts.push(`${r.unjudged} without an answer to check`);
  return parts.length ? `${filled} ${parts.join(', ')}.` : `${filled} None wrong so far.`;
}

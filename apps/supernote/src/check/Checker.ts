import {
  assignStrokes,
  checkPuzzle,
  entryOfNote,
  isRemovedNote,
  inkKey,
  isDot,
  LETTER_NET,
  LetterReader,
  markPath,
  settle,
  sheetLetter,
  splitReading,
  storedSample,
  summarize,
  toPagePixels,
  type Box,
  type GridGeometry,
  type InkStroke,
  type LibraryEntry,
  type Mark,
} from '@inkcross/core';

import {errorText} from '../host/errors';
import {note, step} from '../host/log';
import {nativeModule} from '../host/native';
import type {PageHost} from '../host/PageHost';
import type {LetterSheet} from '../library/letters';
import type {LibraryApp} from '../library/LibraryApp';

/** One square to go through with the owner. */
export interface Question {
  cell: number;
  why: 'unsure' | 'wrong';
  strokes: InkStroke[];
  /** What it may be, best first. Read from the ink alone. */
  guesses: string[];
}

export interface Review {
  id: string;
  title: string;
  questions: Question[];
}

/** What a check found, before anything is drawn. */
interface Finding {
  marks: Map<number, Mark>;
  message: string;
  review?: Review;
  /** Only once the marks are in place. */
  keep?: () => Promise<void>;
}

interface Ending {
  message: string;
  review?: Review;
}

const NOT_OURS = 'This note has no InkCross puzzle in it. Nothing was changed.';
const DELETED = 'You deleted this puzzle from InkCross, so it cannot check it. Nothing was changed.';
const CHANGED = 'You wrote or turned the page while InkCross was checking, so it marked nothing. Tap Check again.';
const IN_THE_WAY = 'There is writing on the layer called InkCross, which is for its marks. Move that writing to the main layer and tap Check again. Nothing was changed.';
/** Naming more letters than this makes the message too long for the tablet's box. */
const MOST_NAMED = 6;
/** With fewer letters known, the sheet is worth mentioning. */
const FEW_LETTERS = 20;

const readWithKotlin = async (letters: InkStroke[][]) => {
  const flat = letters.map(l => l.map(s => s.points.flatMap(p => [p.x, p.y])));
  const found = await step('read the letters', 60000, () => nativeModule().readLetters(LETTER_NET, flat));
  return found.map(v => v && splitReading(v));
};

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** "C", or "C in the second alphabet" when the letter was written more than once. */
function nameOnSheet(cell: number, written: {cell: number; letter: string}[]): string {
  const letter = sheetLetter(cell);
  const often = written.filter(w => w.letter === letter).length > 1;
  return often ? `${letter} in the ${['first', 'second', 'third'][Math.floor(cell / 26)]} alphabet` : letter;
}

/** The middle of the square, so that a loose lasso does not take in its neighbours. */
function within(box: Box, grid: GridGeometry, cell: number): boolean {
  const x = grid.originX + ((cell % grid.cols) + 0.5) * grid.cell;
  const y = grid.originY + (Math.floor(cell / grid.cols) + 0.5) * grid.cell;
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
}

/**
 * Reads the open page, compares and marks. It never gets hold of anything that could change what the
 * owner wrote: see PageHost. The solution only meets the readings in checkPuzzle, after they are settled.
 */
export class Checker {
  /** Waiting to be gone through on our own screen. */
  review: Review | null = null;
  private busy = false;
  private readonly reader = new LetterReader(readWithKotlin);
  private learnt: unknown = null;

  constructor(private readonly app: LibraryApp, private readonly page: PageHost, private readonly now: () => Date = () => new Date()) {}

  /** `selection` checks only what the lasso holds. */
  async check(selection = false): Promise<void> {
    if (this.busy) {
      await this.page.say('Still checking. Please wait.');
      return;
    }
    this.busy = true;
    const started = Date.now();
    let end: Ending;
    try {
      await this.app.start();
      end = await this.app.inTurn(() => this.look(selection));
    } catch (e) {
      await note(`the check failed: ${errorText(e)}`);
      end = {message: `Check could not finish. Your writing is untouched. ${errorText(e)}`};
    } finally {
      this.page.release();
      this.busy = false;
    }
    await note(`the whole check took ${Date.now() - started} ms`);
    await this.finish(end);
  }

  private async finish({message, review}: Ending): Promise<void> {
    this.review = null;
    const go = await this.page.ask(message, 'Close', review ? 'Go through them' : 'OK');
    if (go && review) {
      this.review = review;
      await this.page.showView();
      this.app.changed();
    }
    await this.app.backUp();
  }

  private async look(selection: boolean): Promise<Ending> {
    const {app, page} = this;
    const at = await page.openPage();
    const box = selection ? await page.takeSelection() : null;
    const sheet = at ? app.letters.sheetAt(at.path) : undefined;
    const entry = at && !sheet ? entryOfNote(app.library, at.path) : undefined;
    if (!at || (!sheet && !entry)) {
      return {message: at && isRemovedNote(app.library, at.path) ? DELETED : NOT_OURS};
    }
    if (!(await app.mayUseFiles())) {
      return {message: 'InkCross may not read this note yet. Open InkCross, tap the puzzle, and choose Always allow. Then tap Check again.'};
    }
    await app.letters.merge();
    const print = sheet ?? entry!.note?.print ?? (await app.findGrid(entry!, at.path));
    if (!print) {
      return {message: 'InkCross no longer knows where the squares of this note are. Print the puzzle again from the library.'};
    }
    const {grid} = print;
    if (at.page !== grid.page) {
      return {message: `The grid is on page ${grid.page + 1}. Turn to it and tap Check again.`};
    }
    if (selection && !box) {
      return {message: 'InkCross could not see what you selected. Tap Check in the toolbar for the whole puzzle.'};
    }

    // Ink that is not saved yet is dropped when the marks are shown. See showMarks for how small that moment is.
    await page.say('Checking. Please keep the pen up for a moment.');
    await page.save();
    const pens = page.penCount();
    const read = await page.read(at.path, at.page);
    if (read.inTheWay) {
      return {message: IN_THE_WAY};
    }
    const {strokes, rescaled} = toPagePixels(read.strokes, print);
    if (rescaled.length) {
      await note(`${rescaled.length} strokes were in digitiser units`);
    }
    const puzzle = entry ? await app.puzzle(entry.id) : null;
    if (entry && !puzzle) {
      return {message: 'The saved puzzle is damaged. Add its file again in InkCross.'};
    }
    const {cells} = assignStrokes(strokes, grid, i => puzzle?.cells[i]?.block === true);
    for (const [cell, ink] of [...cells]) {
      if (isDot(ink, grid) || (box && !within(box, grid, cell))) {
        cells.delete(cell);
      }
    }
    if (this.learnt !== app.letters.known) {
      const {known} = app.letters;
      await this.reader.learn(app.samples());
      this.learnt = known;
    }
    const found = sheet ? await this.learnFrom(sheet, cells) : await this.judge(entry!, puzzle!, cells, box !== null);

    const now = await page.openPage();
    if (now?.path !== at.path || now.page !== at.page) {
      return {message: CHANGED};
    }
    let {message} = found;
    try {
      const paths = [...found.marks].map(([cell, mark]) => markPath(mark, grid, cell));
      if (!(await page.showMarks(at.path, at.page, paths, pens))) {
        return {message: CHANGED};
      }
    } catch (e) {
      await note(`the marks could not be drawn: ${errorText(e)}`);
      message = `${message} The marks could not be drawn: ${errorText(e)}`;
    }
    await found.keep?.();
    return {message, review: found.review};
  }

  private async judge(
    entry: LibraryEntry,
    puzzle: NonNullable<Awaited<ReturnType<LibraryApp['puzzle']>>>,
    cells: Map<number, InkStroke[]>,
    partly: boolean,
  ): Promise<Finding> {
    // A letter the owner confirmed counts for as long as the ink in its square stays the same.
    const confirmed = new Map<number, string>();
    cells.forEach((ink, cell) => {
      const said = entry.confirmed?.[cell];
      if (said?.ink === inkKey(ink)) {
        confirmed.set(cell, said.text);
      }
    });
    const open = [...cells].filter(([cell]) => !confirmed.has(cell)).map(([cellIndex, strokes]) => ({cellIndex, strokes}));
    const guesses = puzzle.solutionState === 'present' ? await this.reader.recognize(open) : new Map();
    const result = checkPuzzle(puzzle, {written: cells.keys(), guesses, confirmed});

    const marks = new Map<number, Mark>();
    const questions: Question[] = [];
    for (const why of ['unsure', 'wrong'] as const) {
      result.verdicts.forEach((verdict, cell) => {
        if (verdict !== why) {
          return;
        }
        marks.set(cell, why);
        if (!confirmed.has(cell)) {
          const letters = (guesses.get(cell)?.candidates ?? []).slice(0, 3).map((c: {letter: string}) => c.letter);
          questions.push({cell, why, strokes: cells.get(cell)!, guesses: letters});
        }
      });
    }
    let message = summarize(puzzle, result, partly);
    if (result.unsure > 4 && this.app.letters.count < FEW_LETTERS) {
      message += ' InkCross reads better once it has seen your letters: open InkCross and tap Teach it.';
    }
    const {total, filled, wrong, unsure, complete} = result;
    return {
      marks,
      message,
      ...(questions.length ? {review: {id: entry.id, title: entry.title, questions}} : {}),
      ...(partly ? {} : {keep: () => this.app.patch(entry.id, {progress: {at: this.now().toISOString(), total, filled, wrong, unsure, done: complete}})}),
    };
  }

  /** Learns the letters on the sheet, except those that look like a slip of the pen. */
  private async learnFrom(sheet: LetterSheet, cells: Map<number, InkStroke[]>): Promise<Finding> {
    const written = [...cells].map(([cell, strokes]) => ({cell, letter: sheetLetter(cell), strokes}));
    if (!written.length) {
      return {marks: new Map(), message: 'The sheet is still empty. Write each letter in its square, then tap Check.'};
    }
    const proof = await this.reader.proof(written);
    // Sure to be another letter, although the owner's other samples of it had their say.
    const odd = written.filter((w, i) => ![null, w.letter].includes(settle(proof[i])));
    const good = written.filter(w => !odd.includes(w));
    const missing = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter(l => !good.some(g => g.letter === l));
    // For the report only. It also counts letters that were read with doubt, and those are learned all the same.
    const right = written.filter((w, i) => proof[i]!.candidates[0]?.letter === w.letter).length;
    await note(`the sheet has ${written.length} letters, ${right} read right by the others, ${odd.length} left out`);

    const parts = [`InkCross learned ${plural(good.length, 'letter', 'letters')} from your writing.`];
    if (odd.length) {
      const one = odd.length === 1;
      parts.push(`It left out ${one ? 'one that looks' : `${odd.length} that look`} like another letter.`);
      if (odd.length <= MOST_NAMED) {
        parts.push(`${odd.map(o => `${nameOnSheet(o.cell, written)} looks like ${settle(proof[written.indexOf(o)])}`).join(', ')}.`);
      }
      parts.push(`${one ? 'Its square has' : 'Their squares have'} a thick frame.`);
    }
    if (missing.length && missing.length < 26) {
      parts.push(`Not learned yet: ${missing.join(', ')}. Write ${missing.length === 1 ? 'it' : 'them'} and tap Check again.`);
    } else if (odd.length && !missing.length) {
      parts.push('You can leave it at that, because InkCross knows every letter from your other squares.');
    }
    return {
      marks: new Map(odd.map(o => [o.cell, 'rewrite'])),
      message: parts.join(' '),
      keep: () => {
        const at = this.now().toISOString();
        return this.app.letters.learn(good.map(g => storedSample(g.letter, g.strokes, sheet.code, at)), sheet.code);
      },
    };
  }

  /** The owner's own word on some squares. Single letters also teach the reader. Then the page is marked anew. */
  async answer(answers: {question: Question; text: string}[]): Promise<void> {
    const {review} = this;
    this.review = null;
    if (review && answers.length) {
      await this.app.inTurn(async () => {
        const at = this.now().toISOString();
        const before = this.app.library.entries.find(e => e.id === review.id)?.confirmed;
        const fresh = Object.fromEntries(answers.map(({question, text}) => [question.cell, {text, ink: inkKey(question.strokes)}]));
        await this.app.patch(review.id, {confirmed: {...before, ...fresh}});
        const letters = answers.filter(a => /^[A-Z]$/.test(a.text));
        await this.app.letters.learn(letters.map(a => storedSample(a.text, a.question.strokes, 'puzzle', at)));
      });
    }
    await this.app.close();
    if (answers.length) {
      await this.check();
    }
  }
}

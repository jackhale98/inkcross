/**
 * Reader for Across Lite `.puz` files. Every read is bounds-checked, because these files come from
 * strangers. Layout described in PLAN.md section 6.
 */
import type { Cell, Clue, Puzzle } from '../model';
import { numberGrid } from '../puzzle/numbering';
import { looksLikePlaceholder, puzzleId, puzzleProblems, upper } from '../puzzle/puzzle';
import { cleanClue, cleanLine, cleanNotes } from '../text/clueText';
import { latin1Decode, utf8Decode } from '../util/bytes';
import { checkGridSize, FormatError, MAX_FILE_BYTES, type ParsedPuzzle, type PuzzleOrigin } from './errors';

const MAGIC = 'ACROSS&DOWN';
const HEADER = 0x34;
const DIAGRAMLESS = 0x0401;

/** Offset of the header, or -1. A few real files carry some bytes in front of it. */
export function findPuzHeader(bytes: Uint8Array): number {
  const last = Math.min(bytes.length - MAGIC.length, 1024);
  for (let at = 2; at <= last; at++) {
    let k = 0;
    while (k < MAGIC.length && bytes[at + k] === MAGIC.charCodeAt(k)) k++;
    if (k === MAGIC.length) return at - 2;
  }
  return -1;
}

class Reader {
  at = 0;
  constructor(readonly bytes: Uint8Array) {}

  take(length: number, what: string): Uint8Array {
    if (this.at + length > this.bytes.length) throw cutShort(what);
    const out = this.bytes.subarray(this.at, this.at + length);
    this.at += length;
    return out;
  }

  /** Up to the next zero byte. Only the very last text in a file may lack its ending. */
  text(what: string): { bytes: Uint8Array; ended: boolean } {
    if (this.at >= this.bytes.length) throw cutShort(what);
    const end = this.bytes.indexOf(0, this.at);
    const stop = end < 0 ? this.bytes.length : end;
    const out = this.bytes.subarray(this.at, stop);
    this.at = end < 0 ? stop : stop + 1;
    return { bytes: out, ended: end >= 0 };
  }

  get left(): number {
    return this.bytes.length - this.at;
  }
}

const cutShort = (what: string) => new FormatError('damaged', `This file is cut short: ${what} is missing. Try downloading it again.`);

const u16 = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8);

export function puzChecksum(bytes: Uint8Array, start = 0): number {
  let sum = start;
  for (let i = 0; i < bytes.length; i++) {
    sum = sum & 1 ? (sum >> 1) + 0x8000 : sum >> 1;
    sum = (sum + bytes[i]!) & 0xffff;
  }
  return sum;
}

export function parsePuz(file: Uint8Array, origin: PuzzleOrigin): ParsedPuzzle {
  if (file.length > MAX_FILE_BYTES) throw new FormatError('too-large', 'This file is larger than 5 MB, which no crossword is.');
  const start = findPuzHeader(file);
  if (start < 0) throw new FormatError('not-a-puzzle', 'This is not a .puz file.');
  const warnings: string[] = [];
  if (start > 0) warnings.push(`${start} stray bytes before the header`);

  const r = new Reader(file.subarray(start));
  const header = r.take(HEADER, 'the header');
  const width = header[0x2c]!;
  const height = header[0x2d]!;
  const clueCount = u16(header, 0x2e);
  const kind = u16(header, 0x30);
  const scrambled = u16(header, 0x32) !== 0;
  checkGridSize(width, height);
  const total = width * height;
  if (clueCount > total * 2) throw new FormatError('damaged', `This file claims ${clueCount} clues for ${total} squares.`);

  const letters = r.take(total, 'the solution grid');
  const state = r.take(total, 'the player grid');

  const version = parseFloat(latin1Decode(header.subarray(0x18, 0x1b)));
  const decode = (bytes: Uint8Array): string => {
    const utf8 = version >= 2 ? utf8Decode(bytes) : null;
    if (version >= 2 && utf8 === null) warnings.push('text is not valid UTF-8, read as Latin-1');
    return utf8 ?? latin1Decode(bytes);
  };

  const texts: { bytes: Uint8Array; ended: boolean }[] = [];
  for (const what of ['the title', 'the author', 'the copyright line']) texts.push(r.text(what));
  for (let i = 0; i < clueCount; i++) texts.push(r.text(`clue ${i + 1} of ${clueCount}`));
  if (r.left > 0) texts.push(r.text('the notes'));
  else warnings.push('no notes field');
  const unfinished = texts.findIndex(t => !t.ended);
  if (unfinished >= 0) {
    if (unfinished < texts.length - 1) throw cutShort('part of the text');
    warnings.push('the last text has no ending');
  }

  const isBlock = (i: number) => letters[i] === 0x2e || (kind === DIAGRAMLESS && letters[i] === 0x3a);
  if (kind === DIAGRAMLESS) warnings.push('diagramless puzzle, printed with its blocks');
  const { numbers, slots } = numberGrid(width, height, isBlock);

  const extras = readSections(r, total, warnings);
  verifyChecksums(header, letters, state, texts, clueCount, version, warnings);

  const rebus = extras.rebus;
  const plain: (string | undefined)[] = [];
  for (let i = 0; i < total; i++) {
    if (isBlock(i)) {
      plain.push(undefined);
      continue;
    }
    const own = upper(latin1Decode(letters.subarray(i, i + 1)));
    plain.push(own === '-' || own.trim() === '' ? undefined : own);
  }
  const white = plain.filter((_, i) => !isBlock(i));
  if (white.length === 0) throw new FormatError('damaged', 'This grid has no white squares.');
  const solutionState: Puzzle['solutionState'] = scrambled ? 'locked' : looksLikePlaceholder(white) ? 'none' : 'present';

  const cells: Cell[] = [];
  for (let i = 0; i < total; i++) {
    const cell: Cell = { row: Math.floor(i / width), col: i % width, block: isBlock(i) };
    if (numbers[i] !== undefined) cell.number = numbers[i];
    if (!cell.block) {
      const solution = rebus?.[i] ?? plain[i];
      if (solutionState === 'present' && solution !== undefined) cell.solution = solution;
      if (extras.circled?.[i]) cell.circled = true;
    }
    cells.push(cell);
  }

  if (slots.length !== clueCount) warnings.push(`the grid has ${slots.length} words but the file has ${clueCount} clues`);
  const clues: Clue[] = slots.map((slot, i) => ({
    dir: slot.dir,
    number: slot.number,
    text: i < clueCount ? cleanClue(decode(texts[3 + i]!.bytes)) : '',
    cells: slot.cells,
  }));
  clues.sort((a, b) => (a.dir === b.dir ? a.number - b.number : a.dir === 'across' ? -1 : 1));

  const notes = texts[3 + clueCount];
  const puzzle: Puzzle = {
    schema: 1,
    id: puzzleId(width, height, cells, clues),
    title: cleanLine(decode(texts[0]!.bytes)),
    author: cleanLine(decode(texts[1]!.bytes)),
    copyright: cleanLine(decode(texts[2]!.bytes)),
    notes: notes ? cleanNotes(decode(notes.bytes)) : '',
    width,
    height,
    cells,
    clues,
    solutionState,
    origin: { ...origin },
  };
  const problems = puzzleProblems(puzzle);
  if (problems.length) throw new FormatError('damaged', `This puzzle does not add up: ${problems[0]}.`);
  return { puzzle, warnings: [...new Set(warnings)] };
}

interface Extras {
  rebus?: (string | undefined)[];
  circled?: boolean[];
}

/** Optional sections after the notes: name, length, checksum, data, zero byte. Unknown ones are skipped. */
function readSections(r: Reader, total: number, warnings: string[]): Extras {
  const found = new Map<string, Uint8Array>();
  while (r.left >= 8) {
    const head = r.take(8, 'a section');
    const name = latin1Decode(head.subarray(0, 4));
    const length = u16(head, 4);
    if (!/^[A-Z0-9]{4}$/.test(name)) {
      warnings.push('unreadable bytes at the end of the file');
      break;
    }
    if (length > r.left) {
      warnings.push(`section ${name} is cut short`);
      break;
    }
    const data = r.take(length, name);
    if (puzChecksum(data) !== u16(head, 6)) warnings.push(`section ${name} has a wrong checksum`);
    if (!found.has(name)) found.set(name, data);
    if (r.left > 0) r.take(1, 'a section ending');
  }

  const out: Extras = {};
  const circles = found.get('GEXT');
  if (circles?.length === total) out.circled = Array.from(circles, b => (b & 0x80) !== 0);
  else if (circles) warnings.push('the circles do not fit the grid');

  const places = found.get('GRBS');
  const table = found.get('RTBL');
  if (places && table && places.length === total) {
    const words = new Map<number, string>();
    for (const entry of latin1Decode(table).split(';')) {
      const m = /^\s*(\d{1,3}):(.{1,40})$/.exec(entry);
      if (m) words.set(Number(m[1]), upper(cleanLine(m[2]!)));
    }
    out.rebus = Array.from(places, b => (b > 0 ? words.get(b - 1) || undefined : undefined));
    if (Array.from(places).some(b => b > 0 && !words.get(b - 1))) warnings.push('a rebus square has no entry in the table');
  } else if (places || table) {
    warnings.push('the rebus table does not fit the grid');
  }
  return out;
}

/** Real files are often slightly wrong here, so this only ever warns. */
function verifyChecksums(
  header: Uint8Array,
  letters: Uint8Array,
  state: Uint8Array,
  texts: { bytes: Uint8Array }[],
  clueCount: number,
  version: number,
  warnings: string[],
): void {
  const cib = puzChecksum(header.subarray(0x2c, 0x34));
  if (cib !== u16(header, 0x0e)) warnings.push('the header checksum is wrong');
  const withEnd = (b: Uint8Array, sum: number) => (b.length ? puzChecksum(Uint8Array.of(0), puzChecksum(b, sum)) : sum);
  const text = (from: number) => {
    let sum = from;
    for (let i = 0; i < 3; i++) sum = withEnd(texts[i]!.bytes, sum);
    for (let i = 0; i < clueCount; i++) sum = puzChecksum(texts[3 + i]!.bytes, sum);
    const notes = texts[3 + clueCount];
    return notes && version >= 1.3 ? withEnd(notes.bytes, sum) : sum;
  };
  if (text(puzChecksum(state, puzChecksum(letters, cib))) !== u16(header, 0)) warnings.push('the file checksum is wrong');
  const parts = [cib, puzChecksum(letters), puzChecksum(state), text(0)];
  const mask = 'ICHEATED';
  const masked = parts.every(
    (sum, i) =>
      header[0x10 + i] === ((sum & 0xff) ^ mask.charCodeAt(i)) && header[0x14 + i] === ((sum >> 8) ^ mask.charCodeAt(i + 4)),
  );
  if (!masked) warnings.push('the masked checksums are wrong');
}

/**
 * Opens a locked puzzle with the four-digit key the solver was given. Returns null when the key is
 * wrong. There is no way here to search for a key, on purpose.
 */
export function unlockPuz(file: Uint8Array, key: string, origin: PuzzleOrigin): Puzzle | null {
  const { puzzle } = parsePuz(file, origin);
  if (puzzle.solutionState !== 'locked' || !/^[0-9]{4}$/.test(key)) return null;
  const bytes = file.subarray(findPuzHeader(file));
  const { width, height, cells } = puzzle;
  const order: number[] = [];
  for (let col = 0; col < width; col++) {
    for (let row = 0; row < height; row++) {
      const i = row * width + col;
      if (!cells[i]!.block) order.push(i);
    }
  }
  const mixed = order.map(i => bytes[HEADER + i]! - 65);
  if (mixed.some(n => n < 0 || n > 25)) return null;
  const letters = unscramble(mixed, Array.from(key, Number));
  if (puzChecksum(Uint8Array.from(letters, n => n + 65)) !== u16(bytes, 0x1e)) return null;
  const open: Cell[] = cells.map(c => ({ ...c }));
  order.forEach((cell, k) => {
    open[cell]!.solution = String.fromCharCode(65 + letters[k]!);
  });
  return { ...puzzle, cells: open, solutionState: 'present' };
}

/**
 * Locking repeats three steps for each key digit: shift each letter by the key, cut the deck at the
 * digit, then riffle the two halves together. This undoes them in reverse.
 */
function unscramble(input: number[], key: number[]): number[] {
  let deck = input;
  const n = deck.length;
  for (const digit of [...key].reverse()) {
    const first = deck.filter((_, i) => i % 2 === 1);
    const second = deck.filter((_, i) => i % 2 === 0);
    deck = [...first, ...second];
    const cut = n - (digit % n);
    deck = [...deck.slice(cut), ...deck.slice(0, cut)];
    deck = deck.map((v, i) => (v - key[i % 4]! + 26) % 26);
  }
  return deck;
}

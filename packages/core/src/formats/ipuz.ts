/** Reader for `.ipuz` crosswords. The file is JSON, sometimes wrapped as `ipuz({...})`. */
import type { Cell, Clue, Dir, Puzzle } from '../model';
import { numberGrid } from '../puzzle/numbering';
import { looksLikePlaceholder, puzzleId, puzzleProblems, upper } from '../puzzle/puzzle';
import { cleanClue, cleanLine, cleanNotes } from '../text/clueText';
import { latin1Decode, utf8Decode } from '../util/bytes';
import { checkGridSize, FormatError, MAX_FILE_BYTES, type ParsedPuzzle, type PuzzleOrigin } from './errors';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const get = (o: JsonObject, key: string): Json | undefined => (Object.prototype.hasOwnProperty.call(o, key) ? o[key] : undefined);
const text = (v: Json | undefined): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

function readJson(file: Uint8Array): JsonObject {
  let source = (utf8Decode(file) ?? latin1Decode(file)).trim();
  if (source.charCodeAt(0) === 0xfeff) source = source.slice(1).trim();
  if (source[0] !== '{') {
    const open = source.indexOf('(');
    const close = source.lastIndexOf(')');
    if (open < 0 || open > 100 || close < open || !/^[\w$.]+\s*$/.test(source.slice(0, open))) {
      throw new FormatError('not-a-puzzle', 'This is not an .ipuz file.');
    }
    source = source.slice(open + 1, close);
  }
  let value: Json;
  try {
    value = JSON.parse(source) as Json;
  } catch {
    throw new FormatError('damaged', 'This .ipuz file is damaged or cut short. Try downloading it again.');
  }
  if (!isObject(value)) throw new FormatError('not-a-puzzle', 'This is not an .ipuz file.');
  return value;
}

/** Plain and cryptic crosswords print the same way. Everything else needs a different page. */
function checkKind(root: JsonObject): void {
  const kinds = get(root, 'kind');
  const names = (Array.isArray(kinds) ? kinds : [kinds ?? null]).map(k => /ipuz\.org\/([^#]+)/.exec(text(k))?.[1]?.replace(/\/$/, '') ?? '');
  if (names.length === 0 || names.every(n => n === '')) throw new FormatError('not-a-puzzle', 'This .ipuz file does not say what kind of puzzle it is.');
  for (const name of names) {
    if (name && name !== 'crossword' && name !== 'crossword/crypticcrossword') {
      const kind = cleanLine(name.split('/').pop() ?? name).slice(0, 40);
      throw new FormatError('unsupported', `This is an ipuz "${kind}" puzzle. Only ordinary crosswords can be opened.`);
    }
  }
}

function rows(v: Json | undefined, width: number, height: number, what: string): Json[][] {
  if (!Array.isArray(v) || v.length < height) throw new FormatError('damaged', `This .ipuz file has an incomplete ${what}.`);
  return v.slice(0, height).map(row => {
    if (!Array.isArray(row) || row.length < width) throw new FormatError('damaged', `This .ipuz file has an incomplete ${what}.`);
    return row.slice(0, width);
  });
}

const WHITE = ['', '0', 'FFFFFF', '#FFFFFF', '#FFF', 'FFF', 'WHITE'];

export function parseIpuz(file: Uint8Array, origin: PuzzleOrigin): ParsedPuzzle {
  if (file.length > MAX_FILE_BYTES) throw new FormatError('too-large', 'This file is larger than 5 MB, which no crossword is.');
  const root = readJson(file);
  checkKind(root);
  const warnings: string[] = [];

  const size = get(root, 'dimensions');
  const width = isObject(size) ? Number(get(size, 'width')) : NaN;
  const height = isObject(size) ? Number(get(size, 'height')) : NaN;
  checkGridSize(width, height);

  const blockMark = text(get(root, 'block')) || '#';
  const emptyMark = get(root, 'empty') === undefined ? '0' : text(get(root, 'empty'));
  const named = get(root, 'styles');
  const styleOf = (v: Json | undefined): JsonObject => {
    if (isObject(v)) return v;
    const known = isObject(named) && typeof v === 'string' ? get(named, v) : undefined;
    return isObject(known) ? known : {};
  };

  const cells: Cell[] = [];
  /** Where each printed number is, as the clues refer to it. */
  const labels = new Map<number, number>();
  rows(get(root, 'puzzle'), width, height, 'grid').forEach((line, row) =>
    line.forEach((entry, col) => {
      const style = isObject(entry) ? styleOf(get(entry, 'style')) : {};
      const value = isObject(entry) ? get(entry, 'cell') ?? null : entry;
      const label = text(value);
      if (get(style, 'barred') !== undefined || get(style, 'divided') !== undefined) {
        throw new FormatError('unsupported', 'This crossword separates words with bars or splits squares, which cannot be printed yet.');
      }
      if (value === null && !isObject(entry)) warnings.push('missing squares are printed as blocks');
      const block = label === blockMark || (value === null && !isObject(entry));
      const cell: Cell = { row, col, block };
      if (!block) {
        const n = label === emptyMark ? NaN : Number(label);
        if (Number.isInteger(n) && n > 0 && !labels.has(n)) labels.set(n, cells.length);
        if (text(get(style, 'shapebg')).toLowerCase() === 'circle') cell.circled = true;
        const color = text(get(style, 'color')).toUpperCase();
        if (get(style, 'highlight') === true || !WHITE.includes(color)) cell.shaded = true;
      }
      cells.push(cell);
    }),
  );
  if (!cells.some(c => !c.block)) throw new FormatError('damaged', 'This grid has no white squares.');

  const { numbers, slots } = numberGrid(width, height, i => cells[i]!.block);
  const ownNumbers = labels.size > 0;
  if (ownNumbers) for (const [n, i] of labels) cells[i]!.number = n;
  else numbers.forEach((n, i) => n !== undefined && (cells[i]!.number = n));
  if (ownNumbers && numbers.some((n, i) => n !== cells[i]!.number)) warnings.push('the grid numbers are unusual, and are kept as the file has them');

  const solutions = readSolutions(root, width, height, blockMark, cells, warnings);
  const white = solutions.filter((_, i) => !cells[i]!.block);
  const solutionState: Puzzle['solutionState'] = looksLikePlaceholder(white) ? 'none' : 'present';
  if (solutionState === 'present') solutions.forEach((s, i) => s !== undefined && (cells[i]!.solution = s));

  const startOf = (n: number): number | undefined => {
    const i = ownNumbers ? labels.get(n) : numbers.indexOf(n);
    return i === -1 ? undefined : i;
  };
  const clues = readClues(root, (dir, n) => slots.find(s => s.dir === dir && s.cells[0] === startOf(n))?.cells, warnings);

  const puzzle: Puzzle = {
    schema: 1,
    id: puzzleId(width, height, cells, clues),
    title: cleanLine(text(get(root, 'title'))),
    author: cleanLine(text(get(root, 'author'))),
    copyright: cleanLine(text(get(root, 'copyright'))),
    notes: cleanNotes(text(get(root, 'notes')) || text(get(root, 'intro'))),
    width,
    height,
    cells,
    clues,
    solutionState,
    origin: { ...origin },
  };
  const date = isoDate(text(get(root, 'date')));
  if (date) puzzle.date = date;
  const problems = puzzleProblems(puzzle);
  if (problems.length) throw new FormatError('damaged', `This puzzle does not add up: ${problems[0]}.`);
  return { puzzle, warnings: [...new Set(warnings)] };
}

function readSolutions(
  root: JsonObject,
  width: number,
  height: number,
  blockMark: string,
  cells: Cell[],
  warnings: string[],
): (string | undefined)[] {
  const grid = get(root, 'solution');
  if (grid === undefined || grid === null) return cells.map(() => undefined);
  const out: (string | undefined)[] = [];
  rows(grid, width, height, 'solution').forEach(line =>
    line.forEach(entry => {
      const cell = cells[out.length]!;
      const value = isObject(entry) ? get(entry, 'value') ?? get(entry, 'cell') ?? null : entry;
      const letters = upper(cleanLine(text(value))).slice(0, 40);
      if (cell.block) {
        if (letters && letters !== blockMark) warnings.push('the solution has letters where the grid has blocks');
        out.push(undefined);
      } else {
        out.push(letters === '' || letters === blockMark || letters === '0' ? undefined : letters);
      }
    }),
  );
  return out;
}

function readClues(root: JsonObject, cellsOf: (dir: Dir, n: number) => number[] | undefined, warnings: string[]): Clue[] {
  const groups = get(root, 'clues');
  const out: Clue[] = [];
  if (!isObject(groups)) throw new FormatError('damaged', 'This .ipuz file has no clues.');
  for (const key of Object.keys(groups)) {
    const name = key.split(':')[0]!.trim().toLowerCase();
    if (name !== 'across' && name !== 'down') {
      warnings.push('clues in other directions are left out');
      continue;
    }
    const list = groups[key];
    if (!Array.isArray(list)) continue;
    for (const entry of list.slice(0, 2500)) {
      const number = Array.isArray(entry) ? entry[0] : isObject(entry) ? get(entry, 'number') : undefined;
      const clue = Array.isArray(entry) ? entry[1] : isObject(entry) ? get(entry, 'clue') : entry;
      const n = parseInt(text(isObject(number) ? get(number, 'number') : number), 10);
      if (!(n >= 1 && n <= 9999)) {
        warnings.push('a clue without a number is left out');
        continue;
      }
      const cells = cellsOf(name, n);
      if (!cells) warnings.push(`${n} ${name} does not match a word in the grid`);
      out.push({ dir: name, number: n, text: cleanClue(text(clue)), cells: cells ? [...cells] : [] });
    }
  }
  if (out.length === 0) throw new FormatError('unsupported', 'This .ipuz file has no Across or Down clues.');
  return out.sort((a, b) => (a.dir === b.dir ? a.number - b.number : a.dir === 'across' ? -1 : 1));
}

/** ipuz writes dates as mm/dd/yyyy. */
function isoDate(raw: string): string | undefined {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw.trim());
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
  const [y, m, d] = us ? [us[3]!, us[1]!, us[2]!] : iso ? [iso[1]!, iso[2]!, iso[3]!] : [];
  if (!y || !m || !d || Number(m) < 1 || Number(m) > 12 || Number(d) < 1 || Number(d) > 31) return undefined;
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

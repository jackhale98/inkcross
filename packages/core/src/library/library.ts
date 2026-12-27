/**
 * What the app remembers about its puzzles. Kept as one small JSON file, with each puzzle in a file of
 * its own. Nothing here touches a disk.
 */
import type { GridGeometry } from '../layout/drawList';
import type { LayoutStyle } from '../layout/layout';
import type { Puzzle } from '../model';
import { puzzleProblems } from '../puzzle/puzzle';

export const LIBRARY_SCHEMA = 1;

/** Where a puzzle was printed. */
export interface NoteRef {
  path: string;
  printedAt: string;
  openedAt: string;
  /** Missing when the note was found again without its record. */
  print?: { pages: number; width: number; height: number; style: LayoutStyle; grid: GridGeometry };
}

export interface LibraryEntry {
  id: string;
  title: string;
  author: string;
  width: number;
  height: number;
  /** One character a square, '#' for a block. For the small picture in the list. */
  blocks: string;
  date?: string;
  sourceId: string;
  addedAt: string;
  note?: NoteRef;
  /** How the last Check went. */
  progress?: Progress;
  /** What the solver said a square holds, by square. */
  confirmed?: Record<string, Confirmed>;
}

export interface Progress {
  at: string;
  total: number;
  filled: number;
  wrong: number;
  unsure: number;
  /** Every square was right. */
  done: boolean;
}

export interface Confirmed {
  text: string;
  /** From `inkKey`. When the ink changes, this no longer counts. */
  ink: string;
}

/** A puzzle file that has been read before, so that it is not read again. */
export interface SeenFile {
  size: number;
  modified: number;
}

export interface Library {
  schema: typeof LIBRARY_SCHEMA;
  entries: LibraryEntry[];
  /** By full path. */
  seen: Record<string, SeenFile>;
}

export class LibraryError extends Error {
  constructor(
    readonly code: 'damaged' | 'newer',
    message: string,
  ) {
    super(message);
    this.name = 'LibraryError';
  }
}

export const emptyLibrary = (): Library => ({ schema: LIBRARY_SCHEMA, entries: [], seen: {} });

export function entryOf(puzzle: Puzzle, addedAt: string): LibraryEntry {
  return {
    id: puzzle.id,
    title: puzzle.title || 'Untitled',
    author: puzzle.author,
    width: puzzle.width,
    height: puzzle.height,
    blocks: puzzle.cells.map(c => (c.block ? '#' : '.')).join(''),
    ...(puzzle.date ? { date: puzzle.date } : {}),
    sourceId: puzzle.origin.sourceId,
    addedAt,
  };
}

export const findEntry = (library: Library, id: string): LibraryEntry | undefined => library.entries.find(e => e.id === id);

/** The same puzzle from another file changes nothing, so its note is never lost. */
export function addEntry(library: Library, entry: LibraryEntry): Library {
  return findEntry(library, entry.id) ? library : { ...library, entries: [...library.entries, entry] };
}

export function patchEntry(library: Library, id: string, patch: Partial<LibraryEntry>): Library {
  return { ...library, entries: library.entries.map(e => (e.id === id ? { ...e, ...patch } : e)) };
}

/** A new note is empty, so what was known about the ink in the old one goes. */
export function setNote(library: Library, id: string, note: NoteRef): Library {
  const fresh = findEntry(library, id)?.note?.printedAt !== note.printedAt;
  return patchEntry(library, id, fresh ? { note, progress: undefined, confirmed: undefined } : { note });
}

/** The puzzle this note belongs to, by its path or by the code in its name. */
export function entryOfNote(library: Library, path: string): LibraryEntry | undefined {
  const code = codeInName(path.slice(path.lastIndexOf('/') + 1));
  return library.entries.find(e => e.note?.path === path) ?? (code ? library.entries.find(e => noteCode(library, e.id) === code) : undefined);
}

/** Puzzles in progress first, the last one opened on top. Then the rest, newest first. */
export function listed(library: Library): LibraryEntry[] {
  const newest = (e: LibraryEntry) => e.date ?? e.addedAt.slice(0, 10);
  const later = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);
  return [...library.entries].sort((a, b) => {
    if (a.note && b.note) return later(a.note.openedAt, b.note.openedAt);
    if (a.note || b.note) return a.note ? -1 : 1;
    return later(newest(a), newest(b)) || later(a.addedAt, b.addedAt) || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0);
  });
}

// ---------- Names of notes ----------

const CODE = /xw-([0-9a-f]{6,16})/;

/** The short code in a note's name that ties it to its puzzle, however the note is moved or renamed. */
export function noteCode(library: Library, id: string): string {
  let length = 6;
  while (length < id.length && library.entries.some(e => e.id !== id && e.id.startsWith(id.slice(0, length)))) length += 2;
  return `xw-${id.slice(0, length)}`;
}

export const codeInName = (name: string): string | undefined => CODE.exec(name)?.[0];

/** Control characters and odd spaces, most punctuation beyond ASCII, symbols, and half characters. */
const UNFIT: readonly [from: number, to: number][] = [[0x00, 0x1f], [0x7f, 0xa0], [0x2000, 0x2018], [0x201a, 0x2bff], [0xfe00, 0xffff]];

/** Letters of any alphabet stay. Signs that mean something in a path go, and so do emoji. */
function unfit(ch: string): boolean {
  const code = ch.codePointAt(0)!;
  return code > 0xffff || '\\/:*?"<>|[]{}#%$^~`=;@'.includes(ch) || UNFIT.some(([from, to]) => code >= from && code <= to);
}

/** For example "2026-12-26 Lunch Break [xw-7f3a2c]". Only what every file system accepts. */
export function noteName(entry: LibraryEntry, code: string): string {
  const title = [...entry.title.normalize('NFC')]
    .map(ch => (unfit(ch) ? ' ' : ch))
    .slice(0, 48)
    .join('')
    .replace(/\s+/g, ' ')
    .replace(/^[ .]+|[ .]+$/g, '');
  return [entry.date, title || 'Crossword', `[${code}]`].filter(Boolean).join(' ');
}

// ---------- Reading what was saved ----------

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string';
const isWhole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isSide = (v: unknown): v is number => isWhole(v) && v >= 1 && v <= 50;

/** Each step turns one schema into the next. `MIGRATIONS[1]` will turn schema 1 into 2. */
export type Migrations = Record<number, (old: Loose) => Loose>;
export const MIGRATIONS: Migrations = {};

/** Brings saved data up to date. Data from a newer app is refused, never guessed at. */
export function migrate(data: Loose, steps: Migrations = MIGRATIONS, target: number = LIBRARY_SCHEMA): Loose {
  let at = data;
  if (!isWhole(at.schema) || at.schema < 1) throw new LibraryError('damaged', 'The saved library has no version.');
  if (at.schema > target) {
    throw new LibraryError('newer', 'This library was saved by a newer version of InkCross. Install the newest version to open it.');
  }
  while (at.schema !== target) {
    const from = at.schema as number;
    const step = steps[from];
    if (!step) throw new LibraryError('damaged', `The saved library cannot be brought up to date from version ${from}.`);
    at = { ...step(at), schema: from + 1 };
  }
  return at;
}

function readNote(v: unknown): NoteRef | undefined {
  if (!isObject(v) || !isText(v.path) || !isText(v.printedAt)) return undefined;
  const note: NoteRef = { path: v.path, printedAt: v.printedAt, openedAt: isText(v.openedAt) ? v.openedAt : v.printedAt };
  const p = v.print;
  if (isObject(p) && isObject(p.grid) && isWhole(p.pages) && isWhole(p.width) && isWhole(p.height) && isText(p.style)) {
    const g = p.grid;
    if ([g.page, g.originX, g.originY, g.cell, g.rows, g.cols].every(n => typeof n === 'number' && Number.isFinite(n))) {
      note.print = { pages: p.pages, width: p.width, height: p.height, style: p.style as LayoutStyle, grid: g as unknown as GridGeometry };
    }
  }
  return note;
}

function readProgress(v: unknown): Progress | undefined {
  if (!isObject(v) || !isText(v.at) || ![v.total, v.filled, v.wrong, v.unsure].every(isWhole)) return undefined;
  return { at: v.at, total: v.total as number, filled: v.filled as number, wrong: v.wrong as number, unsure: v.unsure as number, done: v.done === true };
}

function readConfirmed(v: unknown): Record<string, Confirmed> | undefined {
  if (!isObject(v)) return undefined;
  const sound = Object.entries(v).filter(([cell, c]) => /^\d{1,4}$/.test(cell) && isObject(c) && isText(c.text) && c.text !== '' && isText(c.ink));
  return sound.length ? (Object.fromEntries(sound) as unknown as Record<string, Confirmed>) : undefined;
}

function readEntry(v: unknown): LibraryEntry | undefined {
  if (!isObject(v) || !isText(v.id) || !/^[0-9a-f]{16}$/.test(v.id) || !isSide(v.width) || !isSide(v.height)) return undefined;
  const blank = '.'.repeat(v.width * v.height);
  const entry: LibraryEntry = {
    id: v.id,
    title: isText(v.title) && v.title ? v.title : 'Untitled',
    author: isText(v.author) ? v.author : '',
    width: v.width,
    height: v.height,
    blocks: isText(v.blocks) && v.blocks.length === blank.length ? v.blocks : blank,
    sourceId: isText(v.sourceId) ? v.sourceId : 'file',
    addedAt: isText(v.addedAt) ? v.addedAt : '',
  };
  if (isText(v.date) && /^\d{4}-\d\d-\d\d$/.test(v.date)) entry.date = v.date;
  const note = readNote(v.note);
  if (note) entry.note = note;
  const progress = readProgress(v.progress);
  if (progress) entry.progress = progress;
  const confirmed = readConfirmed(v.confirmed);
  if (confirmed) entry.confirmed = confirmed;
  return entry;
}

/** One bad entry is dropped rather than losing the rest. */
export function readLibrary(text: string): Library {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!isObject(data)) throw new LibraryError('damaged', 'The saved library cannot be read.');
  const now = migrate(data);
  if (!Array.isArray(now.entries)) throw new LibraryError('damaged', 'The saved library has no list of puzzles.');
  let library = emptyLibrary();
  for (const v of now.entries) {
    const entry = readEntry(v);
    if (entry) library = addEntry(library, entry);
  }
  if (isObject(now.seen)) {
    for (const [path, v] of Object.entries(now.seen)) {
      if (isObject(v) && typeof v.size === 'number' && typeof v.modified === 'number') library.seen[path] = { size: v.size, modified: v.modified };
    }
  }
  return library;
}

/** A saved puzzle, or null if the file is not a sound one. */
export function readPuzzle(text: string): Puzzle | null {
  try {
    const p = JSON.parse(text) as Puzzle;
    if (!isObject(p) || p.schema !== 1 || !isText(p.id)) return null;
    if (![p.title, p.author, p.copyright, p.notes].every(isText)) return null;
    if (!isObject(p.origin) || !Array.isArray(p.cells) || !Array.isArray(p.clues)) return null;
    if (!p.clues.every(c => isText(c.text) && Array.isArray(c.cells) && (c.dir === 'across' || c.dir === 'down'))) return null;
    return puzzleProblems(p).length === 0 ? p : null;
  } catch {
    return null;
  }
}

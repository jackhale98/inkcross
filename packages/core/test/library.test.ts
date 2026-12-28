import {
  addEntry, codeInName, emptyLibrary, entryOf, findEntry, isRemovedNote, listed, LIBRARY_SCHEMA, migrate, noteCode, noteName, readLibrary, readPuzzle,
  removeEntry, setNote, wasRemoved,
  type Library, type LibraryEntry, type NoteRef,
} from '../src';
import { fixtureNames, open } from './files';

const entry = (id: string, more: Partial<LibraryEntry> = {}): LibraryEntry => ({
  id: id.padEnd(16, '0'), title: id, author: '', width: 5, height: 5, blocks: '.'.repeat(25), sourceId: 'file', addedAt: '2026-12-27T10:00:00.000Z', ...more,
});
const note = (openedAt: string): NoteRef => ({
  path: '/n/a.note', printedAt: '2026-12-27T10:00:00.000Z', openedAt,
  print: { pages: 1, width: 1404, height: 1872, style: 'one-page', grid: { page: 0, originX: 32, originY: 146, cell: 65, rows: 15, cols: 15 } },
});
const of = (...entries: LibraryEntry[]): Library => entries.reduce(addEntry, emptyLibrary());

test('a library comes back exactly as it was saved', () => {
  const library = setNote(of(entryOf(open('fifteen.puz').puzzle, '2026-12-27T10:00:00.000Z'), entry('b', { date: '2026-12-26' })), entry('b').id, note('x'));
  library.seen['/Document/a.puz'] = { size: 10, modified: 5, id: entry('a').id };
  expect(readLibrary(JSON.stringify(library))).toEqual(library);
});

test('adding the same puzzle again keeps its note', () => {
  const library = setNote(of(entry('a')), entry('a').id, note('x'));
  expect(addEntry(library, entry('a', { title: 'other title' }))).toBe(library);
});

test('a deleted puzzle is remembered, until it is added again', () => {
  const [a, b] = [entry('a'), entry('b')];
  const without = removeEntry(of(a, b), a.id);
  expect([without.entries, without.removed]).toEqual([[b], [a.id]]);
  expect(removeEntry(without, a.id)).toBe(without);
  expect([wasRemoved(without, a.id), wasRemoved(without, b.id)]).toEqual([true, false]);
  expect(['/x/A [xw-a00000].note', '/x/B [xw-b00000].note', '/x/Shopping.note'].map(p => isRemovedNote(without, p))).toEqual([true, false, false]);
  expect(readLibrary(JSON.stringify(without))).toEqual(without);
  expect(addEntry(without, a)).toMatchObject({ entries: [b, a], removed: [] });
  // What is in the list was not deleted, whatever a file says.
  expect(readLibrary(JSON.stringify({ schema: 1, entries: [a], removed: [a.id, b.id, b.id, '../x', 7] })).removed).toEqual([b.id]);
});

test('puzzles in progress come first, then the newest', () => {
  const library = of(
    entry('a', { date: '2026-12-20' }),
    entry('b', { date: '2026-12-25' }),
    entry('c', { note: note('2026-12-21') }),
    entry('d', { note: note('2026-12-26') }),
    entry('e'),
  );
  expect(listed(library).map(e => e.title)).toEqual(['d', 'c', 'e', 'b', 'a']);
});

test('note names carry a code, and are safe on any file system', () => {
  const a = entry('7f3a2c', { title: 'Lunch: Break / “Two”?\n', date: '2026-12-26' });
  expect(noteName(a, noteCode(of(a), a.id))).toBe('2026-12-26 Lunch Break Two [xw-7f3a2c]');
  expect(noteName(entry('a', { title: '../../etc' }), 'xw-aaaaaa')).toBe('etc [xw-aaaaaa]');
  expect(noteName(entry('a', { title: '???' }), 'xw-aaaaaa')).toBe('Crossword [xw-aaaaaa]');
  expect(noteName(entry('a', { title: 'Ünïcode Ødd 日本' }), 'xw-aaaaaa')).toBe('Ünïcode Ødd 日本 [xw-aaaaaa]');
  expect(noteName(entry('a', { title: 'A\u0000B\u202eC 😀 “D” It’s a \\ $%' }), 'xw-aaaaaa')).toBe('A B C D It’s a [xw-aaaaaa]');
  expect(noteName(entry('a', { title: 'x'.repeat(300) }), 'xw-aaaaaa').length).toBeLessThan(70);
  expect(codeInName('My favourite xw-7f3a2c (2).note')).toBe('xw-7f3a2c');
  expect(codeInName('Shopping.note')).toBeUndefined();
});

test('two puzzles never share a code', () => {
  const a = entry('7f3a2caa');
  const b = entry('7f3a2cbb');
  const both = of(a, b);
  expect(noteCode(of(a), a.id)).toBe('xw-7f3a2c');
  expect(noteCode(both, a.id)).toBe('xw-7f3a2caa');
  expect(noteCode(both, b.id)).toBe('xw-7f3a2cbb');
});

test('old data is brought up to date one step at a time', () => {
  const steps = {
    1: (d: Record<string, unknown>) => ({ ...d, second: true }),
    2: (d: Record<string, unknown>) => ({ ...d, third: d.second }),
  };
  expect(migrate({ schema: 1, kept: 'yes' }, steps, 3)).toEqual({ schema: 3, kept: 'yes', second: true, third: true });
  expect(migrate({ schema: 3 }, steps, 3)).toEqual({ schema: 3 });
  expect(() => migrate({ schema: 1 }, { 2: steps[2] }, 3)).toThrow(/cannot be brought up to date/);
});

test('data from a newer app is refused, not guessed at', () => {
  expect(() => readLibrary(JSON.stringify({ schema: LIBRARY_SCHEMA + 1, entries: [] }))).toThrow(expect.objectContaining({ code: 'newer' }));
});

test('damaged data is recognised, and one bad entry does not take the rest with it', () => {
  for (const bad of ['', '{', '[]', 'null', '{"entries":[]}', '{"schema":0,"entries":[]}', '{"schema":1}', '{"schema":"1","entries":[]}']) {
    expect(() => readLibrary(bad)).toThrow(expect.objectContaining({ code: 'damaged' }));
  }
  const text = JSON.stringify({ schema: 1, entries: [null, 7, { id: '../x' }, { ...entry('b'), width: 9999 }, { ...entry('c'), note: { path: 3 } }, entry('d')], seen: { a: 1 } });
  const library = readLibrary(text);
  expect(library.entries.map(e => e.title)).toEqual(['c', 'd']);
  expect(findEntry(library, entry('c').id)!.note).toBeUndefined();
  expect(library.seen).toEqual({});
});

test('every sample puzzle survives being saved, and a tampered one is refused', () => {
  let read = 0;
  for (const name of fixtureNames.filter(n => /\.(puz|ipuz)$/.test(n))) {
    let puzzle;
    try {
      puzzle = open(name).puzzle;
    } catch {
      continue; // The deliberately broken ones.
    }
    read++;
    expect(readPuzzle(JSON.stringify(puzzle))).toEqual(puzzle);
  }
  expect(read).toBeGreaterThan(5);
  const good = open('five.puz').puzzle;
  for (const bad of ['', 'null', '[]', '{}', JSON.stringify({ ...good, width: 6 }), JSON.stringify({ ...good, clues: [{}] }), JSON.stringify({ ...good, cells: null })]) {
    expect(readPuzzle(bad)).toBeNull();
  }
});

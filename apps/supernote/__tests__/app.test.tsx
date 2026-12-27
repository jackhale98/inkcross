import {readFileSync} from 'fs';
import {join} from 'path';
import {act} from 'react-test-renderer';

import {FakeTablet, STORAGE} from './fakeTablet';
import {allText, buttons, openApp, press, settle} from './screens';

const fixture = (name: string) => new Uint8Array(readFileSync(join(__dirname, '../../../packages/core/test/fixtures', name)));

test('the first screen says what to do, and the samples fill the library', async () => {
  const r = await openApp(new FakeTablet());
  expect(allText(r)).toContain('No puzzles yet');
  expect(buttons(r)).toEqual(['More', 'Close', 'Add puzzles', 'Try three samples']);
  await press(r, 'Try three samples');
  expect(buttons(r).slice(0, 3)).toEqual(['Add puzzles', 'More', 'Close']);
  expect(allText(r)).toEqual(expect.arrayContaining(['Tiny One', 'Lunch Break', 'First Page']));
});

test('one tap on a puzzle prints and opens it, and it then counts as started', async () => {
  const tablet = new FakeTablet();
  const r = await openApp(tablet);
  await press(r, 'Try three samples');
  await press(r, /^First Page/);
  expect(tablet.opened).toHaveLength(1);
  expect(tablet.viewsClosed).toBe(1);
  expect(allText(r).some(t => t.startsWith('Started '))).toBe(true);
});

test('taps while it is printing do nothing', async () => {
  const tablet = new FakeTablet();
  const r = await openApp(tablet);
  await press(r, 'Try three samples');
  tablet.how = {hangs: 'createNote'};
  const create = jest.spyOn(tablet.sdk.PluginFileAPI, 'createNote');
  await press(r, /^First Page/);
  expect(allText(r)).toContain('Printing “First Page”…');
  expect(buttons(r)).toEqual(['Close']);
  expect(create).toHaveBeenCalledTimes(1);
});

test('a lost note is only printed again after a yes', async () => {
  const tablet = new FakeTablet();
  const r = await openApp(tablet);
  await press(r, 'Try three samples');
  await press(r, /^Lunch Break/);
  tablet.notes.delete(tablet.opened[0]!);
  await press(r, /^Lunch Break/);
  expect(buttons(r)).toEqual(['Close', 'Print it again', 'Not now']);
  await press(r, 'Not now');
  expect(tablet.opened).toHaveLength(1);
  await press(r, /^Lunch Break/);
  await press(r, 'Print it again');
  expect(tablet.opened).toHaveLength(2);
});

test('the list turns pages instead of scrolling', async () => {
  const tablet = new FakeTablet();
  const ipuz = (n: number) => Buffer.from(JSON.stringify({version: 'http://ipuz.org/v2', kind: ['http://ipuz.org/crossword#1'], title: `Puzzle ${n}`, dimensions: {width: 3, height: 3}, puzzle: [[1, 2, 3], [4, 0, 0], [5, 0, 0]], clues: {Across: [[1, `${n}`]], Down: [[1, 'x']]}}));
  for (let n = 1; n <= 9; n++) {
    tablet.putPuzzle(`${STORAGE}/INBOX/${n}.ipuz`, ipuz(n));
  }
  const r = await openApp(tablet);
  await press(r, 'Add puzzles');
  const shown = () => allText(r).filter(t => /^Puzzle \d/.test(t));
  const all = shown();
  expect(all.length).toBeGreaterThan(3);
  expect(all.length).toBeLessThan(9);
  await press(r, 'Next  ›');
  expect([...all, ...shown()].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `Puzzle ${n}`));
  expect(buttons(r)).not.toContain('Next  ›');
  expect(r.root.findAll(n => /Scroll/.test(String((n.type as {displayName?: string}).displayName ?? n.type)))).toEqual([]);
});

test('old native code asks for a restart, and trying again works after it', async () => {
  const tablet = new FakeTablet();
  tablet.native.API = 1;
  const r = await openApp(tablet);
  expect(allText(r).join(' ')).toMatch(/InkCross was updated\. Restart the tablet/);
  expect(allText(r)).not.toContain('No puzzles yet');
  tablet.native.API = 2;
  await press(r, 'Try again');
  expect(allText(r)).toContain('No puzzles yet');
});

test('coming back to the library clears old messages, and the first showing does not', async () => {
  const tablet = new FakeTablet();
  tablet.putPuzzle(`${STORAGE}/INBOX/nine.puz`, fixture('nine.puz'));
  const r = await openApp(tablet);
  const {viewState}: typeof import('../src/screens/shown') = require('../src/screens/shown');
  await press(r, 'Add puzzles');
  act(() => viewState(2));
  await settle(r);
  expect(allText(r)).toContain('Added 1 puzzle.');
  act(() => {
    viewState(3);
    viewState(2);
  });
  await settle(r);
  expect(allText(r)).not.toContain('Added 1 puzzle.');
  expect(allText(r)).toContain('Lunch Break');
});

test('the copy and the report can be asked for', async () => {
  const tablet = new FakeTablet();
  const r = await openApp(tablet);
  await press(r, 'Try three samples');
  await press(r, 'More');
  await press(r, 'Update the copy now');
  expect(allText(r)).toContain('Copied 3 puzzles to Document/Crosswords/Backup.');
  await press(r, 'More');
  await press(r, 'Save a report');
  expect(allText(r)).toContain('Document/Crosswords/InkCross report.txt');
});

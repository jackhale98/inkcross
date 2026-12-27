import {readFileSync} from 'fs';
import {join} from 'path';
import {act} from 'react-test-renderer';

import {cellBox} from '@inkcross/core';

import {FakeTablet, STORAGE} from './fakeTablet';
import {allText, buttons, openApp, press, settle, typed, typeText} from './screens';

const fixture = (name: string) => new Uint8Array(readFileSync(join(__dirname, '../../../packages/core/test/fixtures', name)));

test('the first screen says what to do, and the samples fill the library', async () => {
  const r = await openApp(new FakeTablet());
  expect(allText(r)).toContain('No puzzles yet');
  expect(buttons(r)).toEqual(['More', 'Close', 'Choose sites', 'Add my files', 'Try three samples']);
  await press(r, 'Try three samples');
  expect(buttons(r).slice(0, 5)).toEqual(['More', 'Close', 'Get today’s puzzles', 'Add my files', 'Sites']);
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
  await press(r, 'Add my files');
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
  tablet.native.API = 3;
  const r = await openApp(tablet);
  expect(allText(r).join(' ')).toMatch(/InkCross was updated\. Restart the tablet/);
  expect(allText(r)).not.toContain('No puzzles yet');
  tablet.native.API = 4;
  await press(r, 'Try again');
  expect(allText(r)).toContain('No puzzles yet');
});

test('coming back to the library clears old messages, and the first showing does not', async () => {
  const tablet = new FakeTablet();
  tablet.putPuzzle(`${STORAGE}/INBOX/nine.puz`, fixture('nine.puz'));
  const r = await openApp(tablet);
  const {viewState}: typeof import('../src/screens/shown') = require('../src/screens/shown');
  await press(r, 'Add my files');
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

test('sites are off until the owner turns one on, and then one tap brings the week', async () => {
  const tablet = new FakeTablet();
  const item = (n: number, day: string) => `<item><title>CROSSWORD #${n}</title><pubDate>${day}</pubDate><description><![CDATA[<a href="/files/${n}.puz">PUZ</a>]]></description></item>`;
  const days = [0, 1, 2, 3].map(n => new Date(Date.now() - n * 86400000).toUTCString());
  tablet.web.set('https://brendanemmettquigley.com/feed/', `<rss>${days.map((d, n) => item(n, d)).join('')}</rss>`);
  ['fifteen.puz', 'nine.puz', 'five.puz'].forEach((f, n) => tablet.web.set(`https://brendanemmettquigley.com/files/${n}.puz`, fixture(f)));
  const r = await openApp(tablet);
  await press(r, 'Try three samples');
  await press(r, 'Get today’s puzzles');
  expect(allText(r)).toContain('Turn on at least one site first.');
  expect(tablet.requests).toEqual([]);
  expect(buttons(r)).toEqual(['Back to your puzzles', 'Close', 'Off', 'Get 3', 'Type an address']);
  await press(r, 'Off');
  expect(buttons(r)).toContain('On');
  await press(r, 'Get today’s puzzles');
  expect(allText(r)).toContain('There are 4 new puzzles from the last week. Get them all?');
  expect(buttons(r)).toEqual(['Close', 'Get them all', 'Only the newest', 'Not now']);
  await press(r, 'Only the newest');
  expect(allText(r)).toEqual(expect.arrayContaining(['Got 1 puzzle.', 'First Page']));
  expect(tablet.requests).toHaveLength(2);
});

test('an address is typed on the tablet’s keyboard, and a wrong one can be mended', async () => {
  const tablet = new FakeTablet();
  tablet.web.set('https://my-site.com/a.puz', fixture('nine.puz'));
  const r = await openApp(tablet);
  await press(r, 'Choose sites');
  await press(r, 'Type an address');
  expect(buttons(r)).not.toContain('Try it');
  // A keyboard may put a space after a word.
  await typeText(r, 'https://my-site .com/b.puz ');
  expect(typed(r)).toBe('https://my-site.com/b.puz');
  expect(allText(r)).toContain('This is one puzzle. InkCross will download it.');
  await press(r, 'Try it');
  expect(typed(r)).toBe('https://my-site.com/b.puz');
  expect(allText(r)).toContain('There is no puzzle at this address.');
  await typeText(r, 'https://my-site.com/a.puz');
  expect(allText(r)).not.toContain('There is no puzzle at this address.');
  await press(r, 'Try it');
  expect(allText(r)).toEqual(expect.arrayContaining(['Added “Lunch Break”.', 'Lunch Break']));
  await press(r, 'Sites');
  await press(r, 'Type an address');
  await typeText(r, 'https://x.com/.puz', 'https://x.com/'.length);
  for (const k of ['{yyyy}', '{MM}', '{dd}']) {
    await press(r, k);
  }
  expect(typed(r)).toBe('https://x.com/{yyyy}{MM}{dd}.puz');
  expect(allText(r).some(t => /^For today: https:\/\/x\.com\/\d{8}\.puz$/.test(t))).toBe(true);
});

test('the letter sheet is offered until it is filled in or turned down, and stays under More', async () => {
  const tablet = new FakeTablet();
  const r = await openApp(tablet);
  expect(buttons(r)).not.toContain('Teach it');
  await press(r, 'Try three samples');
  await press(r, 'Teach it');
  expect(tablet.opened[0]).toMatch(/InkCross letter sheet \[abc-/);
  expect(buttons(r)).toContain('Teach it');
  await press(r, 'Not now');
  expect(buttons(r)).not.toContain('Teach it');
  await press(r, 'More');
  expect(buttons(r)).not.toContain('Forget my letters');
  await press(r, 'Open the letter sheet');
  expect(new Set(tablet.opened).size).toBe(1);
  expect(buttons(await openApp(tablet))).not.toContain('Teach it');
});

test('unsure letters are gone through one by one, and what the owner says is learned', async () => {
  const tablet = new FakeTablet();
  const r = await openApp(tablet);
  await press(r, 'Try three samples');
  await press(r, /^First Page/);
  const {app, checker}: typeof import('../src/app') = require('../src/app');
  const entry = app.library.entries.find(e => e.title === 'First Page')!;
  const {grid} = entry.note!.print!;
  const white = [...entry.blocks].flatMap((b, i) => (b === '#' ? [] : [i])).slice(0, 4);
  for (const cell of white) {
    const box = cellBox(grid, cell);
    // Something that is no letter.
    tablet.write([{id: 'x', points: Array.from({length: 30}, (_, i) => ({x: box.left + (i % 2 ? 48 : 12), y: box.top + 8 + i * 1.5}))}]);
  }
  tablet.answers = [true];
  await act(async () => {
    await checker.check();
  });
  await settle(r);
  expect(tablet.viewsOpened).toBe(1);
  expect(allText(r)).toEqual(expect.arrayContaining(['First Page', '1 of 4', 'InkCross could not read this. What did you write?']));
  await press(r, 'Q');
  expect(allText(r)).toContain('2 of 4');
  await press(r, 'Skip this one');
  await press(r, 'More than one letter');
  await press(r, 'A');
  await press(r, 'B');
  await press(r, 'B');
  await press(r, 'Undo');
  expect(allText(r)).toContain('AB');
  await press(r, 'That is it');
  expect(allText(r)).toContain('4 of 4');
  const closed = tablet.viewsClosed;
  await press(r, 'Stop here');
  expect(tablet.viewsClosed).toBe(closed + 1);
  expect(Object.entries(app.library.entries.find(e => e.id === entry.id)!.confirmed!).map(([cell, c]) => [Number(cell), c.text])).toEqual([[white[0], 'Q'], [white[2], 'AB']]);
  expect(app.letters.known.samples.map(l => l.letter)).toEqual(['Q']);
  // The page was checked again, and the list says how far the puzzle is.
  expect(tablet.boxes).toHaveLength(2);
  expect(allText(r)).toContain(`4 of ${[...entry.blocks].filter(b => b !== '#').length}`);
  await press(r, 'More');
  await press(r, 'Forget my letters');
  await press(r, 'Forget them');
  expect(allText(r)).toContain('InkCross forgot your letters.');
  expect(app.letters.count).toBe(0);
});

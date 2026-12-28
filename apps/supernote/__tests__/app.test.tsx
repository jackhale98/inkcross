import {createHash} from 'crypto';
import {readFileSync} from 'fs';
import {join} from 'path';
import {act} from 'react-test-renderer';

import {cellBox} from '@inkcross/core';

import {FakeTablet, STORAGE} from './fakeTablet';
import {allText, buttons, openApp, press, settle, typed, typeText} from './screens';

const fixture = (name: string) => new Uint8Array(readFileSync(join(__dirname, '../../../packages/core/test/fixtures', name)));

const addEverything = async (r: Awaited<ReturnType<typeof openApp>>) => {
  await press(r, 'Add my files');
  await press(r, 'Look everywhere');
};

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
  for (let n = 1; n <= 14; n++) {
    tablet.putPuzzle(`${STORAGE}/INBOX/${n}.ipuz`, ipuz(n));
  }
  const r = await openApp(tablet);
  await addEverything(r);
  const shown = () => allText(r).filter(t => /^Puzzle \d/.test(t));
  const all = shown();
  expect(all.length).toBeGreaterThan(3);
  expect(all.length).toBeLessThan(14);
  await press(r, 'Next  ›');
  expect([...all, ...shown()].sort()).toEqual(Array.from({length: 14}, (_, i) => `Puzzle ${i + 1}`).sort());
  expect(buttons(r)).not.toContain('Next  ›');
  expect(r.root.findAll(n => /Scroll/.test(String((n.type as {displayName?: string}).displayName ?? n.type)))).toEqual([]);
});

test('old native code asks for a restart, and trying again works after it', async () => {
  const tablet = new FakeTablet();
  tablet.native.API = 4;
  const r = await openApp(tablet);
  expect(allText(r).join(' ')).toMatch(/InkCross was updated\. Restart the tablet/);
  expect(allText(r)).not.toContain('No puzzles yet');
  tablet.native.API = 7;
  await press(r, 'Try again');
  expect(allText(r)).toContain('No puzzles yet');
});

test('coming back to the library clears old messages, and the first showing does not', async () => {
  const tablet = new FakeTablet();
  tablet.putPuzzle(`${STORAGE}/INBOX/nine.puz`, fixture('nine.puz'));
  const r = await openApp(tablet);
  const {viewState}: typeof import('../src/screens/shown') = require('../src/screens/shown');
  await addEverything(r);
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
  await press(r, 'Copy now');
  expect(allText(r)).toContain('Copied 3 puzzles to Document/Crosswords/Backup.');
  await press(r, 'Save a report');
  expect(allText(r)).toContain('Document/Crosswords/InkCross report.txt');
});

test('sites are off until the owner turns one on, and then one tap brings the week', async () => {
  const tablet = new FakeTablet();
  const item = (n: number, day: string) => `<item><title>CROSSWORD #${n}</title><pubDate>${day}</pubDate><description><![CDATA[<a href="/files/${n}.puz">PUZ</a>]]></description></item>`;
  const days = [0, 1, 2, 3].map(n => new Date(Date.now() - n * 86400000).toUTCString());
  tablet.web.set('https://brendanemmettquigley.com/feed/', `<rss>${days.map((d, n) => item(n, d)).join('')}</rss>`);
  // The second one is among the samples too.
  ['twenty-one.puz', 'nine.puz', 'five.puz', 'rebus.puz'].forEach((f, n) => tablet.web.set(`https://brendanemmettquigley.com/files/${n}.puz`, fixture(f)));
  const r = await openApp(tablet);
  await press(r, 'Try three samples');
  await press(r, 'Get today’s puzzles');
  expect(allText(r)).toContain('Turn on at least one site first.');
  expect(tablet.requests).toEqual([]);
  expect(buttons(r)).toEqual(['Back to your puzzles', 'Close', 'Get more', 'Off', 'Next  ›', 'Type an address']);
  await press(r, 'Next  ›');
  expect(buttons(r)).toEqual(['Back to your puzzles', 'Close', 'Get more', '‹  Previous', 'Next  ›', 'Type an address']);
  await press(r, '‹  Previous');
  await press(r, 'Off');
  expect(buttons(r)).toContain('On');
  await press(r, 'Get today’s puzzles');
  expect(allText(r)).toContain('There are 4 new puzzles from the last week. Get them all?');
  expect(buttons(r)).toEqual(['Close', 'Get them all', 'Only the newest', 'Not now']);
  await press(r, 'Only the newest');
  expect(allText(r)).toEqual(expect.arrayContaining(['Got 1 puzzle.', '4 puzzles']));
  // The feed, the puzzle, and whether there is a new version of InkCross.
  expect(tablet.requests.map(q => q.url.split('/')[2])).toEqual(['brendanemmettquigley.com', 'brendanemmettquigley.com', 'api.github.com']);
  await press(r, 'Get today’s puzzles');
  expect(allText(r)).toEqual(expect.arrayContaining(['Got 1 puzzle.', '2 puzzles came that you already had, or had deleted.', '5 puzzles']));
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
  expect(buttons(r)).not.toContain('Forget');
  await press(r, 'Letter sheet');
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
  await press(r, 'Forget');
  await press(r, 'Forget them');
  expect(allText(r)).toContain('InkCross forgot your letters.');
  expect(app.letters.count).toBe(0);
});

const titles = (r: Awaited<ReturnType<typeof openApp>>) => ['Tiny One', 'Lunch Break', 'First Page'].filter(t => allText(r).includes(t));

test('puzzles get tags, and the filter finds them', async () => {
  const tablet = new FakeTablet();
  let r = await openApp(tablet);
  await press(r, 'Try three samples');
  await press(r, 'Filter');
  expect(allText(r).join(' ')).toContain('Tap Edit next to a puzzle');
  await press(r, 'Back to your puzzles');
  await press(r, 'Edit');
  const [title] = allText(r).slice(allText(r).indexOf('Close') + 1);
  await press(r, 'Medium');
  await press(r, 'Hard');
  await typeText(r, ' rainy  day ');
  await press(r, 'Add');
  expect(typed(r)).toBe('');
  await typeText(r, 'Rainy Day');
  await press(r, 'Add');
  await press(r, 'Done');
  expect(allText(r).filter(t => /Hard {2}· {2}rainy day$/.test(t))).toHaveLength(1);
  // Nothing was printed, and no other puzzle has the tags.
  expect(tablet.opened).toEqual([]);
  await press(r, 'Filter');
  await press(r, 'rainy day (1)');
  await press(r, 'Hard');
  await press(r, 'Show 1 puzzle');
  expect(titles(r)).toEqual([title]);
  expect(allText(r)).toContain('1 of 3 puzzles:  Hard  ·  rainy day');
  await press(r, 'Filter');
  await press(r, 'Solved');
  expect(buttons(r)).not.toContain('Show 0 puzzles');
  await press(r, 'Clear');
  await press(r, 'Not started');
  await press(r, 'Show 3 puzzles');
  await press(r, 'Show all');
  expect(allText(r)).toContain('3 puzzles');
  r = await openApp(tablet);
  expect(allText(r).filter(t => /Hard {2}· {2}rainy day$/.test(t))).toHaveLength(1);
});

test('the calendar leads to the puzzles of one day', async () => {
  const tablet = new FakeTablet();
  const ipuz = (title: string, date?: string) =>
    Buffer.from(JSON.stringify({version: 'http://ipuz.org/v2', kind: ['http://ipuz.org/crossword#1'], title, ...(date ? {date} : {}), dimensions: {width: 3, height: 3}, puzzle: [[1, 2, 3], [4, 0, 0], [5, 0, 0]], clues: {Across: [[1, title]], Down: [[1, 'x']]}}));
  tablet.putPuzzle(`${STORAGE}/INBOX/a.ipuz`, ipuz('Christmas Eve', '12/24/2026'));
  tablet.putPuzzle(`${STORAGE}/INBOX/b.ipuz`, ipuz('Also Thursday', '12/24/2026'));
  tablet.putPuzzle(`${STORAGE}/INBOX/daily20251130.ipuz`, ipuz('From its file name'));
  tablet.putPuzzle(`${STORAGE}/INBOX/c.ipuz`, ipuz('Whenever'));
  const r = await openApp(tablet);
  await addEverything(r);
  await press(r, 'Calendar');
  expect(allText(r)).toEqual(expect.arrayContaining(['December 2026', 'Mon', 'Sun', '31']));
  expect(buttons(r)).toEqual(['Back to your puzzles', 'Close', '242 puzzles', '‹  Year', '‹  Month', 'Without a date (1)']);
  await press(r, '242 puzzles');
  const list = () => allText(r).filter(t => ['Christmas Eve', 'Also Thursday', 'From its file name', 'Whenever'].includes(t)).sort();
  expect(list()).toEqual(['Also Thursday', 'Christmas Eve']);
  expect(allText(r).some(t => t.startsWith('2 of 4 puzzles:  Thu 24 Dec'))).toBe(true);
  await press(r, 'Calendar');
  await press(r, '‹  Year');
  expect(allText(r)).toContain('November 2025');
  await press(r, '30');
  expect(list()).toEqual(['From its file name']);
  await press(r, 'Calendar');
  await press(r, 'Without a date (1)');
  expect(list()).toEqual(['Whenever']);
  // A filter must not hide what was just added.
  tablet.putPuzzle(`${STORAGE}/INBOX/d.ipuz`, ipuz('Whenever', '01/01/2026').subarray(0));
  await addEverything(r);
  expect(list()).toHaveLength(4);
});

test('text comes in three sizes, whatever the tablet’s own font size is', async () => {
  const tablet = new FakeTablet();
  let r = await openApp(tablet);
  const size = () => {
    const texts = r.root.findAll(n => (n.type as unknown) === 'Text');
    expect(texts.every(t => t.props.allowFontScaling === false)).toBe(true);
    const {fontSize} = Object.assign({}, ...[texts.find(t => t.children.includes('Close'))!.props.style].flat(9).filter(Boolean));
    return fontSize as number;
  };
  const medium = size();
  await press(r, 'More');
  await press(r, 'Large');
  const large = size();
  await press(r, 'Small');
  const small = size();
  expect([medium / large, small / large].map(n => Number(n.toFixed(2)))).toEqual([0.8, 0.68]);
  r = await openApp(tablet);
  expect(size()).toBe(small);
});

test('new notes go where the owner wants them, and older ones stay', async () => {
  const tablet = new FakeTablet();
  tablet.notes.set(`${STORAGE}/Note/Puzzles/Daily/x.note`, tablet.notes.get(tablet.current!)!);
  const r = await openApp(tablet);
  await press(r, 'Try three samples');
  await press(r, /^First Page/);
  expect(tablet.opened[0]).toMatch(/\/Note\/Crosswords\/First Page/);
  await press(r, 'More');
  expect(allText(r)).toContain('Note/Crosswords');
  await press(r, 'Change');
  await press(r, 'Up');
  expect(buttons(r)).toEqual(expect.arrayContaining(['Crosswords›', 'Puzzles›']));
  await press(r, 'Puzzles›');
  await press(r, 'Daily›');
  expect(allText(r)).toContain('Note/Puzzles/Daily');
  await typeText(r, ' 2026: / ');
  await press(r, 'Add');
  await press(r, 'Use this folder');
  expect(allText(r)).toContain('New notes go to Note/Puzzles/Daily/2026.');
  expect(buttons(r)).toEqual(['Close', 'Move it', 'Not now']);
  await press(r, 'Not now');
  await press(r, /^Lunch Break/);
  expect(tablet.opened[1]).toMatch(/\/Note\/Puzzles\/Daily\/2026\/Lunch Break/);
  await press(r, /^First Page/);
  expect(tablet.opened[2]).toBe(tablet.opened[0]);

  // Its note is the one that is open now.
  await press(r, 'More');
  await press(r, 'Move notes');
  await press(r, 'Move it');
  expect(allText(r).join(' ')).toContain('The note that is open right now stayed where it was.');
  await press(r, 'Back to your puzzles');
  await press(r, /^Lunch Break/);
  await press(r, 'More');
  await press(r, 'Move notes');
  await press(r, 'Move it');
  expect(allText(r)).toContain('Moved 1 note to Note/Puzzles/Daily/2026.');
  expect(buttons(r)).not.toContain('Move notes');
});

test('one puzzle can be archived and brought back, or deleted after a question', async () => {
  const tablet = new FakeTablet();
  const r = await openApp(tablet);
  await press(r, 'Try three samples');
  await press(r, /^First Page/);
  const [note] = tablet.under(`${STORAGE}/Note/Crosswords`);
  const edit = async (title: string) => {
    const {app}: typeof import('../src/app') = require('../src/app');
    const {browse}: typeof import('@inkcross/core') = require('@inkcross/core');
    const at = browse(app.library, {}).findIndex(e => e.title === title);
    await press(r, 'Edit', at);
    expect(allText(r)).toContain(title);
  };
  await edit('Lunch Break');
  await press(r, 'Archive');
  expect(titles(r)).toEqual(['Tiny One', 'First Page']);
  expect(allText(r)).toEqual(expect.arrayContaining(['2 puzzles', 'Archived “Lunch Break”. To see it again, tap Filter and then Archived.']));
  await press(r, 'Filter');
  await press(r, 'Archived (1)');
  await press(r, 'Show 1 puzzle');
  expect(titles(r)).toEqual(['Lunch Break']);
  expect(allText(r)).toContain('1 of 1 puzzle:  Archived');
  await press(r, 'Edit');
  await press(r, 'Put back');
  expect(allText(r)).toContain('No puzzle is archived');
  await press(r, 'Show all');
  expect(titles(r)).toHaveLength(3);

  await edit('First Page');
  await press(r, 'Delete');
  expect(allText(r).join(' ')).toMatch(/Delete “First Page”\?.*cannot be undone.*never deletes a note.*stays/);
  await press(r, 'Not now');
  expect(buttons(r)).toContain('Done');
  await press(r, 'Delete');
  await press(r, 'Delete');
  expect(titles(r)).toEqual(['Tiny One', 'Lunch Break']);
  expect(allText(r)).toEqual(expect.arrayContaining(['Deleted “First Page”.', note!.replace(`${STORAGE}/`, '')]));
  expect(tablet.notes.has(note!)).toBe(true);
});

test('the filter archives and deletes many at once, but never the whole list', async () => {
  const tablet = new FakeTablet();
  ['nine', 'five', 'fifteen'].forEach(n => tablet.putPuzzle(`${STORAGE}/INBOX/${n}.puz`, new Uint8Array(readFileSync(join(__dirname, '../../../packages/core/test/fixtures', `${n}.puz`)))));
  const r = await openApp(tablet);
  await addEverything(r);
  await press(r, 'Filter');
  expect(buttons(r)).not.toEqual(expect.arrayContaining(['Archive']));
  expect(buttons(r)).not.toEqual(expect.arrayContaining(['Delete']));
  await press(r, 'Not started');
  await press(r, 'Archive');
  expect(allText(r).join(' ')).toMatch(/Archive 3 puzzles\?.*Your filter found them: Not started/);
  await press(r, 'Not now');
  expect(buttons(r)).toContain('Show 3 puzzles');
  await press(r, 'Archive');
  await press(r, 'Archive');
  expect(allText(r)).toEqual(expect.arrayContaining(['Every puzzle is archived', 'Archived 3 puzzles. To see them again, tap Filter and then Archived.']));
  expect(titles(r)).toEqual([]);
  await press(r, 'Filter');
  await press(r, 'Archived (3)');
  await press(r, 'Delete');
  expect(buttons(r)).toEqual(['Close', 'Delete', 'Not now']);
  await press(r, 'Delete');
  expect(allText(r)).toEqual(expect.arrayContaining(['No puzzles yet', 'Deleted 3 puzzles.']));

  // Their files are still there. A changed one is looked at again, and the owner decides.
  tablet.putPuzzle(`${STORAGE}/INBOX/again.puz`, Buffer.from(tablet.text(`${STORAGE}/INBOX/nine.puz`)!, 'base64'));
  await addEverything(r);
  expect(buttons(r)).toEqual(['Close', 'Add it again', 'Not now']);
  await press(r, 'Not now');
  expect(allText(r)).toContain('No puzzles yet');
  tablet.putPuzzle(`${STORAGE}/INBOX/once more.puz`, Buffer.from(tablet.text(`${STORAGE}/INBOX/nine.puz`)!, 'base64'));
  await addEverything(r);
  await press(r, 'Add it again');
  expect(titles(r)).toEqual(['Lunch Break']);
});

test('new notes can go to an SD card', async () => {
  const tablet = new FakeTablet();
  const r = await openApp(tablet);
  await press(r, 'Try three samples');
  await press(r, /^First Page/);
  await press(r, 'More');
  await press(r, 'Change');
  expect(buttons(r)).not.toContain('This tablet');
  await press(r, 'Back to the settings');
  tablet.cards = [{id: '1A2B-3C4D', name: 'My card'}];
  await press(r, 'Change');
  await press(r, 'My card');
  expect(allText(r)).toContain('SD card');
  await typeText(r, 'Puzzles');
  await press(r, 'Add');
  await press(r, 'Use this folder');
  expect(allText(r)).toEqual(expect.arrayContaining(['New notes go to SD card/Puzzles.', expect.stringMatching(/^1 note stays on the tablet\. You can move it/), 'SD card/Puzzles']));
  expect(buttons(r)).not.toContain('Move notes');
  await press(r, 'Back to your puzzles');
  await press(r, /^Lunch Break/);
  expect(tablet.opened[1]).toMatch(/^\/storage\/1A2B-3C4D\/Puzzles\/Lunch Break/);
  tablet.cards = [];
  await press(r, /^Lunch Break/);
  expect(allText(r).join(' ')).toContain('on an SD card that is not in the tablet');
  await press(r, 'Not now');
  await press(r, 'More');
  await press(r, 'Change');
  expect(allText(r)).toContain('This SD card is not in the tablet.');
  expect(buttons(r)).not.toContain('Use this folder');
  await press(r, 'This tablet');
  await press(r, 'Crosswords›');
  await press(r, 'Use this folder');
  expect(allText(r)).toEqual(expect.arrayContaining(['New notes go to Note/Crosswords.', expect.stringMatching(/^1 note stays on an SD card/)]));
});

test('many new files are added folder by folder', async () => {
  const tablet = new FakeTablet();
  const ipuz = (title: string) => Buffer.from(JSON.stringify({version: 'http://ipuz.org/v2', kind: ['http://ipuz.org/crossword#1'], title, dimensions: {width: 2, height: 1}, puzzle: [[1, 0]], clues: {Across: [[1, title]], Down: []}}));
  Array.from({length: 40}, (_, i) => tablet.putPuzzle(`${STORAGE}/Document/${i < 9 ? 'Few' : 'Many.zip!'}/${i}.ipuz`, ipuz(`No. ${i}`)));
  const r = await openApp(tablet);
  await addEverything(r);
  expect(allText(r)).toEqual(expect.arrayContaining(['40 puzzle files to add', 'Few', '9 puzzle files in Document', 'Many.zip', '31 puzzle files in Document']));
  await press(r, 'Add');
  expect(allText(r)).toEqual(expect.arrayContaining(['31 puzzle files to add', 'Added 9 puzzles.', 'Many.zip']));
  expect(allText(r)).not.toContain('Few');
  await press(r, 'Done');
  expect(allText(r)).toContain('9 puzzles');
  await addEverything(r);
  await press(r, 'Add them all');
  expect(allText(r)).toEqual(expect.arrayContaining(['Added 31 puzzles.', '40 puzzles']));
});

describe('choosing puzzle files', () => {
  const ipuz = (title: string) => Buffer.from(JSON.stringify({version: 'http://ipuz.org/v2', kind: ['http://ipuz.org/crossword#1'], title, dimensions: {width: 2, height: 1}, puzzle: [[1, 0]], clues: {Across: [[1, title]], Down: []}}));
  const CARD = '/storage/1A2B-3C4D';
  /** The rows of the list, without the buttons around it. */
  const rows = (r: Awaited<ReturnType<typeof openApp>>) => buttons(r).filter(b => /›$|Add$|Add again$|Try again$/.test(b) && !/^Next/.test(b));

  test('one by one leaves everything else alone, and the list shows what is here already', async () => {
    const tablet = new FakeTablet();
    ['a', 'b', 'c'].forEach(n => tablet.putPuzzle(`${STORAGE}/INBOX/${n}.ipuz`, ipuz(`Title ${n}`)));
    tablet.putPuzzle(`${STORAGE}/INBOX/bad.jpz`, new Uint8Array(readFileSync(join(__dirname, '../../../packages/core/test/fixtures/other-jpz.jpz'))));
    tablet.putPuzzle(`${STORAGE}/Document/other.ipuz`, ipuz('Other'));
    const r = await openApp(tablet);
    await press(r, 'Add my files');
    expect(allText(r)).toEqual(expect.arrayContaining(['Choose puzzle files', 'INBOX']));
    expect(buttons(r)).toEqual(['Back to your puzzles', 'Close', 'Add all 4', 'Up', 'Look everywhere', 'a.ipuzAdd', 'b.ipuzAdd', 'bad.jpzAdd', 'c.ipuzAdd']);
    tablet.touched = [];
    await press(r, 'b.ipuzAdd');
    expect(allText(r)).toEqual(expect.arrayContaining(['Added “Title b”.', 'In your library']));
    expect(rows(r)).toEqual(['a.ipuzAdd', 'bad.jpzAdd', 'c.ipuzAdd']);
    // Nothing is left to do with that one.
    expect(buttons(r).filter(b => b.includes('In your library'))).toEqual([]);
    await press(r, 'bad.jpzAdd');
    expect(allText(r).join(' ')).toMatch(/1 file could not be added: bad\.jpz: /);
    expect(rows(r)).toEqual(['a.ipuzAdd', 'bad.jpzCould not be readTry again', 'c.ipuzAdd']);
    await press(r, 'Add all 2');
    expect(allText(r)).toContain('Added 2 puzzles.');
    expect(rows(r)).toEqual(['bad.jpzCould not be readTry again']);
    expect(tablet.touched.filter(p => /puz$|jpz$/.test(p))).toEqual([]);
    await press(r, 'Back to your puzzles');
    expect(allText(r)).toEqual(expect.arrayContaining(['3 puzzles', 'Title a', 'Title b', 'Title c']));
    expect(allText(r)).not.toContain('Other');
  });

  test('goes through folders, cards and .zip files, and begins where it was used last', async () => {
    const tablet = new FakeTablet();
    tablet.cards = [{id: '1A2B-3C4D', name: 'Puzzle card'}];
    tablet.putPuzzle(`${CARD}/Packs/old.ZIP!/2024/a.ipuz`, ipuz('Old a'));
    tablet.putPuzzle(`${CARD}/Packs/old.ZIP!/2025/a.ipuz`, ipuz('New a'));
    tablet.putPuzzle(`${CARD}/Packs/one.zip!/x.ipuz`, ipuz('X'));
    tablet.putPuzzle(`${CARD}/Packs/.hidden/no.ipuz`, ipuz('No'));
    tablet.putPuzzle(`${STORAGE}/Download/no.ipuz`, ipuz('No'));
    let r = await openApp(tablet);
    await press(r, 'Add my files');
    // There is no INBOX yet, so it begins with every place. Only those that a plugin may read are there.
    expect(rows(r)).toEqual(['Note›', 'Puzzle card›']);
    expect(buttons(r)).not.toContain('Up');
    expect(allText(r).join(' ')).toMatch(/lets InkCross read these places and no others/);
    await press(r, 'Puzzle card›');
    expect(allText(r)).toContain('SD card');
    await press(r, 'Packs›');
    expect(allText(r)).toContain('SD card/Packs');
    expect(rows(r)).toEqual(['old.ZIP2 puzzles›', 'one.zip1 puzzle›']);
    await press(r, 'old.ZIP2 puzzles›');
    expect(rows(r)).toEqual(['2024/a.ipuzAdd', '2025/a.ipuzAdd']);
    await press(r, '2025/a.ipuzAdd');
    expect(allText(r)).toContain('Added “New a”.');
    await press(r, 'Up');
    expect(allText(r)).toContain('SD card/Packs');
    await press(r, 'Up');
    await press(r, 'Up');
    expect(rows(r)).toEqual(['Document›', 'Note›', 'Puzzle card›']);

    r = await openApp(tablet);
    await press(r, 'Add my files');
    expect(allText(r)).toEqual(expect.arrayContaining(['SD card/Packs/old.ZIP', 'In your library']));
    // Somebody takes the card out.
    tablet.cards = [];
    await press(r, 'Up');
    expect(rows(r)).toEqual(['Document›', 'Note›']);
    await press(r, 'Back to your puzzles');
    tablet.putPuzzle(`${STORAGE}/INBOX/later.ipuz`, ipuz('Later'));
    await press(r, 'Add my files');
    expect(rows(r)).toEqual(['later.ipuzAdd']);
  });

  test('in a long list can start from part of a name', async () => {
    const tablet = new FakeTablet();
    Array.from({length: 230}, (_, i) => tablet.putPuzzle(`${STORAGE}/INBOX/Daily ${2000 + i}.ipuz`, ipuz(`No. ${i}`)));
    const r = await openApp(tablet);
    await press(r, 'Add my files');
    expect(buttons(r)).toContain('Add 200 of 230');
    await press(r, 'Next  ›');
    const second = rows(r);
    await press(r, second[0]!);
    // The same page, for the next one.
    expect(rows(r)).toEqual(second.slice(1));
    await typeText(r, 'daily 210');
    await press(r, 'Find');
    expect(buttons(r)).toEqual(expect.arrayContaining(['Show all', 'Add all 10', 'Daily 2100.ipuzAdd']));
    await press(r, 'Add all 10');
    expect(allText(r)).toContain('Added 10 puzzles.');
    expect(rows(r)).toEqual([]);
    await typeText(r, 'zzz');
    await press(r, 'Find');
    expect(allText(r)).toContain('Nothing here has “zzz” in its name.');
    await press(r, 'Show all');
    await press(r, 'Add 200 of 219');
    expect(allText(r)).toContain('Added 200 puzzles. There are 19 more.');
    await press(r, 'Add all 19');
    expect(allText(r)).toContain('Added 19 puzzles.');
  });

  test('says which puzzles were deleted or archived, and brings a deleted one back', async () => {
    const tablet = new FakeTablet();
    ['a', 'b', 'c'].forEach(n => tablet.putPuzzle(`${STORAGE}/INBOX/${n}.ipuz`, ipuz(`Title ${n}`)));
    const r = await openApp(tablet);
    await press(r, 'Add my files');
    await press(r, 'Add all 3');
    const {app}: typeof import('../src/app') = require('../src/app');
    const id = (title: string) => app.library.entries.find(e => e.title === title)!.id;
    await act(async () => {
      await app.archive([id('Title a')], true);
      await app.remove([id('Title b'), id('Title c')]);
    });
    await press(r, 'Back to your puzzles');
    await press(r, 'Add my files');
    expect(allText(r)).toContain('In your archive');
    expect(rows(r)).toEqual(['b.ipuzYou deleted this puzzleAdd again', 'c.ipuzYou deleted this puzzleAdd again']);
    await press(r, /^b\.ipuz/);
    expect(allText(r)).toEqual(expect.arrayContaining(['Added “Title b”.', 'In your library']));
    // Copies under other names are new files, so nobody has said yet that the deleted one should come back.
    ['a', 'b', 'c', 'd'].forEach(n => tablet.putPuzzle(`${STORAGE}/Document/copy ${n}.ipuz`, ipuz(`Title ${n}`)));
    await press(r, 'Up');
    await press(r, 'Document›');
    await press(r, 'Add all 4');
    expect(allText(r)).toEqual(expect.arrayContaining(['Add a deleted puzzle again?', 'Added 1 puzzle. 2 puzzles were in your library already.']));
    await press(r, 'Not now');
    expect(rows(r)).toEqual(['Crosswords›', 'copy c.ipuzYou deleted this puzzleAdd again']);
    expect(app.library.entries.map(e => e.title).sort()).toEqual(['Title a', 'Title b', 'Title d']);
    tablet.putPuzzle(`${STORAGE}/Document/more c.ipuz`, ipuz('Title c'));
    tablet.putPuzzle(`${STORAGE}/Document/more a.ipuz`, ipuz('Title a'));
    await press(r, 'Up');
    await press(r, 'Document›');
    await press(r, 'more a.ipuzAdd');
    expect(allText(r)).toContain('“Title a” is in your archive already.');
    await press(r, 'more c.ipuzAdd');
    expect(allText(r)).toContain('Added “Title c”.');
    await act(async () => {
      await app.remove([id('Title c')]);
    });
    ['one', 'two'].forEach(n => tablet.putPuzzle(`${STORAGE}/Document/${n}.ipuz`, ipuz(n === 'one' ? 'Title c' : 'Title b')));
    await press(r, 'Up');
    await press(r, 'Document›');
    await press(r, 'Add all 2');
    await press(r, 'Add it again');
    expect(allText(r)).toEqual(expect.arrayContaining(['Document', 'Added “Title c”.']));
  });

  test('needs permission, and says so when there is none', async () => {
    const tablet = new FakeTablet();
    tablet.putPuzzle(`${STORAGE}/INBOX/a.ipuz`, ipuz('A'));
    tablet.how.refusePermission = true;
    const r = await openApp(tablet);
    await press(r, 'Add my files');
    expect(allText(r)).toEqual(expect.arrayContaining(['No puzzles yet', expect.stringMatching(/permission|allow/i)]));
  });
});

test('older puzzles of a site come in the number that the owner picks', async () => {
  const tablet = new FakeTablet();
  const site = 'https://www.fleetingimage.com/wij/puzzles/cru/';
  const files = ['fifteen.puz', 'nine.puz', 'five.puz', 'rebus.puz', 'twenty-one.puz', 'accents.puz'];
  tablet.web.set(site, files.map(f => `<a href="${f}">.puz</a>`).join(''));
  files.forEach(f => tablet.web.set(site + f, fixture(f)));
  const r = await openApp(tablet);
  await press(r, 'Choose sites');
  await press(r, 'Next  ›');
  await press(r, 'Get more');
  expect(buttons(r)).toEqual(['Close', 'Get 5', 'Get 10', 'Get 25', 'Not now']);
  await press(r, 'Not now');
  expect(allText(r)).toContain('Where puzzles come from');
  expect(tablet.requests).toEqual([]);
  await press(r, 'Next  ›');
  await press(r, 'Get more');
  await press(r, 'Get 5');
  expect(allText(r)).toContain('Got 5 puzzles.');
  expect(tablet.requests).toHaveLength(6);
});

describe('a new version', () => {
  const newest = 'https://api.github.com/repos/jackhale98/inkcross/releases/latest';
  const build = Number(require('../PluginConfig.json').versionCode);
  const url = (n: number) => `https://github.com/jackhale98/inkcross/releases/download/build-${n}/InkCross.snplg`;
  const release = (n: number, bytes: string) =>
    JSON.stringify({tag_name: `build-${n}`, assets: [{name: 'InkCross.snplg', size: 7400000, digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`, browser_download_url: url(n)}]});
  const inMyStyle = (tablet: FakeTablet) => tablet.under(`${STORAGE}/MyStyle`);

  test('is looked for, downloaded and left for the owner to install', async () => {
    const tablet = new FakeTablet();
    tablet.web.set(newest, release(build, 'old'));
    const r = await openApp(tablet);
    await press(r, 'Try three samples');
    await press(r, 'More');
    await press(r, 'Look for one');
    expect(allText(r)).toContain('You have the newest build.');
    tablet.web.set(newest, release(build + 1, 'the package'));
    tablet.web.set(url(build + 1), 'the package');
    await press(r, 'Look for one');
    expect(allText(r)).toContain(`Build ${build + 1} is out`);
    expect(inMyStyle(tablet)).toEqual([]);
    await press(r, 'Download it');
    expect(inMyStyle(tablet)).toEqual([`${STORAGE}/MyStyle/InkCross-${build + 1}.snplg`]);
    expect(allText(r).join(' ')).toContain('Settings → Apps → Plugins → Add Plugin');
    // A copy of the library first, because nobody promised that the private folder stays.
    expect(tablet.text(`${STORAGE}/Document/Crosswords/Backup/library.json`)).toContain('Lunch Break');
    await press(r, 'Close InkCross');
    expect(tablet.viewsClosed).toBe(1);
  });

  test('that arrives damaged is not kept, and trouble is explained', async () => {
    const tablet = new FakeTablet();
    tablet.web.set(newest, release(build + 1, 'the package'));
    tablet.web.set(url(build + 1), 'half a pack');
    const r = await openApp(tablet);
    await press(r, 'More');
    await press(r, 'Look for one');
    await press(r, 'Download it');
    expect(inMyStyle(tablet)).toEqual([]);
    expect(allText(r)).toContain('The download did not arrive in one piece. Try again.');
    expect(buttons(r)).toContain(`Get build ${build + 1}`);
    tablet.wifi = false;
    await press(r, `Get build ${build + 1}`);
    await press(r, 'Download it');
    expect(allText(r).join(' ')).toMatch(/Wi-Fi/);
    for (const [answer, says] of [[403, /wait/], [500, /does not understand/], ['<html>', /does not understand/], [404, /newest build/]] as const) {
      const other = new FakeTablet();
      other.web.set(newest, answer);
      const s = await openApp(other);
      await press(s, 'More');
      await press(s, 'Look for one');
      expect(allText(s).join(' ')).toMatch(says);
    }
  });

  test('is mentioned once a day while getting puzzles', async () => {
    const tablet = new FakeTablet();
    tablet.web.set('https://brendanemmettquigley.com/feed/', '<rss></rss>');
    tablet.web.set(newest, release(build + 1, 'x'));
    const r = await openApp(tablet);
    await press(r, 'Try three samples');
    await press(r, 'Sites');
    await press(r, 'Off');
    await press(r, 'Get today’s puzzles');
    expect(allText(r)).toContain(`Build ${build + 1} of InkCross is out. Tap More to get it.`);
    await press(r, 'Get today’s puzzles');
    expect(tablet.requests.filter(q => q.url === newest)).toHaveLength(1);
  });
});

test('many tags come in pages, and there is an end to them', async () => {
  const r = await openApp(new FakeTablet());
  await press(r, 'Try three samples');
  const {app}: typeof import('../src/app') = require('../src/app');
  const names = Array.from({length: 18}, (_, i) => `tag ${String.fromCharCode(97 + i)}`);
  for (const [i, e] of app.library.entries.entries()) {
    await act(() => app.setTags(e.id, names.slice(i * 6, i * 6 + 6)));
  }
  await press(r, 'Filter');
  const shown = () => buttons(r).filter(b => /^tag .+\(1\)$/.test(b)).length;
  expect(shown()).toBe(8);
  await press(r, 'Next  ›');
  await press(r, 'Next  ›');
  expect(shown()).toBe(2);
  await press(r, 'Back to your puzzles');
  await press(r, 'Edit');
  await typeText(r, 'one more');
  expect(buttons(r)).not.toContain('Add');
  expect(allText(r)).toContain('A puzzle can have 6 tags besides its difficulty.');
  // Difficulties always have room.
  await press(r, 'Hard');
  expect(app.library.entries.some(e => e.tags?.includes('Hard') && e.tags.length === 7)).toBe(true);
});

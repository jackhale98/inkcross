import {readdirSync, readFileSync} from 'fs';
import {join} from 'path';

import {FakeTablet, PRIVATE, STORAGE, type Behaviour} from './fakeTablet';

const fixture = (name: string) => new Uint8Array(readFileSync(join(__dirname, '../../../packages/core/test/fixtures', name)));
const DOCS = `${STORAGE}/Document/Crosswords`;
const NOTES = `${STORAGE}/Note/Crosswords`;
const LIBRARY = `${PRIVATE}/library/library.json`;

/** The app as it is after the tablet loads the plugin. The tablet keeps its files between loads. */
function load(tablet: FakeTablet, version = '0.1.0-1') {
  jest.resetModules();
  jest.doMock('react-native', () => ({NativeModules: {InkCrossNative: tablet.native}, Image: {resolveAssetSource: () => ({uri: ''})}}));
  jest.doMock('sn-plugin-lib', () => tablet.sdk);
  const {LibraryApp}: typeof import('../src/library/LibraryApp') = require('../src/library/LibraryApp');
  const {SupernoteHost}: typeof import('../src/host/SupernoteHost') = require('../src/host/SupernoteHost');
  let minutes = 0;
  return new LibraryApp(new SupernoteHost(), version, () => new Date(Date.UTC(2026, 11, 27, 10, minutes++)));
}

async function withPuzzles(how: Behaviour, ...names: string[]) {
  const tablet = new FakeTablet(how);
  names.forEach(n => tablet.putPuzzle(`${DOCS}/${n}`, fixture(n)));
  const app = load(tablet);
  await app.start();
  const said = await app.addPuzzles();
  return {tablet, app, said, id: app.library.entries[0]?.id ?? ''};
}
const ourNotes = (t: FakeTablet) => t.under(NOTES);

test('a new library is empty, asks for nothing, and takes the samples', async () => {
  const tablet = new FakeTablet();
  const app = load(tablet);
  expect(await app.start()).toEqual([]);
  expect(app.library.entries).toEqual([]);
  await app.addSamples();
  expect(app.library.entries.map(e => e.title)).toEqual(['Tiny One', 'Lunch Break', 'First Page']);
  expect(tablet.asked).toBe(0);
  const again = load(tablet);
  await again.start();
  expect(again.library).toEqual(app.library);
});

test('puzzle files are found, read once and left alone', async () => {
  const tablet = new FakeTablet();
  tablet.putPuzzle(`${DOCS}/fifteen.puz`, fixture('fifteen.puz'));
  tablet.putPuzzle(`${DOCS}/old/deep/nine.PUZ`, fixture('nine.puz'));
  tablet.putPuzzle(`${STORAGE}/INBOX/rebus.ipuz`, fixture('rebus.ipuz'));
  tablet.putPuzzle(`${STORAGE}/Document/copy of nine.puz`, fixture('nine.puz'));
  tablet.putPuzzle(`${STORAGE}/Document/Work/five.puz`, fixture('five.puz'));
  tablet.putPuzzle(`${DOCS}/web.puz`, fixture('other-web-page.puz'));
  tablet.putPuzzle(`${DOCS}/x.jpz`, fixture('other-jpz.jpz'));
  const before = new Map(tablet.files);
  const app = load(tablet);
  await app.start();
  const said = await app.addPuzzles();
  expect(app.library.entries).toHaveLength(4);
  expect(said[0]).toBe('Added 4 puzzles.');
  expect(said[1]).toBe('2 files could not be added:');
  expect(said.slice(2).join()).toMatch(/web\.puz: This is a web page.*x\.jpz: .*\.jpz puzzle/);
  before.forEach((f, path) => expect(tablet.files.get(path)).toBe(f));

  const read = jest.spyOn(tablet.native, 'readFile');
  expect(await app.addPuzzles()).toEqual(['No new puzzles. 2 files could not be read earlier, and have not changed.']);
  expect(read).not.toHaveBeenCalled();
  tablet.files.delete(`${DOCS}/web.puz`);
  tablet.files.delete(`${DOCS}/x.jpz`);
  expect(await app.addPuzzles()).toEqual(['No new puzzles. Everything in your folders is already here.']);
});

test('no files, too large files and refused permission are explained', async () => {
  const none = await withPuzzles({});
  expect(none.said).toEqual(['No puzzle files found. Copy .puz or .ipuz files, or a .zip with them, to a folder of the tablet, such as INBOX.']);
  none.tablet.put(`${DOCS}/huge.puz`, 'A'.repeat(8_000_000));
  expect((await none.app.addPuzzles())[1]).toMatch(/huge\.puz: .*larger than 5 MB/);
  const refused = await withPuzzles({refusePermission: true}, 'nine.puz');
  expect(refused.said[0]).toMatch(/Always allow/);
  await refused.app.addSamples();
  expect(await refused.app.open(refused.app.library.entries[0]!.id)).toMatchObject({kind: 'trouble', lines: [expect.stringMatching(/Always allow/)]});
});

test('a puzzle is printed into a note of its own, and the note opens', async () => {
  const {tablet, app, id} = await withPuzzles({}, 'fifteen.puz');
  expect(await app.open(id)).toEqual({kind: 'opened'});
  const path = `${NOTES}/First Page [xw-${id.slice(0, 6)}].note`;
  expect(ourNotes(tablet)).toEqual([path]);
  expect(tablet.notes.get(path)!.pages).toEqual([expect.stringMatching(/^png:\d+:.*\/print\/xw-/)]);
  expect(tablet.opened).toEqual([path]);
  expect(tablet.viewsClosed).toBe(1);
  // What was open before is saved first.
  expect(tablet.savedNotes).toEqual([`${STORAGE}/Note/Shopping.note`]);
  // The library already knew about the note when it opened.
  const kept = JSON.parse(tablet.text(LIBRARY)!).entries[0].note;
  expect(kept).toMatchObject({path, print: {pages: 1, width: 1404, height: 1872, style: 'one-page', grid: {rows: 15, cols: 15}}});
  expect(kept.print.grid.cell).toBeGreaterThanOrEqual(62);
});

test('a puzzle that needs more pages gets them, in order', async () => {
  const {tablet, app, id} = await withPuzzles({}, 'twenty-one.puz');
  expect(await app.open(id)).toEqual({kind: 'opened'});
  const [path] = ourNotes(tablet);
  expect(tablet.notes.get(path!)!.pages.map(p => p.slice(-5))).toEqual(['1.png', '2.png', '3.png']);
});

test('opening it again shows the same note with its ink, from the library or from the note itself', async () => {
  const {tablet, app, id} = await withPuzzles({}, 'nine.puz');
  await app.open(id);
  const [path] = ourNotes(tablet);
  tablet.notes.get(path!)!.ink.push('C', 'H', 'I', 'P');
  const before = JSON.stringify(tablet.notes.get(path!));

  // The note is open behind the library: nothing to do but get out of the way.
  expect(await app.open(id)).toEqual({kind: 'opened'});
  expect(tablet.opened).toHaveLength(1);
  tablet.current = `${STORAGE}/Note/Shopping.note`;
  const later = load(tablet);
  await later.start();
  expect(await later.open(id)).toEqual({kind: 'opened'});
  expect(tablet.opened).toEqual([path, path]);
  expect(ourNotes(tablet)).toEqual([path]);
  expect(JSON.stringify(tablet.notes.get(path!))).toBe(before);
});

test('two requests at once make one note', async () => {
  const {tablet, app, id} = await withPuzzles({}, 'nine.puz');
  expect(await Promise.all([app.open(id), app.open(id)])).toEqual([{kind: 'opened'}, {kind: 'opened'}]);
  expect(ourNotes(tablet)).toHaveLength(1);
  expect(tablet.notes.get(ourNotes(tablet)[0]!)!.pages).toHaveLength(1);
});

test('a note that was moved and renamed is still found', async () => {
  const {tablet, app, id} = await withPuzzles({}, 'nine.puz');
  await app.open(id);
  const moved = `${STORAGE}/Note/Holiday/Beach xw-${id.slice(0, 6)}.note`;
  tablet.rename(ourNotes(tablet)[0]!, moved);
  tablet.current = null;
  expect(await app.open(id)).toEqual({kind: 'opened'});
  expect(tablet.opened[1]).toBe(moved);
  expect(app.library.entries[0]!.note!.path).toBe(moved);
  expect(app.library.entries[0]!.note!.print).toBeDefined();
});

test('a note that is gone is only replaced after asking', async () => {
  const {tablet, app, id} = await withPuzzles({}, 'nine.puz');
  await app.open(id);
  tablet.notes.delete(ourNotes(tablet)[0]!);
  expect(await app.open(id)).toEqual({kind: 'lost-note'});
  expect(ourNotes(tablet)).toEqual([]);
  expect(await app.open(id, {again: true})).toEqual({kind: 'opened'});
  expect(ourNotes(tablet)).toHaveLength(1);
});

test('after the plugin is installed afresh, the puzzles and their notes come back', async () => {
  const {tablet, app, id} = await withPuzzles({}, 'nine.puz', 'fifteen.puz');
  await app.open(id);
  const before = app.library.entries;
  tablet.under(PRIVATE).forEach(p => tablet.files.delete(p));
  tablet.granted = false;
  tablet.current = null;

  const fresh = load(tablet, '0.2.0-9');
  expect(await fresh.start()).toEqual([]);
  // Trying the samples first must not cost the owner the rest.
  await fresh.addSamples();
  const said = await fresh.addPuzzles();
  // Two of the three samples are the very puzzles that were lost.
  expect(said.join(' ')).toMatch(/No new puzzles/);
  expect(fresh.library.entries).toHaveLength(3);
  expect(fresh.library.entries.find(e => e.id === id)!.note).toEqual(before.find(e => e.id === id)!.note);
  expect(await fresh.open(id)).toEqual({kind: 'opened'});
  expect(ourNotes(tablet)).toHaveLength(1);
});

test('with permission still there, everything is back at the first start', async () => {
  const {tablet, app} = await withPuzzles({}, 'nine.puz', 'fifteen.puz');
  tablet.under(PRIVATE).forEach(p => tablet.files.delete(p));
  const fresh = load(tablet);
  expect(await fresh.start()).toEqual(['Brought back 2 puzzles from the copy in Document/Crosswords/Backup.']);
  expect(fresh.library.entries).toEqual(app.library.entries);
});

test('without the library or the copy, a note is recognised by its code', async () => {
  const {tablet, app, id} = await withPuzzles({}, 'nine.puz');
  await app.open(id);
  [...tablet.under(PRIVATE), ...tablet.under(`${DOCS}/Backup`)].forEach(p => tablet.files.delete(p));
  const fresh = load(tablet);
  await fresh.start();
  await fresh.addPuzzles();
  expect(await fresh.open(id)).toEqual({kind: 'opened'});
  expect(ourNotes(tablet)).toHaveLength(1);
});

test('a damaged library is set aside and replaced by the copy', async () => {
  const {tablet} = await withPuzzles({}, 'nine.puz');
  tablet.put(LIBRARY, '{"schema":1,"entr');
  const app = load(tablet);
  expect((await app.start())[0]).toMatch(/Brought back 1 puzzle /);
  expect(tablet.under(`${PRIVATE}/library`).some(p => p.includes('library-damaged-'))).toBe(true);
});

test('a library or a copy from a newer version is never written over', async () => {
  const {tablet} = await withPuzzles({}, 'nine.puz');
  const newer = '{"schema":2,"entries":[]}';
  tablet.put(LIBRARY, newer);
  await expect(load(tablet).start()).rejects.toThrow(/newer version/);
  expect(tablet.text(LIBRARY)).toBe(newer);

  tablet.files.delete(LIBRARY);
  tablet.put(`${DOCS}/Backup/library.json`, newer);
  const app = load(tablet);
  await app.start();
  await app.addPuzzles();
  expect(app.library.entries).toHaveLength(1);
  expect(tablet.text(`${DOCS}/Backup/library.json`)).toBe(newer);
  expect((await app.writeCopy()).join()).toMatch(/newer version/);
});

test('hostile data in the copy is dropped', async () => {
  const {tablet} = await withPuzzles({}, 'nine.puz', 'five.puz');
  const [victim] = tablet.under(`${DOCS}/Backup/puzzles`);
  tablet.put(victim!, '{"schema":1,"id":"../../evil","cells":[]}');
  tablet.under(PRIVATE).forEach(p => tablet.files.delete(p));
  const app = load(tablet);
  expect((await app.start())[0]).toMatch(/Brought back 1 puzzle /);
  expect(tablet.touched.some(p => p.includes('evil'))).toBe(false);
});

test.each([
  ['refuses', {refusePrivatePictures: true}],
  ['leaves the page blank for', {blankPrivatePictures: true}],
] as [string, Behaviour][])('if the tablet %s pictures from our own folder, a shared one is used from then on', async (_, how) => {
  const {tablet, app} = await withPuzzles(how, 'nine.puz', 'five.puz');
  const [first, second] = app.library.entries;
  expect(await app.open(first!.id)).toEqual({kind: 'opened'});
  const note = tablet.notes.get(tablet.opened[0]!)!;
  expect(note.pages[0]).toMatch(/Document\/Crosswords\/Pages/);
  const aside = ourNotes(tablet).filter(p => p.includes('unfinished'));
  expect(aside).toHaveLength(how.blankPrivatePictures ? 1 : 0);

  const tries = jest.spyOn(tablet.sdk.PluginFileAPI, 'createNote');
  const later = load(tablet);
  await later.start();
  expect(await later.open(second!.id)).toEqual({kind: 'opened'});
  expect(tries).toHaveBeenCalledTimes(1);
});

test('a note that is already there is never replaced or renamed', async () => {
  const {tablet, app, id} = await withPuzzles({}, 'nine.puz');
  const code = `xw-${id.slice(0, 6)}`;
  await app.open(id);
  const [path] = ourNotes(tablet);
  // The library forgets, and the note loses its code, but another note takes the very same name.
  tablet.rename(path!, `${NOTES}/x.note`);
  jest.spyOn(tablet.native, 'listFiles').mockResolvedValue([]);
  tablet.notes.set(path!, {pages: ['mine'], ink: ['mine'], saved: [], layers: []});
  app.library = {...app.library, entries: app.library.entries.map(({note: _gone, ...e}) => e)};
  expect(await app.open(id)).toEqual({kind: 'opened'});
  expect(tablet.notes.get(path!)).toMatchObject({pages: ['mine'], ink: ['mine']});
  expect(tablet.opened[1]).toBe(`${NOTES}/Lunch Break [${code}] 2.note`);
});

test('large grids ask first, and impossible ones say why', async () => {
  const {tablet, app} = await withPuzzles({});
  const ipuz = (side: number) =>
    Buffer.from(JSON.stringify({version: 'http://ipuz.org/v2', kind: ['http://ipuz.org/crossword#1'], title: `Wide ${side}`, dimensions: {width: side, height: side}, puzzle: Array.from({length: side}, (_, r) => Array.from({length: side}, (_c, c) => (r === 0 && c === 0 ? 1 : 0))), clues: {Across: [[1, 'One']], Down: [[1, 'One']]}}));
  tablet.putPuzzle(`${DOCS}/a.ipuz`, ipuz(22));
  tablet.putPuzzle(`${DOCS}/b.ipuz`, ipuz(40));
  await app.addPuzzles();
  const id = (title: string) => app.library.entries.find(e => e.title === title)!.id;
  expect(await app.open(id('Wide 22'))).toMatchObject({kind: 'small-squares', squareMm: expect.any(Number)});
  expect(ourNotes(tablet)).toEqual([]);
  expect(await app.open(id('Wide 22'), {smallIsFine: true})).toEqual({kind: 'opened'});
  expect(await app.open(id('Wide 40'))).toMatchObject({kind: 'trouble', lines: [expect.stringMatching(/too small to write in/)]});
});

test('if the tablet closes the plugin, the next start says during what', async () => {
  const {tablet, app, id} = await withPuzzles({hangs: 'createNote'}, 'nine.puz');
  app.open(id).catch(() => undefined);
  await new Promise(resolve => setImmediate(() => setImmediate(resolve)));
  const next = load(tablet);
  expect((await next.start()).join()).toMatch(/busy \(create the note\)/);
  const newVersion = load(tablet, '0.1.1-2');
  expect(await newVersion.start()).toEqual([]);
});

test('a note left half made is set aside, not opened as if it were whole', async () => {
  const {tablet, app, id} = await withPuzzles({hangs: 'insertNotePage'}, 'twenty-one.puz');
  app.open(id).catch(() => undefined);
  await new Promise(resolve => setImmediate(() => setImmediate(resolve)));
  const [half] = ourNotes(tablet);
  expect(tablet.notes.get(half!)!.pages).toHaveLength(1);
  tablet.how = {};
  const next = load(tablet);
  await next.start();
  expect(await next.open(id)).toEqual({kind: 'opened'});
  expect(tablet.notes.get(tablet.opened[0]!)!.pages).toHaveLength(3);
  expect(ourNotes(tablet)).toHaveLength(2);
  expect(ourNotes(tablet).some(p => p.includes('unfinished'))).toBe(true);
});

test('a call that never answers ends in a message, and the puzzle can be tried again', async () => {
  const {tablet, app, id} = await withPuzzles({hangs: 'createNote'}, 'nine.puz');
  let result: unknown;
  app.open(id).then(r => (result = r));
  for (let i = 0; i < 60 && !result; i++) {
    await new Promise(resolve => setImmediate(resolve));
    tablet.runOutOfTime();
  }
  expect(result).toMatchObject({kind: 'trouble', lines: ['The note could not be made.', expect.stringMatching(/did not finish/)]});
  tablet.how = {};
  expect(await app.open(id)).toEqual({kind: 'opened'});
});

test('if the note will not open, the owner learns where it is', async () => {
  const {app, id} = await withPuzzles({refuseOpen: true}, 'nine.puz');
  expect(await app.open(id)).toMatchObject({kind: 'trouble', lines: [expect.any(String), expect.stringMatching(/^Note\/Crosswords\/Lunch Break/), expect.any(String)]});
});

test('the report names no puzzle and no note', async () => {
  const {tablet, app, id} = await withPuzzles({}, 'nine.puz');
  await app.open(id);
  expect((await app.writeReport())[1]).toBe('Document/Crosswords/InkCross report.txt');
  const text = tablet.text(`${DOCS}/InkCross report.txt`)!;
  expect(text).toContain('create the note');
  expect(text).toContain('"started": 1');
  expect(text).not.toMatch(/Lunch|Shopping|nine\.puz/);
});

test('only our own folders are ever written to', async () => {
  const {tablet, app} = await withPuzzles({}, 'nine.puz', 'twenty-one.puz');
  for (const e of app.library.entries) {
    await app.open(e.id);
  }
  await app.writeCopy();
  await app.writeReport();
  const outside = tablet.touched.filter(p => ![`${PRIVATE}/`, `${DOCS}/`, `${NOTES}/`].some(f => p.startsWith(f)));
  expect(outside).toEqual([]);
  expect(tablet.notes.get(`${STORAGE}/Note/Shopping.note`)).toMatchObject({pages: ['style_white'], ink: ['milk'], saved: []});
});

test('what the owner chose and their tags survive a fresh install', async () => {
  const {tablet, app, id} = await withPuzzles({}, 'nine.puz');
  await app.choose({folder: 'Puzzles', text: 'large'});
  await app.setTags(id, ['hard', ' rainy  day ']);
  await app.backUp();
  tablet.under(PRIVATE).filter(p => p.includes('/library/')).forEach(p => tablet.files.delete(p));
  const fresh = load(tablet);
  await fresh.start();
  expect(fresh.settings).toEqual({folder: 'Puzzles', text: 'large'});
  expect(fresh.library.entries[0]!.tags).toEqual(['Hard', 'rainy day']);
  // A choice made here is newer than the copy.
  await fresh.choose({text: 'small'});
  expect((await fresh.start(), fresh.settings.text)).toBe('small');
  const later = load(tablet);
  await later.start();
  expect(later.settings.text).toBe('small');
});

describe('moving notes to another folder', () => {
  const started = async (how: Behaviour = {}) => {
    const s = await withPuzzles(how, 'nine.puz', 'five.puz', 'fifteen.puz');
    for (const e of s.app.library.entries) {
      await s.app.open(e.id);
    }
    await s.app.openSheet();
    // The owner goes back to a note of their own.
    s.tablet.current = `${STORAGE}/Note/Shopping.note`;
    await s.app.choose({folder: 'Puzzles/Daily'});
    return s;
  };
  const inks = (t: FakeTablet) => [...t.notes.values()].map(n => JSON.stringify(n)).sort();
  const there = `${STORAGE}/Note/Puzzles/Daily`;

  test('takes all of them, with everything in them', async () => {
    const {tablet, app} = await started();
    const before = inks(tablet);
    expect(app.strays).toBe(4);
    expect(await app.moveNotes()).toEqual(['Moved 4 notes to Note/Puzzles/Daily.']);
    expect(ourNotes(tablet)).toEqual([]);
    expect(tablet.under(there)).toHaveLength(4);
    expect(inks(tablet)).toEqual(before);
    expect(app.strays).toBe(0);
    expect(await app.moveNotes()).toEqual(['All your notes are there already.']);
    const later = load(tablet);
    await later.start();
    const prints = tablet.notes.size;
    for (const e of later.library.entries) {
      expect(await later.open(e.id)).toEqual({kind: 'opened'});
      expect(tablet.current).toMatch(/\/Note\/Puzzles\/Daily\//);
    }
    expect(await later.openSheet()).toEqual({kind: 'opened'});
    expect(tablet.notes.size).toBe(prints);
  });

  test('never replaces a note, and leaves notes in folders inside the new one', async () => {
    const {tablet, app} = await started();
    const [a, b] = app.library.entries.map(e => e.note!.path) as [string, string];
    const name = (p: string) => p.slice(p.lastIndexOf('/') + 1);
    tablet.notes.set(`${there}/${name(a)}`, {pages: ['another'], ink: ['precious'], saved: [], layers: []});
    tablet.rename(b, `${there}/Easy ones/${name(b)}`);
    expect(await app.moveNotes()).toEqual(['Moved 3 notes to Note/Puzzles/Daily.']);
    expect(tablet.notes.get(`${there}/${name(a)}`)!.ink).toEqual(['precious']);
    expect(app.library.entries[0]!.note!.path).toBe(`${there}/${name(a).replace('.note', ' 2.note')}`);
    expect(app.library.entries[1]!.note!.path).toBe(`${there}/Easy ones/${name(b)}`);
  });

  test('and the last step looks again, because a rename would replace the other note', async () => {
    const {tablet, app} = await started();
    const [a, b] = app.library.entries.map(e => e.note!.path) as [string, string];
    const before = inks(tablet);
    const {SupernoteHost}: typeof import('../src/host/SupernoteHost') = require('../src/host/SupernoteHost');
    await expect(new SupernoteHost().moveNote(a, b)).rejects.toThrow(/already a note/);
    expect(inks(tablet)).toEqual(before);
  });

  test('leaves the open note, and everything when it cannot tell which that is', async () => {
    const {tablet, app} = await started();
    const open = app.library.entries[2]!.note!.path;
    tablet.current = open;
    const said = await app.moveNotes();
    expect(said).toEqual(['Moved 3 notes to Note/Puzzles/Daily.', expect.stringMatching(/open right now stayed/)]);
    expect(ourNotes(tablet)).toEqual([open]);
    expect(app.strays).toBe(1);

    const other = await started();
    other.tablet.how = {fails: 'getCurrentFilePath'};
    expect((await other.app.moveNotes())[0]).toMatch(/moved nothing/);
    expect(ourNotes(other.tablet)).toHaveLength(4);
  });

  test('says so when the tablet refuses, and forgets notes that are gone', async () => {
    const {tablet, app} = await started();
    tablet.notes.delete(app.library.entries[0]!.note!.path);
    tablet.how = {refuseRename: true};
    expect(await app.moveNotes()).toEqual(['3 notes could not be moved. Nothing in them has changed.']);
    expect(ourNotes(tablet)).toHaveLength(3);
    tablet.how = {};
    expect(await app.moveNotes()).toEqual(['Moved 3 notes to Note/Puzzles/Daily.']);
    expect(app.strays).toBe(0);
    expect(await app.open(app.library.entries[0]!.id)).toEqual({kind: 'lost-note'});
  });

  test('to Note itself', async () => {
    const {tablet, app} = await started();
    await app.choose({folder: ''});
    expect(await app.moveNotes()).toEqual(['Moved 4 notes to Note.']);
    expect(tablet.under(`${STORAGE}/Note`).every(p => p.split('/').length === `${STORAGE}/Note/x`.split('/').length)).toBe(true);
  });
});

describe('puzzle files anywhere', () => {
  // Two puzzles with the same grid and clues are the same one, whatever their titles say.
  const ipuz = (title: string) => Buffer.from(JSON.stringify({version: 'http://ipuz.org/v2', kind: ['http://ipuz.org/crossword#1'], title, dimensions: {width: 2, height: 2}, puzzle: [[1, 2], [3, 0]], solution: [['A', 'B'], ['C', 'D']], clues: {Across: [[1, title], [3, 'x']], Down: [[1, 'x'], [2, 'x']]}}));

  test('are found in every folder that a plugin may read, on cards, and in .zip files', async () => {
    const tablet = new FakeTablet();
    tablet.cards = [{id: '1A2B-3C4D', name: 'SD card'}];
    const places = ['Note/Puzzles', 'MyStyle', 'EXPORT/a/b', 'SCREENSHOT', 'Document/Books/Old/Older', 'INBOX/pack.zip!/2025'].map(p => `${STORAGE}/${p}`);
    places.push('/storage/1A2B-3C4D', '/storage/1A2B-3C4D/x/pack.zip!');
    places.forEach((p, i) => tablet.putPuzzle(`${p}/${i}.ipuz`, ipuz(`No. ${i}`)));
    // Not ours to look into, and not in the tablet.
    tablet.putPuzzle(`${STORAGE}/Download/no.ipuz`, ipuz('No'));
    tablet.putPuzzle('/storage/9999-0000/no.ipuz', ipuz('No'));
    const app = load(tablet);
    await app.start();
    tablet.touched = [];
    expect(await app.addPuzzles()).toEqual([`Added ${places.length} puzzles.`]);
    expect(app.library.entries.map(e => e.title).sort()).toEqual(places.map((_, i) => `No. ${i}`));
    expect(tablet.touched.filter(p => p.endsWith('.ipuz'))).toEqual([]);
  });

  test('are only added after a question when there are many, folder by folder', async () => {
    const tablet = new FakeTablet();
    const put = (folder: string, from: number, n: number) => Array.from({length: n}, (_, i) => tablet.putPuzzle(`${folder}/${from + i}.ipuz`, ipuz(`No. ${from + i}`)));
    put(`${STORAGE}/Document/Big`, 1000, 210);
    put(`${STORAGE}/Document/Big/pack.zip!/deep/inside`, 100, 4);
    put(`${STORAGE}/INBOX`, 1, 2);
    const app = load(tablet);
    await app.start();
    expect(await app.addPuzzles()).toEqual([]);
    expect(app.library.entries).toEqual([]);
    const [big, zip, inbox] = [{folder: `${STORAGE}/Document/Big`, files: 210}, {folder: `${STORAGE}/Document/Big/pack.zip`, files: 4}, {folder: `${STORAGE}/INBOX`, files: 2}];
    expect(app.newFiles).toEqual([big, zip, inbox]);
    expect(await app.addPuzzles(undefined, {folder: zip!.folder})).toEqual(['Added 4 puzzles.']);
    expect(app.newFiles).toEqual([big, inbox]);
    expect(await app.addPuzzles(undefined, {folder: big!.folder})).toEqual(['Added 200 puzzles.']);
    expect(app.newFiles).toEqual([{...big, files: 10}, inbox]);
    // What is left is not many any more.
    expect(await app.addPuzzles()).toEqual(['Added 12 puzzles.']);
    expect(app.newFiles).toEqual([]);
    put(`${STORAGE}/INBOX`, 3000, 230);
    expect(await app.addPuzzles()).toEqual([]);
    expect(await app.addPuzzles(undefined, {all: true})).toEqual(['Added 200 puzzles. There are 30 more. To add them, look everywhere again.']);
  });

  test('that cannot be read are mentioned once, and again when they change', async () => {
    const tablet = new FakeTablet();
    tablet.putPuzzle(`${STORAGE}/INBOX/a.jpz`, fixture('other-jpz.jpz'));
    const app = load(tablet);
    await app.start();
    expect(await app.addPuzzles()).toEqual(['1 file could not be added:', expect.stringMatching(/^a\.jpz: /)]);
    const later = load(tablet);
    await later.start();
    expect(await later.addPuzzles()).toEqual(['No new puzzles. 1 file could not be read earlier, and has not changed.']);
    tablet.putPuzzle(`${STORAGE}/INBOX/a.jpz`, fixture('nine.puz'));
    expect(await later.addPuzzles()).toEqual(['Added 1 puzzle.']);
  });
});

describe('the list of puzzle files', () => {
  const x = Buffer.from('not read here');

  test('never leads out of the places that a plugin may read', async () => {
    const tablet = new FakeTablet();
    tablet.putPuzzle(`${STORAGE}/Download/a.puz`, x);
    tablet.putPuzzle(`${STORAGE}/INBOX/a.puz`, x);
    const app = load(tablet);
    await app.start();
    for (const path of [`${STORAGE}/Download`, STORAGE, '/storage/9999-0000', PRIVATE, `${STORAGE}/INBOXES`, `${STORAGE}/INBOX/gone`, '']) {
      expect((await app.look(path)).shelf).toMatchObject({path: '', files: [], folders: [{name: 'INBOX'}, {name: 'Note'}]});
    }
    expect((await app.look()).shelf).toMatchObject({path: `${STORAGE}/INBOX`, up: '', files: [{name: 'a.puz'}]});
  });

  test('opens a folder whose name ends like a .zip, and sorts without looking at capitals', async () => {
    const tablet = new FakeTablet();
    ['b.puz', 'A.puz', 'c.puz', 'Old.zip/z.puz', 'new.zip!/n.puz'].forEach(p => tablet.putPuzzle(`${STORAGE}/INBOX/${p}`, x));
    const app = load(tablet);
    await app.start();
    const {shelf} = await app.look();
    expect(shelf!.files.map(f => f.name)).toEqual(['A.puz', 'b.puz', 'c.puz']);
    expect(shelf!.folders).toEqual([{path: `${STORAGE}/INBOX/new.zip`, name: 'new.zip', files: 1}, {path: `${STORAGE}/INBOX/Old.zip`, name: 'Old.zip'}]);
    expect((await app.look(`${STORAGE}/INBOX/Old.zip`)).shelf).toMatchObject({up: `${STORAGE}/INBOX`, files: [{name: 'z.puz'}]});
    expect((await app.look(`${STORAGE}/INBOX/new.zip`)).shelf).toMatchObject({up: `${STORAGE}/INBOX`, files: [{name: 'n.puz'}]});
  });

  test('only opens what is picked, and looks through nothing for it', async () => {
    const tablet = new FakeTablet();
    ['nine.puz', 'five.puz'].forEach(n => tablet.putPuzzle(`${STORAGE}/INBOX/${n}`, fixture(n)));
    const app = load(tablet);
    await app.start();
    const {shelf} = await app.look();
    const [list, read] = [jest.spyOn(tablet.native, 'listFiles'), jest.spyOn(tablet.native, 'readFile')];
    expect(await app.addPicked(shelf!.files.slice(0, 1), true)).toEqual(['Added “Tiny One”.']);
    expect(list).not.toHaveBeenCalled();
    expect(read.mock.calls.map(c => c[0])).toEqual([`${STORAGE}/INBOX/five.puz`]);
    expect(await app.addPicked(shelf!.files.slice(0, 1), true)).toEqual(['“Tiny One” is in your library already.']);
    // Looking everywhere knows about it too.
    expect(await app.addPuzzles()).toEqual(['Added 1 puzzle.']);
  });

  test('knows files that an earlier build read only as read', async () => {
    const {statesOf} = require('../src/library/picker') as typeof import('../src/library/picker');
    const file = {path: '/a', name: 'a', size: 1, modified: 2};
    const with_ = (seen: object, removed: string[] = []) => statesOf({schema: 1, entries: [], removed, seen: {'/a': {size: 1, modified: 2, ...seen}}}, [file]).get('/a');
    expect([with_({}), with_({failed: true}), with_({id: 'x'}, ['x']), with_({id: 'x'}), with_({size: 3}), with_({modified: 3})]).toEqual(['read', 'failed', 'deleted', 'new', 'new', 'new']);
  });
});

describe('a puzzle that is put away', () => {
  const copyOf = (t: FakeTablet) => JSON.parse(t.text(`${DOCS}/Backup/library.json`)!) as {entries: {id: string; archived?: true}[]; removed: string[]};
  const forgetInstall = (t: FakeTablet) => t.under(PRIVATE).filter(p => p.includes('/library/')).forEach(p => t.files.delete(p));

  /** The files are read by name, so the five by five comes first. */
  const put = async (...names: string[]) => {
    const s = await withPuzzles({}, ...names);
    return {...s, id: s.app.library.entries.find(e => e.title === 'Lunch Break')!.id};
  };

  test('into the archive keeps everything, also in the copy, and comes back', async () => {
    const {tablet, app, id} = await put('nine.puz', 'five.puz');
    await app.open(id);
    await app.setTags(id, ['Hard']);
    const before = app.library.entries.find(e => e.id === id)!;
    expect(await app.archive([id], true)).toEqual(['Archived “Lunch Break”. To see it again, tap Filter and then Archived.']);
    expect(app.library.entries.find(e => e.id === id)).toEqual({...before, archived: true});
    forgetInstall(tablet);
    const fresh = load(tablet);
    await fresh.start();
    expect(fresh.library.entries.find(e => e.id === id)!.archived).toBe(true);
    expect(await fresh.open(id)).toEqual({kind: 'opened'});
    expect(await fresh.archive([id], false)).toEqual(['“Lunch Break” is back in the list.']);
    expect(copyOf(tablet).entries.some(e => e.archived)).toBe(false);
  });

  test('for good leaves its note and its file alone, and says where the note is', async () => {
    const {tablet, app, id} = await put('nine.puz', 'five.puz');
    await app.open(id);
    const [path] = ourNotes(tablet);
    const [note, file] = [JSON.stringify(tablet.notes.get(path!)), tablet.text(`${DOCS}/nine.puz`)];
    tablet.touched = [];
    const said = await app.remove([id]);
    expect(said).toEqual(['Deleted “Lunch Break”.', expect.stringMatching(/still there.*own file list/), expect.stringMatching(/^Note\/Crosswords\/Lunch Break/)]);
    expect([JSON.stringify(tablet.notes.get(path!)), tablet.text(`${DOCS}/nine.puz`)]).toEqual([note, file]);
    expect(tablet.touched.filter(p => p.endsWith('.note') || p.endsWith('.puz'))).toEqual([]);
    expect(app.library.entries.map(e => e.title)).toEqual(['Tiny One']);
    // Neither the plugin's folder nor the copy still holds the puzzle.
    expect(tablet.under(STORAGE).concat(tablet.under(PRIVATE)).filter(p => p.endsWith(`${id}.json`)).map(p => tablet.text(p))).toEqual(['', '']);
    expect(await app.open(id)).toMatchObject({kind: 'trouble', lines: [expect.stringMatching(/no longer in the library/)]});
    expect((await app.remove([app.library.entries[0]!.id]))).toEqual(['Deleted “Tiny One”.']);
  });

  test('for good never comes back by itself: not at a start, not from the copy, and not after a new install', async () => {
    const {tablet, app, id} = await put('nine.puz', 'five.puz');
    await app.remove([id]);
    const again = load(tablet);
    expect(await again.start()).toEqual([]);
    expect(await again.addPuzzles()).toEqual(['No new puzzles. Everything in your folders is already here.']);
    expect(again.library.entries).toHaveLength(1);
    forgetInstall(tablet);
    const fresh = load(tablet);
    expect(await fresh.start()).toEqual(['Brought back 1 puzzle from the copy in Document/Crosswords/Backup.']);
    expect(fresh.library).toMatchObject({entries: [{title: 'Tiny One'}], removed: [id]});
  });

  test('for good without permission for files stays away once the copy can be read', async () => {
    const {tablet, app, id} = await put('nine.puz', 'five.puz');
    await app.backUp();
    tablet.granted = false;
    const later = load(tablet);
    await later.start();
    await later.remove([id]);
    expect(copyOf(tablet).entries).toHaveLength(2);
    tablet.granted = true;
    const last = load(tablet);
    expect(await last.start()).toEqual([]);
    await last.backUp();
    expect(copyOf(tablet)).toMatchObject({entries: [{title: 'Tiny One'}], removed: [id]});
  });

  test('comes back from its file when the owner says so, with its old note', async () => {
    const {tablet, app: before, id} = await put('nine.puz', 'five.puz');
    await before.open(id);
    await before.remove([id]);
    const app = load(tablet);
    await app.start();
    // The same file, in two other places.
    tablet.putPuzzle(`${DOCS}/again/nine.puz`, fixture('nine.puz'));
    tablet.putPuzzle(`${STORAGE}/INBOX/nine.puz`, fixture('nine.puz'));
    tablet.putPuzzle(`${DOCS}/fifteen.puz`, fixture('fifteen.puz'));
    expect(await app.addPuzzles()).toEqual(['Added 1 puzzle.', '1 puzzle in your folders is one that you deleted from InkCross.']);
    expect(app.deletedFiles).toHaveLength(1);
    expect(await app.addDeleted()).toEqual(['Added “Lunch Break”.']);
    expect(app.library).toMatchObject({removed: []});
    expect(app.deletedFiles).toEqual([]);
    expect(await app.open(id)).toEqual({kind: 'opened'});
    expect(ourNotes(tablet)).toHaveLength(1);
    // And from now on the copy has it again.
    await app.backUp();
    forgetInstall(tablet);
    const fresh = load(tablet);
    await fresh.start();
    expect(fresh.library.entries.map(e => e.title).sort()).toEqual(['First Page', 'Lunch Break', 'Tiny One']);
  });

  test('works for many at once', async () => {
    const {tablet, app} = await withPuzzles({}, 'nine.puz', 'five.puz', 'fifteen.puz');
    const ids = app.library.entries.map(e => e.id);
    await app.open(ids[0]!);
    await app.open(ids[1]!);
    expect(await app.archive(ids, true)).toEqual(['Archived 3 puzzles. To see them again, tap Filter and then Archived.']);
    expect(await app.archive(ids, false)).toEqual(['3 puzzles are back in the list.']);
    expect(await app.remove(ids)).toEqual(['Deleted 3 puzzles.', expect.stringMatching(/^2 of them have a note, and those are still there/)]);
    expect(ourNotes(tablet)).toHaveLength(2);
    expect(app.library).toMatchObject({entries: [], removed: ids});
  });
});

describe('notes on an SD card', () => {
  const CARD = {id: '1A2B-3C4D', name: 'SD card'};
  const on = (t: FakeTablet) => t.under(`/storage/${CARD.id}`);
  const withCard = async (...names: string[]) => {
    const s = await withPuzzles({}, ...names);
    s.tablet.cards = [CARD];
    return s;
  };

  test('are made, opened and found there', async () => {
    const {tablet, app, id} = await withCard('nine.puz');
    expect(await app.cards()).toEqual([CARD]);
    tablet.notes.set(`/storage/${CARD.id}/Books/x.note`, tablet.notes.get(tablet.current!)!);
    expect(await app.folders({card: CARD.id, folder: ''})).toEqual({names: ['Books']});
    await app.choose({card: CARD.id, folder: 'Puzzles/Daily'});
    expect(await app.open(id)).toEqual({kind: 'opened'});
    const path = tablet.current!;
    expect(path).toMatch(/^\/storage\/1A2B-3C4D\/Puzzles\/Daily\/Lunch Break/);
    // Moved on the card, then to the tablet, both by the owner.
    for (const to of [`/storage/${CARD.id}/Elsewhere/Break [${/xw-\w+/.exec(path)![0]}].note`, `${STORAGE}/Note/Break [${/xw-\w+/.exec(path)![0]}].note`]) {
      tablet.rename(app.library.entries[0]!.note!.path, to);
      const later = load(tablet);
      await later.start();
      expect(await later.open(id)).toEqual({kind: 'opened'});
      expect(tablet.current).toBe(to);
      await app.patch(id, {note: later.library.entries[0]!.note!});
    }
    expect(tablet.touched.filter(p => p.startsWith('/storage/1A2B')).every(p => p.startsWith(`/storage/${CARD.id}/Puzzles/Daily/`))).toBe(true);
  });

  test('wait for the card, and nothing is printed or moved without it', async () => {
    const {tablet, app, id} = await withCard('nine.puz', 'five.puz');
    await app.choose({card: CARD.id, folder: 'Puzzles'});
    await app.open(id);
    await app.openSheet();
    const before = [...app.library.entries];
    const notes = tablet.notes.size;
    // Another card does not count.
    tablet.cards = [{id: '9999-0000', name: 'SD card'}];
    tablet.current = null;
    expect(await app.open(id)).toEqual({kind: 'lost-note', out: true});
    for (const said of [await app.open(before[1]!.id), await app.open(id, {again: true})]) {
      expect(said).toMatchObject({kind: 'trouble', lines: [expect.any(String), expect.stringMatching(/^New notes go to an SD card that is not in the tablet/)]});
    }
    expect(await app.openSheet()).toMatchObject({kind: 'trouble', lines: [expect.stringMatching(/letter sheet is on an SD card/)]});
    expect(await app.moveNotes()).toEqual([expect.stringMatching(/not in the tablet, so InkCross moved nothing/)]);
    expect(await app.folders({card: CARD.id, folder: ''})).toEqual({problem: 'This SD card is not in the tablet.'});
    expect(app.library.entries).toEqual(before);
    tablet.cards = [CARD];
    expect(await app.open(id)).toEqual({kind: 'opened'});
    expect(await app.openSheet()).toEqual({kind: 'opened'});
    expect(tablet.notes.size).toBe(notes);
  });

  test('and those on the tablet are never mixed up when notes are moved', async () => {
    const {tablet, app} = await withCard('nine.puz', 'five.puz', 'fifteen.puz');
    const [a, b, c] = app.library.entries.map(e => e.id) as [string, string, string];
    await app.open(a);
    await app.choose({card: CARD.id, folder: 'One'});
    await app.open(b);
    await app.choose({card: CARD.id, folder: 'Two'});
    tablet.current = `${STORAGE}/Note/Shopping.note`;
    expect([app.strays, app.apart]).toEqual([1, 1]);
    const pathOf = (id: string) => app.library.entries.find(e => e.id === id)!.note?.path;
    const first = pathOf(a);
    expect(await app.moveNotes()).toEqual(['Moved 1 note to SD card/Two.']);
    expect([pathOf(a), on(tablet).length, tablet.under(`/storage/${CARD.id}/Two`).length]).toEqual([first, 1, 1]);
    // Moved by the owner: found, and in the right place already.
    tablet.rename(first!, `/storage/${CARD.id}/Two/Lunch [${/xw-\w+/.exec(first!)![0]}].note`);
    expect(await app.moveNotes()).toEqual(['All your notes are there already.']);
    expect([app.strays, app.apart]).toEqual([0, 0]);
    await app.choose({card: undefined, folder: 'Crosswords'});
    expect([app.strays, app.apart]).toEqual([0, 2]);
    expect(await app.moveNotes()).toEqual(['All your notes are there already.']);
    await app.open(c);
    expect(tablet.current).toMatch(/\/Note\/Crosswords\//);
    expect(on(tablet)).toHaveLength(2);
  });

  test('that were left half made are still recognised when the card is back', async () => {
    const {tablet, app, id} = await withCard('nine.puz');
    await app.choose({card: CARD.id, folder: 'Puzzles'});
    tablet.how = {hangs: 'createNote'};
    app.open(id);
    await new Promise(r => setTimeout(r, 50));
    const {path} = JSON.parse(tablet.text(`${PRIVATE}/printing.json`)!) as {path: string};
    tablet.notes.set(path, {pages: [], ink: [], saved: [], layers: []});
    tablet.how = {};
    tablet.cards = [];
    const without = load(tablet);
    await without.start();
    await without.open(id);
    tablet.cards = [CARD];
    const back = load(tablet);
    await back.start();
    expect(await back.open(id)).toEqual({kind: 'opened'});
    expect(on(tablet).filter(p => p.includes('unfinished'))).toHaveLength(1);
    expect(tablet.notes.get(tablet.current!)!.pages).toHaveLength(1);
  });
});

test('calls that crash the plugin host, and calls that delete, are not in the app', () => {
  const files = ['src', 'src/check', 'src/host', 'src/library', 'src/screens'].flatMap(d =>
    readdirSync(join(__dirname, '..', d)).filter(f => /\.tsx?$/.test(f)).map(f => join(__dirname, '..', d, f)),
  );
  const crash = /getExternalDirPath|getFileList|getImageList|[sS]electFile|FileSelector/;
  const change = /deleteFile|deleteDir|removeNotePage|delete\w*Elements|modify\w*Elements|replaceElements|modifyLasso|deleteLasso|resizeLasso|clearLayerElements|deleteLayers|modifyLayers/;
  const clears: string[] = [];
  for (const file of [...files, join(__dirname, '../App.tsx'), join(__dirname, '../index.js')]) {
    const text = readFileSync(file, 'utf8');
    expect(text).not.toMatch(crash);
    clears.push(...text.split('\n').filter(line => change.test(line)));
  }
  // The one exception, on our own layer. check.test.ts says what it may touch.
  expect(clears).toHaveLength(1);
  expect(clears[0]).toContain("'clear the old marks'");
});

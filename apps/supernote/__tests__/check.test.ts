import {cellBox, type GridGeometry, type InkStroke, type Puzzle} from '@inkcross/core';
import {readFileSync} from 'fs';
import {join} from 'path';

import {FakeTablet, PRIVATE, STORAGE, type Behaviour} from './fakeTablet';

const CORE = join(__dirname, '../../../packages/core/test');
const fixture = (name: string) => new Uint8Array(readFileSync(join(CORE, 'fixtures', name)));
const COPY = `${STORAGE}/Document/Crosswords/Backup`;

/** One real person's alphabet, twice. The first helps to teach, the second to solve. */
const HAND = (JSON.parse(readFileSync(join(CORE, 'letters.json'), 'utf8')) as {letters: {letter: string; strokes: number[][]}[]}).letters;
const BY_LETTER = new Map<string, number[][][]>();
HAND.forEach(l => BY_LETTER.set(l.letter, [...(BY_LETTER.get(l.letter) ?? []), l.strokes]));

/** A letter written into a square, about as large as people write. */
function inSquare(grid: GridGeometry, cell: number, letter: string, time = 1): InkStroke[] {
  const strokes = BY_LETTER.get(letter)![time]!;
  const all = strokes.flat();
  const xs = all.filter((_, i) => i % 2 === 0);
  const ys = all.filter((_, i) => i % 2 === 1);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - left, Math.max(...ys) - top];
  const scale = (grid.cell * 0.66) / Math.max(w, h);
  const box = cellBox(grid, cell);
  const x0 = (box.left + box.right - w * scale) / 2;
  const y0 = (box.top + box.bottom - h * scale) / 2;
  return strokes.map((s, n) => ({
    id: `${n}`,
    points: s.flatMap((v, i) => (i % 2 ? [] : [{x: x0 + (v - left) * scale, y: y0 + (s[i + 1]! - top) * scale}])),
  }));
}

/** The plugin as it is after the tablet loads it. The tablet keeps its files between loads. */
function load(tablet: FakeTablet) {
  jest.resetModules();
  jest.doMock('react-native', () => ({NativeModules: {InkCrossNative: tablet.native}, Image: {resolveAssetSource: () => ({uri: ''})}}));
  jest.doMock('sn-plugin-lib', () => tablet.sdk);
  const {LibraryApp}: typeof import('../src/library/LibraryApp') = require('../src/library/LibraryApp');
  const {SupernoteHost}: typeof import('../src/host/SupernoteHost') = require('../src/host/SupernoteHost');
  const {SupernotePage, penUp}: typeof import('../src/host/SupernotePage') = require('../src/host/SupernotePage');
  const {Checker}: typeof import('../src/check/Checker') = require('../src/check/Checker');
  let minutes = 0;
  const now = () => new Date(Date.UTC(2026, 11, 27, 10, minutes++));
  const app = new LibraryApp(new SupernoteHost(), '0.1.0-3', now);
  tablet.penUp = penUp;
  return {app, checker: new Checker(app, new SupernotePage(), now)};
}

async function solving(name = 'nine.puz', how: Behaviour = {}) {
  const tablet = new FakeTablet(how);
  tablet.putPuzzle(`${STORAGE}/INBOX/${name}`, fixture(name));
  const {app, checker} = load(tablet);
  await app.start();
  await app.addPuzzles();
  const {id} = app.library.entries[0]!;
  await app.open(id);
  const grid = app.library.entries[0]!.note!.print!.grid;
  const puzzle = (await app.puzzle(id)) as Puzzle;
  const white = puzzle.cells.flatMap((c, i) => (c.block ? [] : [i]));
  const answer = (cell: number) => puzzle.cells[cell]!.solution!;
  const fill = (cells = white, letter = answer) => cells.forEach(c => tablet.write(inSquare(grid, c, letter(c))));
  /** Where the marks are, and which kind. A triangle has many points and a question mark has 8. */
  const marked = () =>
    tablet.marks().map(m => {
      const {x, y} = m.geometry!.points[0]!;
      const cell = Math.floor((y - grid.originY) / grid.cell) * grid.cols + Math.floor((x - grid.originX) / grid.cell);
      return `${m.geometry!.points.length === 8 ? '?' : 'wrong'} ${cell}`;
    });
  /** A teach-in without the sheet. */
  const teach = () => app.letters.learn(HAND.map((h, i) => ({letter: h.letter, at: `${i}`, from: 'puzzle', strokes: h.strokes})));
  return {tablet, app, checker, id, grid, puzzle, white, answer, fill, marked, teach, entry: () => app.library.entries[0]!};
}
/** Some other letter that is easy to tell from this one. */
const other = (letter: string) => (letter === 'E' ? 'S' : 'E');

test('a finished puzzle is recognised, has no marks, and counts as solved', async () => {
  const s = await solving();
  s.fill();
  await s.teach();
  const before = s.tablet.handwriting();
  await s.checker.check();
  expect(s.tablet.said).toEqual(['Checking. Please keep the pen up for a moment.']);
  expect(s.tablet.boxes).toEqual([`Finished. All ${s.white.length} squares are right.`]);
  expect(s.marked()).toEqual([]);
  expect(s.tablet.notes.get(s.tablet.current!)!.layers).toHaveLength(2); // No layer without a mark.
  expect(s.entry().progress).toMatchObject({done: true, filled: s.white.length, wrong: 0, unsure: 0});
  expect(s.tablet.handwriting()).toEqual(before);
});

test('wrong squares get a triangle, and the next check clears it once the letter is right', async () => {
  const s = await solving();
  await s.teach();
  const wrong = [s.white[2]!, s.white[10]!];
  s.fill(s.white.slice(0, 20), c => (wrong.includes(c) ? other(s.answer(c)) : s.answer(c)));
  const before = s.tablet.handwriting();
  await s.checker.check();
  expect(s.marked()).toEqual(wrong.map(c => `wrong ${c}`));
  expect(s.tablet.boxes).toEqual([`20 of ${s.white.length} filled. 2 wrong.`]);
  expect(s.tablet.marks().every(m => m.layerNum === 1 && m.userData === 'inkcross:mark')).toBe(true);
  expect(s.tablet.handwriting()).toEqual(before);

  const [first] = wrong;
  const box = cellBox(s.grid, first!);
  s.tablet.erase(e => e.type === 0 && e.path!.every(p => p.x > box.left && p.x < box.right && p.y > box.top && p.y < box.bottom));
  s.fill([first!]);
  await s.checker.check();
  expect(s.marked()).toEqual([`wrong ${wrong[1]}`]);
  expect(s.tablet.notes.get(s.tablet.current!)!.layers).toHaveLength(3);
  expect(s.entry().progress).toMatchObject({filled: 20, wrong: 1, done: false});
});

test('ink that is no letter is unsure, dots and scrap work are ignored, and blocks stay blocks', async () => {
  const s = await solving();
  await s.teach();
  s.fill(s.white.slice(0, 4));
  const at = cellBox(s.grid, s.white[5]!);
  s.tablet.write([{id: 'x', points: Array.from({length: 24}, (_, i) => ({x: at.left + (i % 2 ? 50 : 10), y: at.top + 8 + i * 2}))}]);
  const dot = cellBox(s.grid, s.white[6]!);
  s.tablet.write([{id: 'dot', points: [{x: dot.left + 30, y: dot.top + 30}, {x: dot.left + 31, y: dot.top + 31}]}]);
  s.tablet.write([{id: 'scrap', points: [{x: 900, y: 1500}, {x: 1000, y: 1600}]}]);
  s.tablet.write(inSquare(s.grid, s.white[7]!, 'E'), {penType: 11}); // The marker.
  await s.checker.check();
  expect(s.marked()).toEqual([`? ${s.white[5]}`]);
  expect(s.tablet.boxes[0]).toBe(`5 of ${s.white.length} filled. 1 unsure.`);
});

test('notes that are not ours, and other pages, are left entirely alone', async () => {
  const s = await solving();
  const ours = s.tablet.current!;
  s.tablet.calls = [];
  s.tablet.current = `${STORAGE}/Note/Shopping.note`;
  await s.checker.check();
  await s.checker.check(true);
  s.tablet.current = null;
  await s.checker.check();
  expect(s.tablet.boxes).toEqual(Array(3).fill('This note has no InkCross puzzle in it. Nothing was changed.'));
  s.tablet.current = ours;
  s.tablet.page = 1;
  await s.checker.check();
  expect(s.tablet.boxes.at(-1)).toMatch(/The grid is on page 1\. Turn to it/);
  expect(s.tablet.calls.filter(c => !/Lasso/.test(c))).toEqual([]);
});

test('the note of a deleted puzzle says so, and is left alone', async () => {
  const s = await solving();
  s.fill();
  const ink = s.tablet.handwriting();
  await s.app.remove([s.app.library.entries[0]!.id]);
  s.tablet.calls = [];
  await s.checker.check();
  expect(s.tablet.boxes).toEqual(['You deleted this puzzle from InkCross, so it cannot check it. Nothing was changed.']);
  expect([s.tablet.calls, s.tablet.handwriting()]).toEqual([[], ink]);
});

test.each([['first', false], ['next', true]])('whatever is written at any moment of the %s check survives', async (_, again) => {
  const ready = async () => {
    const s = await solving();
    await s.teach();
    s.fill(s.white.slice(0, 6), c => other(s.answer(c)));
    if (again) {
      await s.checker.check();
    }
    s.tablet.calls = [];
    return s;
  };
  // First see which calls there are, then write a letter during each of them in turn.
  const plain = await ready();
  await plain.checker.check();
  const {calls} = plain.tablet;
  expect(calls).toEqual(expect.arrayContaining(['getElements', again ? 'clearLayerElements' : 'insertLayer', 'insertPageElements']));
  // Showing the note again drops what is not saved, so a save comes right before, with at most one call between.
  calls.forEach((c, i) => c === 'reloadFile' && expect(calls.slice(i - 2, i)).toContain('saveCurrentNote'));
  // Only a stroke that ends between those two would be lost, some 0.1 s on a tablet.
  const instant = /clearLayerElements|insertLayer|reloadFile/;
  for (let i = 0; i < calls.length; i++) {
    if (instant.test(calls[i]!)) {
      continue;
    }
    const s = await ready();
    let n = 0;
    s.tablet.during = () => {
      if (n++ === i) {
        s.tablet.write(inSquare(s.grid, s.white[12]!, 'E'));
      }
    };
    await s.checker.check();
    s.tablet.during = null;
    const expected = [...s.white.slice(0, 6).map(c => other(s.answer(c))), 'E'].reduce((sum, l) => sum + BY_LETTER.get(l)![1]!.length, 0);
    expect([calls[i], i, s.tablet.handwriting().length]).toEqual([calls[i], i, expected]);
  }
});

test('turning the page or writing during a check marks nothing', async () => {
  for (const what of ['page', 'pen', 'note'] as const) {
    const s = await solving();
    await s.teach();
    s.fill(s.white.slice(0, 6), c => other(s.answer(c)));
    s.tablet.during = call => {
      if (call === 'getElements') {
        s.tablet.during = null;
        if (what === 'page') {
          s.tablet.page = 1;
        } else if (what === 'pen') {
          s.tablet.write(inSquare(s.grid, s.white[12]!, 'E'));
        }
      } else if (call === 'getLayers' && what === 'note') {
        s.tablet.during = null;
        setImmediate(() => (s.tablet.current = `${STORAGE}/Note/Shopping.note`));
      }
    };
    if (what === 'note') {
      s.tablet.native.readLetters = async () => {
        s.tablet.current = `${STORAGE}/Note/Shopping.note`;
        return s.white.slice(0, 6).map(() => null);
      };
    }
    await s.checker.check();
    expect(s.tablet.boxes).toEqual([expect.stringMatching(/^You wrote or turned the page/)]);
    expect(s.marked()).toEqual([]);
    expect(s.entry().progress).toBeUndefined();
  }
});

test('writing on our layer stops the check, and a layer of the owner is never used', async () => {
  const s = await solving();
  await s.teach();
  s.fill(s.white.slice(0, 6), c => other(s.answer(c)));
  const note = s.tablet.notes.get(s.tablet.current!)!;
  note.layers.push({layerId: 1, name: 'My ideas'});
  s.tablet.write(inSquare(s.grid, s.white[9]!, 'E'), {layer: 1});
  await s.checker.check();
  expect(note.layers.at(-1)).toMatchObject({layerId: 2, name: 'InkCross'});
  expect(s.tablet.marks().map(m => m.layerNum)).toEqual(Array(6).fill(2));

  s.tablet.write(inSquare(s.grid, s.white[8]!, 'E'), {layer: 2});
  const before = s.tablet.handwriting();
  await s.checker.check();
  expect(s.tablet.boxes.at(-1)).toMatch(/^There is writing on the layer called InkCross/);
  expect(s.tablet.handwriting()).toEqual(before);
  expect(s.tablet.calls.filter(c => c === 'clearLayerElements')).toEqual([]);
});

test('something pasted onto our layer during a check is seen before anything is cleared', async () => {
  const s = await solving();
  await s.teach();
  s.fill(s.white.slice(0, 6), c => other(s.answer(c)));
  await s.checker.check();
  const read = s.tablet.native.readLetters;
  s.fill([s.white[7]!]);
  s.tablet.native.readLetters = async (net, letters) => {
    // Pasting lifts no pen, so nothing else gives it away.
    s.tablet.penUp = null;
    s.tablet.write(inSquare(s.grid, s.white[8]!, 'E'), {layer: 1});
    s.tablet.notes.get(s.tablet.current!)!.saved = [...s.tablet.screen];
    return read(net, letters);
  };
  await s.checker.check();
  expect(s.tablet.boxes.at(-1)).toMatch(/The marks could not be drawn: .*writing on the layer called InkCross/);
  expect(s.tablet.handwriting().filter(h => h.startsWith('0|1|')).length).toBeGreaterThan(0);
  expect(s.tablet.calls).not.toContain('clearLayerElements');
});

test('with every layer taken the count still comes, with the reason why there are no marks', async () => {
  const s = await solving();
  await s.teach();
  s.fill(s.white.slice(0, 2), c => other(s.answer(c)));
  [1, 2, 3].forEach(layerId => s.tablet.notes.get(s.tablet.current!)!.layers.push({layerId, name: `L${layerId}`}));
  await s.checker.check();
  expect(s.tablet.boxes[0]).toMatch(/^2 of \d+ filled\. 2 wrong\. The marks could not be drawn: .*three layers/);
});

test('any call that fails ends in a message, with every stroke still there and the next check working', async () => {
  for (const call of ['saveCurrentNote', 'getElements', 'getLayers', 'insertLayer', 'clearLayerElements', 'reloadFile', 'insertPageElements']) {
    const s = await solving();
    await s.teach();
    s.fill(s.white.slice(0, 5), c => other(s.answer(c)));
    if (call === 'clearLayerElements') {
      await s.checker.check();
      s.tablet.boxes = [];
    }
    const before = s.tablet.handwriting();
    s.tablet.how = {fails: call};
    await s.checker.check();
    expect([call, s.tablet.boxes]).toEqual([call, [expect.stringMatching(/^(Check could not finish\. Your writing is untouched\.|5 of \d+ filled\. 5 wrong\. The marks could not be drawn)/)]]);
    expect([call, s.tablet.handwriting()]).toEqual([call, before]);
    s.tablet.how = {};
    await s.checker.check();
    expect([call, s.marked()]).toEqual([call, s.white.slice(0, 5).map(c => `wrong ${c}`)]);
  }
});

test('a second tap during a check only gets a short message', async () => {
  const s = await solving();
  await s.teach();
  s.fill(s.white.slice(0, 3));
  await Promise.all([s.checker.check(), s.checker.check()]);
  expect(s.tablet.said.sort()).toEqual(['Checking. Please keep the pen up for a moment.', 'Still checking. Please wait.']);
  expect(s.tablet.boxes).toHaveLength(1);
});

test('squares nobody touched are not read again', async () => {
  const s = await solving();
  s.fill(s.white.slice(0, 8));
  await s.checker.check();
  const read = jest.spyOn(s.tablet.native, 'readLetters');
  s.fill([s.white[8]!]);
  await s.checker.check();
  expect(read.mock.calls.map(c => c[1].length)).toEqual([1]);
});

test('the lasso checks only the squares it holds', async () => {
  const s = await solving();
  await s.teach();
  s.fill(s.white.slice(0, 8), c => other(s.answer(c)));
  const [a, b] = [cellBox(s.grid, s.white[1]!), cellBox(s.grid, s.white[2]!)];
  s.tablet.lasso = {left: a.left - 8, top: a.top - 5, right: b.right + 9, bottom: b.bottom + 6};
  await s.checker.check(true);
  expect(s.tablet.boxes).toEqual(['2 letters checked. 2 wrong.']);
  expect(s.marked()).toEqual([`wrong ${s.white[1]}`, `wrong ${s.white[2]}`]);
  expect(s.entry().progress).toBeUndefined();
  s.tablet.lasso = {left: 0, top: 0, right: 5, bottom: 5};
  await s.checker.check(true);
  expect(s.tablet.boxes[1]).toBe('There are no letters in your selection.');
  s.tablet.lasso = null;
  await s.checker.check(true);
  expect(s.tablet.boxes[2]).toMatch(/could not see what you selected/);
});

test('the owner has the last word on a square, until its ink changes, and the letter is learned', async () => {
  const s = await solving();
  const cell = s.white[3]!;
  s.fill(s.white.slice(0, 3));
  // Two letters on top of each other cannot be read.
  s.tablet.write([...inSquare(s.grid, cell, 'M'), ...inSquare(s.grid, cell, 'X'), ...inSquare(s.grid, cell, 'E')]);
  s.tablet.answers = [true];
  await s.checker.check();
  expect(s.marked()).toEqual([`? ${cell}`]);
  expect(s.tablet.viewsOpened).toBe(1);
  const {questions} = s.checker.review!;
  expect(questions.map(q => [q.cell, q.why])).toEqual([[cell, 'unsure']]);
  await s.checker.answer([{question: questions[0]!, text: s.answer(cell)}]);
  expect(s.marked()).toEqual([]);
  expect(s.tablet.boxes.at(-1)).toBe(`4 of ${s.white.length} filled. None wrong so far.`);
  expect(s.app.letters.known.samples.map(l => l.letter)).toEqual([s.answer(cell)]);

  // It is still so after the tablet restarts, and no longer once something is added to the square.
  const again = load(s.tablet);
  await again.checker.check();
  expect(s.marked()).toEqual([]);
  s.tablet.write([{id: 'more', points: [{x: s.grid.originX + 3.2 * s.grid.cell, y: s.grid.originY + 10}, {x: s.grid.originX + 3.7 * s.grid.cell, y: s.grid.originY + 50}]}]);
  await again.checker.check();
  expect(s.marked()).toEqual([`? ${cell}`]);
});

test('several letters in one square are taken from the owner, who can also say nothing', async () => {
  const s = await solving('rebus.ipuz');
  const cell = s.puzzle.cells.findIndex(c => (c.solution ?? '').length > 1);
  s.tablet.write([...inSquare(s.grid, cell, 'M'), ...inSquare(s.grid, cell, 'X'), ...inSquare(s.grid, cell, 'W')]);
  s.tablet.answers = [true, false];
  await s.checker.check();
  const [question] = s.checker.review!.questions;
  await s.checker.answer([{question: question!, text: s.answer(cell)}]);
  expect(s.marked()).toEqual([]);
  expect(s.app.letters.known.samples).toEqual([]); // Not one letter, so nothing to learn.
  const boxes = s.tablet.boxes.length;
  await s.checker.answer([]);
  expect(s.tablet.boxes).toHaveLength(boxes);
});

test('puzzles without answers are counted and never marked', async () => {
  const s = await solving('no-answers.puz');
  s.tablet.write(inSquare(s.grid, s.white[0]!, 'E'));
  const read = jest.spyOn(s.tablet.native, 'readLetters');
  await s.checker.check();
  expect(s.tablet.boxes[0]).toMatch(/^1 of \d+ filled\. This puzzle came without answers/);
  expect(read).not.toHaveBeenCalled();
  expect(s.marked()).toEqual([]);
});

test('a renamed note is still ours, and a lost record is found again only if the page looks the same', async () => {
  const s = await solving();
  await s.teach();
  s.fill(s.white.slice(0, 2));
  const moved = `${STORAGE}/Note/Holiday/${s.tablet.current!.slice(s.tablet.current!.lastIndexOf('/') + 1)}`;
  s.tablet.rename(s.tablet.current!, moved);
  s.tablet.current = moved;
  await s.checker.check();
  expect(s.tablet.boxes[0]).toBe(`2 of ${s.white.length} filled. None wrong so far.`);

  // The pretend pictures carry their file name, so the page looks different, as after a change of layout.
  await s.app.patch(s.id, {note: undefined});
  await s.checker.check();
  expect(s.tablet.boxes[1]).toMatch(/no longer knows where the squares/);
  s.tablet.native.compareImages = async () => ({sameSize: true, fractionOver64: 0});
  await s.checker.check();
  expect(s.tablet.boxes[2]).toBe(s.tablet.boxes[0]);
  expect(s.entry().note).toMatchObject({path: moved, print: {grid: s.grid}});
});

// ---------- Teaching ----------

async function sheet() {
  const s = await solving();
  await s.app.openSheet();
  const {grid, code} = s.app.letters.sheet!;
  const letterAt = (cell: number) => String.fromCharCode(65 + (cell % 26));
  const write = (cells: number[], letter = letterAt) => cells.forEach(c => s.tablet.write(inSquare(grid, c, letter(c), Math.floor(c / 26) % 2)));
  return {...s, sheetGrid: grid, code, write, all: [...Array(26).keys()]};
}

test('a filled letter sheet teaches InkCross, and checking it again starts the sheet over', async () => {
  const s = await sheet();
  expect(s.tablet.current).toMatch(/Note\/Crosswords\/InkCross letter sheet \[abc-[0-9a-z]+\]\.note$/);
  await s.checker.check();
  expect(s.tablet.boxes[0]).toMatch(/^The sheet is still empty/);
  s.write(s.all);
  await s.checker.check();
  expect(s.tablet.boxes[1]).toMatch(/^InkCross learned 2[4-6] letters from your writing\./);
  expect(s.app.letters.count).toBeGreaterThan(23);
  s.write(s.all.map(c => c + 26));
  await s.checker.check();
  expect(s.app.letters.known.samples.length).toBeGreaterThan(48);
  expect(s.app.letters.known.samples.every(l => l.from === s.code)).toBe(true);
  // Opening it again does not print another one.
  await s.app.openSheet();
  expect(s.tablet.under(`${STORAGE}/Note/Crosswords`).filter(p => p.includes('sheet'))).toHaveLength(1);
});

test('a letter in the wrong square of the sheet is named, framed and not learned', async () => {
  const s = await sheet();
  s.write(s.all, c => (c === 4 ? 'W' : String.fromCharCode(65 + c)));
  await s.checker.check();
  expect(s.tablet.boxes[0]).toBe(
    'InkCross learned 25 letters from your writing. It left out one that looks like another letter. E looks like W. ' +
      'Its square has a thick frame. Not learned yet: E. Write it and tap Check again.',
  );
  // The frame goes around the square, where no letter can hide it.
  const box = cellBox(s.sheetGrid, 4);
  const xs = s.tablet.marks().map(m => m.geometry!.points.map(p => p.x));
  expect(xs).toHaveLength(1);
  expect([Math.min(...xs[0]!) - box.left, box.right - Math.max(...xs[0]!)]).toEqual([4, 4]);
  expect(s.app.letters.known.samples.some(l => l.letter === 'E')).toBe(false);
});

test('every letter that is left out has a mark, is named with its alphabet, and need not be written again', async () => {
  const s = await sheet();
  const slips = new Map([[4, 'W'], [26 + 14, 'L']]);
  s.write([...Array(52).keys()], c => slips.get(c) ?? String.fromCharCode(65 + (c % 26)));
  await s.checker.check();
  const [said] = s.tablet.boxes;
  expect(said).toContain('InkCross learned 50 letters from your writing. It left out 2 that look like another letter.');
  expect(said).toContain('E in the first alphabet looks like W, O in the second alphabet looks like L.');
  expect(said).toContain('You can leave it at that');
  expect(s.tablet.marks()).toHaveLength(2);
  expect(s.app.letters.known.samples).toHaveLength(50);
});

test('the message has one count only, also when a letter is read with doubt', async () => {
  const s = await sheet();
  s.write(s.all);
  // Read as something else, but without being sure of it.
  const {LetterReader}: typeof import('@inkcross/core') = require('@inkcross/core');
  const proof = LetterReader.prototype.proof;
  jest.spyOn(LetterReader.prototype, 'proof').mockImplementation(async function (this: InstanceType<typeof LetterReader>, samples) {
    const out = await proof.call(this, samples);
    out[20] = {candidates: [{letter: 'V', confidence: 0.6}, {letter: 'U', confidence: 0.3}]};
    return out;
  });
  await s.checker.check();
  expect(s.tablet.boxes).toEqual(['InkCross learned 26 letters from your writing.']);
  expect(s.tablet.marks()).toHaveLength(0);
  jest.restoreAllMocks();
});

test('letters survive a fresh install, and can be forgotten for good', async () => {
  const s = await sheet();
  s.write(s.all);
  await s.checker.check();
  const known = s.app.letters.count;
  expect(s.tablet.text(`${COPY}/letters.json`)).toBeDefined();
  [...s.tablet.files.keys()].filter(p => p.startsWith(`${PRIVATE}/library`)).forEach(p => s.tablet.files.delete(p));
  const again = load(s.tablet);
  await again.app.start();
  expect(again.app.letters.count).toBe(known);
  expect(await again.app.forgetLetters()).toEqual(['InkCross forgot your letters.']);
  const third = load(s.tablet);
  await third.app.start();
  expect(third.app.letters.count).toBe(0);
  expect(third.app.letters.offerSheet).toBe(true);
});

describe('a rebus square', () => {
  /** The whole word, small and side by side, as people squeeze it in. */
  const squeezed = (grid: GridGeometry, cell: number, word: string): InkStroke[] => {
    const box = cellBox(grid, cell);
    const room = (box.right - box.left) * 0.86;
    let at = 0;
    const strokes = [...word].flatMap((letter, n) => {
      const one = inSquare(grid, cell, letter);
      const xs = one.flatMap(s => s.points.map(p => p.x));
      const from = at;
      at += Math.max(...xs) - Math.min(...xs) + 4;
      return one.map(s => ({id: `${n}-${s.id}`, points: s.points.map(p => ({x: from + p.x - Math.min(...xs), y: p.y - box.top}))}));
    });
    const k = Math.min(1, room / at);
    return strokes.map(s => ({...s, points: s.points.map(p => ({x: box.left + 4 + p.x * k, y: box.top + 14 + p.y * k}))}));
  };
  const rebus = async () => {
    const s = await solving('rebus.puz');
    await s.teach();
    const cell = s.white.find(c => s.answer(c).length > 1)!;
    return {...s, cell, word: s.answer(cell)};
  };

  test('takes the whole word or its first letter, and nothing else', async () => {
    const whole = await rebus();
    whole.tablet.write(squeezed(whole.grid, whole.cell, whole.word));
    await whole.checker.check();
    expect(whole.tablet.boxes).toEqual([`1 of ${whole.white.length} filled. None wrong so far.`]);
    const first = await rebus();
    first.fill([first.cell], () => first.word[0]!);
    await first.checker.check();
    expect(first.marked()).toEqual([]);
    const wrong = await rebus();
    wrong.tablet.write(squeezed(wrong.grid, wrong.cell, [...wrong.word].reverse().join('')));
    await wrong.checker.check();
    expect(wrong.marked()).toEqual([`wrong ${wrong.cell}`]);
    expect(wrong.checker.review).toBeNull();
  });
});

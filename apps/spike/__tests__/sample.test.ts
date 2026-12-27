import {cellBox} from '@inkcross/core';

import {random, scribble} from '../../../packages/core/test/helpers';
import type {RawStroke} from '../src/ink';
import {tryOwnReader} from '../src/ownReader';
import {buildTestPage, GRID_LETTERS} from '../src/testPage';
import {FakeTablet} from './fakeTablet';

jest.mock('sn-plugin-lib', () => ({}));

const raw = (id: string, points: {x: number; y: number}[], penType = 10): RawStroke => ({
  uuid: id,
  num: 0,
  layer: 0,
  status: 0,
  thickness: 200,
  penType,
  penColor: 0,
  userData: '',
  xy: points.flatMap(p => [p.x, p.y]),
});

function handwriting(seed: number): RawStroke[] {
  const rnd = random(seed);
  return buildTestPage(1404, 1872).grids.flatMap((g, n) =>
    [...GRID_LETTERS[n]!].flatMap((letter, i) => scribble(letter, cellBox(g, i), rnd).map((s, k) => raw(`${n}-${i}-${k}`, s.points))),
  );
}

test('our own reader learns from one grid and reads the next', () => {
  const {grids} = buildTestPage(1404, 1872);
  const result = tryOwnReader([...handwriting(3), raw('note', [{x: 300, y: 1200}, {x: 400, y: 1300}]), raw('marker', [{x: 100, y: 650}, {x: 400, y: 650}], 11)], grids);
  expect(result.ignored).toBe(1);
  // Grid 1 has no Z, so grid 2's Z cannot be read yet. Grid 3 can use both.
  expect(result.scores.map(s => [s.grid, s.samples, s.letters, s.empty])).toEqual([[2, 25, 24, 0], [3, 50, 25, 0]]);
  for (const s of result.scores) {
    expect(s.right).toBeGreaterThanOrEqual(s.letters - 2);
    expect(s.sureWrong).toBeLessThanOrEqual(1);
    expect(s.misses).toHaveLength(s.letters - s.right);
  }
});

test('half-finished grids are fine', () => {
  const {grids} = buildTestPage(1404, 1872);
  expect(tryOwnReader([], grids).scores.map(s => s.empty)).toEqual([25, 25]);
  const some = handwriting(4).filter(s => !s.uuid.startsWith('2-'));
  expect(tryOwnReader(some, grids).scores[1]).toMatchObject({letters: 0, empty: 25});
});

test('the sample crossword is read and laid out from the package itself', async () => {
  jest.resetModules();
  const tablet = new FakeTablet();
  jest.doMock('react-native', () => ({NativeModules: {InkCrossNative: tablet.native}}));
  const {samplePages}: typeof import('../src/samplePages') = require('../src/samplePages');
  const {pages, facts} = await samplePages(1404, 1872, {regular: 'r', bold: 'b', italic: 'i', boldItalic: 'bi'});
  expect(pages).toHaveLength(1);
  expect(facts).toMatchObject({pages: 1, style: 'one-page', warnings: [], lineWidth: {whole: expect.any(Number)}});
  const words = pages.map(p => p.items.map(i => (i.kind === 'text' ? i.text : '')).join(' '));
  expect(words[0]).toContain('First Page');
  expect(words[0]).toContain('ACROSS');
  expect(words[0]).toContain('DOWN');
});

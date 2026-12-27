import {cellBox, TOP_BAR} from '@inkcross/core';

jest.mock('sn-plugin-lib', () => ({}));

import {questionPath, trianglePath} from '../src/marks';
import {buildTestPage, GRID_LETTERS} from '../src/testPage';

const page = buildTestPage(1404, 1872);

test('the three grids sit on the page without touching each other', () => {
  expect(page.grids.map(g => g.cell)).toEqual([62, 70, 88]);
  let right = 0;
  for (const g of page.grids) {
    expect(g.originX).toBeGreaterThan(right + 20);
    right = g.originX + g.cell * g.cols;
    expect(g.originY + g.cell * g.rows).toBeLessThan(page.undoBox.top - 60);
  }
  expect(right).toBeLessThan(1404 - 40);
});

test('everything printed is on the page', () => {
  for (const item of page.drawing.items) {
    const [x, y] = item.kind === 'line' ? [item.x2, item.y2] : item.kind === 'circle' ? [item.cx, item.cy] : [item.x, item.y];
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(1404);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(1872);
  }
});

test('nothing is printed under the tablet\'s bar', () => {
  for (const item of page.drawing.items) {
    const top = item.kind === 'text' ? item.y - item.size * 0.75 : item.kind === 'line' ? Math.min(item.y1, item.y2) : item.kind === 'circle' ? item.cy - item.r : item.y;
    expect(top).toBeGreaterThanOrEqual(TOP_BAR);
  }
});

test('the letters cover the alphabet and grid 3 is real words', () => {
  expect(GRID_LETTERS.map(l => l.length)).toEqual([25, 25, 25]);
  expect(new Set(GRID_LETTERS.join('')).size).toBe(26);
  expect(GRID_LETTERS[2].match(/.{5}/g)).toEqual(['QUICK', 'JUMPY', 'VOWEL', 'FIGHT', 'ZEBRA']);
});

test('marks are whole pixels inside their own square', () => {
  for (const g of page.grids) {
    for (const path of [trianglePath(g, 12), questionPath(g, 12)]) {
      const box = cellBox(g, 12);
      expect(path.length).toBeGreaterThan(3);
      for (const p of path) {
        expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
        expect(p.x).toBeGreaterThan(box.left + g.cell / 2);
        expect(p.x).toBeLessThan(box.right);
        expect(p.y).toBeGreaterThan(box.top);
        expect(p.y).toBeLessThan(box.top + g.cell / 2);
      }
    }
  }
});

import {TOP_BAR, type DrawItem, type GridGeometry, type PageDrawing} from '@inkcross/core';

/** Printed in each square, row by row. Grid 3 is five real words, for testing word recognition. */
export const GRID_LETTERS = [
  'ABCDEFGHIJKLMNOPQRSTUVWXY',
  'BCDEFGHIJKLMNOPQRSTUVWXYZ',
  'QUICKJUMPYVOWELFIGHTZEBRA',
] as const;

export const GRID_SQUARES = [62, 70, 88] as const;

/** Squares of grid 1 the owner erases and writes again. */
export const REWRITTEN = ['C', 'M', 'T'] as const;

export interface TestPage {
  drawing: PageDrawing;
  grids: GridGeometry[];
  /** Centres of the four corner marks: top left, top right, bottom left, bottom right. */
  crosses: {x: number; y: number}[];
  undoBox: {left: number; top: number; right: number; bottom: number};
}

const BLACK = 0;
const MID = 120;
const LIGHT = 170;

/** Numbers and target letters go where a crossword number would go, at the size it would have. */
export function gridItems(g: GridGeometry, labels: string): DrawItem[] {
  const items: DrawItem[] = [];
  const right = g.originX + g.cols * g.cell;
  const bottom = g.originY + g.rows * g.cell;
  for (let i = 1; i < g.cols; i++) {
    const x = g.originX + i * g.cell;
    items.push({kind: 'line', x1: x, y1: g.originY, x2: x, y2: bottom, width: 2, gray: BLACK});
  }
  for (let i = 1; i < g.rows; i++) {
    const y = g.originY + i * g.cell;
    items.push({kind: 'line', x1: g.originX, y1: y, x2: right, y2: y, width: 2, gray: BLACK});
  }
  items.push(
    {kind: 'line', x1: g.originX - 2, y1: g.originY, x2: right + 2, y2: g.originY, width: 4, gray: BLACK},
    {kind: 'line', x1: g.originX - 2, y1: bottom, x2: right + 2, y2: bottom, width: 4, gray: BLACK},
    {kind: 'line', x1: g.originX, y1: g.originY, x2: g.originX, y2: bottom, width: 4, gray: BLACK},
    {kind: 'line', x1: right, y1: g.originY, x2: right, y2: bottom, width: 4, gray: BLACK},
  );
  const size = 20;
  for (let i = 0; i < labels.length; i++) {
    items.push({
      kind: 'text',
      x: g.originX + (i % g.cols) * g.cell + 5,
      y: g.originY + Math.floor(i / g.cols) * g.cell + 20,
      size,
      text: labels[i]!,
      gray: MID,
    });
  }
  return items;
}

export function buildTestPage(width: number, height: number): TestPage {
  const side = 60;
  const gap = Math.floor((width - 2 * side - GRID_SQUARES.reduce((a, b) => a + b * 5, 0)) / 2);
  if (gap < 24 || height < 1500) {
    throw new Error(`The test page needs at least 1290 x 1500 pixels. This page is ${width} x ${height}.`);
  }
  const items: DrawItem[] = [];
  const text = (x: number, y: number, size: number, value: string, bold = false, gray = BLACK) =>
    items.push({kind: 'text', x, y, size, text: value, gray, bold});

  const crosses = [
    {x: 110, y: TOP_BAR + 50},
    {x: width - 110, y: TOP_BAR + 50},
    {x: 110, y: height - 140},
    {x: width - 110, y: height - 140},
  ];
  for (const c of crosses) {
    items.push(
      {kind: 'line', x1: c.x - 40, y1: c.y, x2: c.x + 40, y2: c.y, width: 2, gray: LIGHT},
      {kind: 'line', x1: c.x, y1: c.y - 40, x2: c.x, y2: c.y + 40, width: 2, gray: LIGHT},
    );
  }

  const left = 200;
  // The tablet's bar covers the top of the page.
  text(left, TOP_BAR + 44, 44, 'InkCross test page', true);
  const steps = [
    '1.  Grid 1: write each small grey letter in its square, in capitals.',
    '2.  Grid 2: do the same.',
    '3.  Grid 3: do the same. Each row is a word.',
    '4.  Grid 1: erase your C, M and T, then write them again.',
    '5.  Draw a + over each of the four corner marks.',
    '6.  In the undo box, draw three lines, then undo one.',
    '7.  Tap Spike Check in the toolbar and wait for its message.',
  ];
  steps.forEach((s, i) => text(left, TOP_BAR + 110 + i * 46, 32, s));

  const gridTop = 600;
  const grids: GridGeometry[] = [];
  let x = side;
  GRID_SQUARES.forEach((cell, i) => {
    const g: GridGeometry = {page: 0, originX: x, originY: gridTop, cell, rows: 5, cols: 5};
    grids.push(g);
    text(x, gridTop - 24, 32, `Grid ${i + 1}`, true);
    items.push(...gridItems(g, GRID_LETTERS[i]!));
    x += cell * 5 + gap;
  });

  const undoBox = {left: 200, top: 1180, right: 800, bottom: 1400};
  text(undoBox.left, undoBox.top - 24, 32, 'Undo box', true);
  items.push(
    {kind: 'line', x1: undoBox.left, y1: undoBox.top, x2: undoBox.right, y2: undoBox.top, width: 2, gray: BLACK},
    {kind: 'line', x1: undoBox.left, y1: undoBox.bottom, x2: undoBox.right, y2: undoBox.bottom, width: 2, gray: BLACK},
    {kind: 'line', x1: undoBox.left, y1: undoBox.top, x2: undoBox.left, y2: undoBox.bottom, width: 2, gray: BLACK},
    {kind: 'line', x1: undoBox.right, y1: undoBox.top, x2: undoBox.right, y2: undoBox.bottom, width: 2, gray: BLACK},
  );

  return {drawing: {width, height, items}, grids, crosses, undoBox};
}

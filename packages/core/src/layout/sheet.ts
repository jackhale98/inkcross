/** The letter sheet: one page on which somebody writes the alphabet, so that InkCross learns their hand. */
import type { DrawItem, GridGeometry, PageDrawing } from './drawList';
import { BOTTOM_BAR, TOP_BAR, type LayoutOptions } from './layout';
import { wrap } from './wrap';

const COLS = 13;
const ALPHABETS = 3;
const ROWS = (26 / COLS) * ALPHABETS;
const MARGIN = 40;

/** Which letter belongs in a square of the sheet. */
export const sheetLetter = (cell: number): string => String.fromCharCode(65 + (cell % 26));

const WORDS = [
  'Write each letter in its square, the way you write it in a crossword. Capitals or small letters, whichever you use.',
  'One alphabet is enough to start. All three make Check more reliable.',
  'Then tap Check in the toolbar. InkCross does not send your letters anywhere.',
];

export function layoutLetterSheet({ width, height, measure }: Pick<LayoutOptions, 'width' | 'height' | 'measure'>): { page: PageDrawing; grid: GridGeometry } {
  const items: DrawItem[] = [];
  const scale = width / 1404;
  const text = Math.round(32 * scale);
  const line = Math.round(text * 1.3);
  const inner = width - 2 * MARGIN;
  let y = TOP_BAR + Math.round(52 * scale);
  items.push({ kind: 'text', x: MARGIN, y, size: Math.round(48 * scale), text: 'Teach InkCross your letters', bold: true, gray: 0 });
  y += Math.round(18 * scale);
  for (const words of WORDS) {
    y += Math.round(10 * scale);
    for (const pieces of wrap(words, inner, text, measure)) {
      y += line;
      for (const p of pieces) items.push({ kind: 'text', x: MARGIN + p.x, y, size: text, text: p.text, gray: 0 });
    }
  }
  const top = y + Math.round(40 * scale);
  const cell = Math.min(Math.floor((inner - 4) / COLS), Math.floor((height - BOTTOM_BAR - top - 4) / ROWS));
  const grid: GridGeometry = { page: 0, originX: Math.floor((width - COLS * cell) / 2), originY: top + 2, cell, rows: ROWS, cols: COLS };
  const right = grid.originX + COLS * cell;
  for (let c = 0; c <= COLS; c++) items.push({ kind: 'rect', x: grid.originX + c * cell - 1, y: grid.originY - 1, w: 2, h: ROWS * cell + 2, gray: 0 });
  for (let r = 0; r <= ROWS; r++) {
    // A thicker line where the next alphabet begins.
    const thick = r % (26 / COLS) === 0 ? 5 : 2;
    items.push({ kind: 'rect', x: grid.originX - 1, y: grid.originY + r * cell - Math.floor(thick / 2), w: right - grid.originX + 2, h: thick, gray: 0 });
  }
  const hint = Math.round(cell * 0.27);
  for (let i = 0; i < ROWS * COLS; i++) {
    items.push({
      kind: 'text',
      x: grid.originX + (i % COLS) * cell + 7,
      y: grid.originY + Math.floor(i / COLS) * cell + hint + 2,
      size: hint,
      text: sheetLetter(i),
      gray: 0,
    });
  }
  return { page: { width, height, items }, grid };
}

import {
  BOTTOM_BAR, charactersOf, layoutPuzzle, LayoutError, MIN_CLUE, MIN_CLUE_BESIDE, MIN_SQUARE, plainText, tableMeasurer, TOP_BAR, type LayoutStyle, type PageDrawing, type Puzzle, type PuzzleLayout, type TextItem, type WidthTable,
} from '../src';
import { wrap } from '../src/layout/wrap';
import { open } from './files';
import { buildFromRows, measure } from './helpers';
import widths from './archivo-narrow.json';

const NOMAD = { width: 1404, height: 1872, measure };
const print = (p: Puzzle, style?: LayoutStyle) => layoutPuzzle(p, { ...NOMAD, ...(style ? { style } : {}) });
const texts = (page: PageDrawing) => page.items.filter((i): i is TextItem => i.kind === 'text');

interface Rect { l: number; t: number; r: number; b: number; what: string }
const textBox = (t: TextItem): Rect => ({ l: t.x, t: t.y - t.size * 0.74, r: t.x + measure(t.text, t.size, t), b: t.y + t.size * 0.22, what: t.text });
const hit = (a: Rect, b: Rect) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;

/** What must be true of every page, whatever the puzzle: nothing off the page, nothing on top of anything. */
function problems(p: Puzzle, layout: PuzzleLayout): string[] {
  const out: string[] = [];
  const { grid } = layout;
  const gridBox: Rect = { l: grid.originX - 3, t: grid.originY - 3, r: grid.originX + grid.cols * grid.cell + 3, b: grid.originY + grid.rows * grid.cell + 3, what: 'grid' };
  layout.pages.forEach((page, n) => {
    const boxes = texts(page).map(textBox);
    for (const b of boxes) if (b.t < TOP_BAR) out.push(`page ${n + 1}: "${b.what}" is under the tablet's bar`);
    for (const b of boxes) if (b.b > page.height - BOTTOM_BAR) out.push(`page ${n + 1}: "${b.what}" is under the tablet's page number`);
    for (const b of boxes) if (b.l < 30 || b.r > page.width - 30) out.push(`page ${n + 1}: "${b.what}" leaves the page`);
    const inGrid = (b: Rect) => n === 0 && hit(b, gridBox);
    const outside = boxes.filter(b => !inGrid(b));
    outside.forEach((a, i) => outside.slice(i + 1).forEach(b => hit(a, b) && out.push(`page ${n + 1}: "${a.what}" is on top of "${b.what}"`)));
    const numbers = boxes.filter(inGrid);
    const expected = n === 0 ? p.cells.flatMap(c => (c.number === undefined ? [] : [String(c.number)])) : [];
    if (numbers.map(b => b.what).join() !== expected.join()) out.push(`page ${n + 1}: the numbers in the grid are wrong`);
  });
  if (gridBox.r > 1404 - 30 || gridBox.b > 1872 - BOTTOM_BAR) out.push('the grid leaves the page');
  // Every word of every clue is printed, once, in order.
  const isClue = (t: TextItem) => t.gray === 0 && t.y > TOP_BAR + 40 && !(t.bold && /^\d+$/.test(t.text));
  const printed = layout.pages.flatMap(page => texts(page).filter(isClue)).map(t => t.text).join('').replace(/\s/g, '');
  const wanted = (['across', 'down'] as const).map(d => (p.clues.some(c => c.dir === d) ? d.toUpperCase() : '') + p.clues.filter(c => c.dir === d).map(c => plainText(c.text)).join('')).join('') + (p.notes ? `NOTE${p.notes}` : '');
  if (printed !== wanted.replace(/\s/g, '')) out.push('the clues are not all printed, once and in order');
  return out;
}

const cases: [string, string, LayoutStyle | undefined][] = [
  ['5×5', 'five.puz', undefined],
  ['9×9', 'nine.puz', undefined],
  ['15×15', 'fifteen.puz', undefined],
  ['15×15, large squares', 'fifteen.puz', 'large-grid'],
  ['21×21', 'twenty-one.puz', undefined],
  ['rebus with circles and a note', 'rebus.puz', undefined],
  ['one row', 'one-row.puz', undefined],
  ['non-Latin text', 'scripts.puz', undefined],
];

test.each(cases)('%s prints cleanly', (_name, file, style) => {
  const { puzzle } = open(file);
  const layout = print(puzzle, style);
  expect(problems(puzzle, layout)).toEqual([]);
  expect(layout.grid.cell).toBeGreaterThanOrEqual(MIN_SQUARE);
  expect(layout.clueSize).toBeGreaterThanOrEqual(layout.style === 'one-page' ? MIN_CLUE_BESIDE : MIN_CLUE);
  const { style: got, grid, clueSize, squareMm, warnings, pages } = layout;
  expect({ style: got, grid, clueSize, squareMm: Number(squareMm.toFixed(1)), warnings, pages: pages.length }).toMatchSnapshot('shape');
  expect(pages.map(p => p.items.map(i => (i.kind === 'text' ? `${i.x},${i.y} ${i.size}${i.bold ? 'b' : ''}${i.italic ? 'i' : ''} ${i.text}` : i.kind === 'rect' ? `rect ${i.x},${i.y} ${i.w}×${i.h}` : i.kind === 'line' ? `line ${i.x1},${i.y1} ${i.x2},${i.y2} ${i.width}` : `circle ${i.cx},${i.cy} ${i.r}`)))).toMatchSnapshot('drawing');
});

/** The same puzzle with every clue cut or padded to `k` times its length. */
function clueLength(puzzle: Puzzle, k: number): Puzzle {
  const filler = 'capital of the old kingdom near a river where it began its long run home before dark'.split(' ');
  return {
    ...puzzle,
    clues: puzzle.clues.map((c, i) => {
      let text = plainText(c.text);
      const want = Math.max(4, Math.round(text.length * k));
      for (let j = i; text.length < want; j++) text += ` ${filler[j % filler.length]}`;
      return { ...c, text: text.slice(0, want).trim() };
    }),
  };
}

test('a daily puzzle has its grid and every clue on one page', () => {
  const fifteen = open('fifteen.puz').puzzle;
  // Clues of 26 characters on average, then 30 and 34.
  for (const k of [1, 1.15, 1.3]) {
    const p = clueLength(fifteen, k);
    const one = print(p);
    expect(problems(p, one)).toEqual([]);
    expect(one.style).toBe('one-page');
    expect(one.pages).toHaveLength(1);
    expect(one.grid.cell).toBeGreaterThanOrEqual(62);
    expect(one.clueSize).toBeGreaterThanOrEqual(MIN_CLUE_BESIDE);
    expect(one.warnings).toEqual([]);
  }
  expect(print(fifteen).clueSize).toBeGreaterThanOrEqual(26);
});

test('longer clues take a second page rather than smaller print', () => {
  const wordy = print(clueLength(open('fifteen.puz').puzzle, 1.8));
  expect(wordy.style).toBe('split');
  expect(wordy.pages).toHaveLength(2);
  expect(wordy.clueSize).toBeGreaterThanOrEqual(MIN_CLUE);
  expect(wordy.warnings).toEqual([]);
});

test('squares are as large as the plan promises', () => {
  const large = print(open('fifteen.puz').puzzle, 'large-grid');
  expect(large.squareMm).toBeGreaterThan(7.3);
  expect(large.pages).toHaveLength(2);
  for (const mini of ['five.puz', 'nine.puz']) {
    const one = print(open(mini).puzzle);
    expect(one.pages).toHaveLength(1);
    expect(one.squareMm).toBeGreaterThan(9);
  }
  // A Sunday grid takes the whole width, at the size the owner was fine with.
  const sunday = print(open('twenty-one.puz').puzzle);
  expect(sunday.grid.cell).toBeGreaterThanOrEqual(62);
  expect(sunday.warnings).toEqual([]);
  const wide = print(buildFromRows(Array.from({ length: 22 }, () => 'A'.repeat(22))));
  expect(wide.warnings).toContain('small-squares');
});

test('the top and bottom of the page can be given back where nothing covers them', () => {
  const p = open('fifteen.puz').puzzle;
  const high = layoutPuzzle(p, { ...NOMAD, topInset: 30 });
  expect(high.grid.originY).toBe(print(p).grid.originY - TOP_BAR + 30);
  const lowest = (l: PuzzleLayout) => Math.max(...texts(l.pages[0]!).map(t => t.y));
  expect(lowest(layoutPuzzle(p, { ...NOMAD, bottomInset: 30 }))).toBeGreaterThan(1872 - BOTTOM_BAR);
});

test('a grid too large to write in is refused with a reason', () => {
  const p = buildFromRows(Array.from({ length: 25 }, () => 'A'.repeat(25)));
  expect(() => print(p)).toThrow(LayoutError);
  expect(() => print(p)).toThrow('A 25×25 grid would have squares of only 4.5 mm on this page, which is too small to write in.');
});

test('very long clues move on rather than disappear', () => {
  const long = 'word '.repeat(190).trim();
  const p = buildFromRows(['CAMP#', 'ALERT', 'RATIO', 'ERROR', '#MORE'], () => long);
  const layout = print(p);
  expect(problems(p, layout)).toEqual([]);
  const words = layout.pages.flatMap(page => texts(page)).map(t => t.text).join(' ').match(/word/g);
  expect(words).toHaveLength(1900);
  const unbroken = buildFromRows(['CAMP#', 'ALERT', 'RATIO', 'ERROR', '#MORE'], () => 'W'.repeat(900));
  expect(problems(unbroken, print(unbroken))).toEqual([]);
});

test('puzzles without clues, titles or authors still print', () => {
  const p = { ...buildFromRows(['AB', 'CD']), clues: [], title: '', author: '', copyright: '' };
  const layout = print(p);
  expect(layout.pages).toHaveLength(1);
  expect(texts(layout.pages[0]!)[0]!.text).toBe('Crossword');
});

test('long titles, authors and copyrights are shortened, not overlapped', () => {
  const long = { title: 'A very long title '.repeat(20), author: 'Someone with a long name '.repeat(10), copyright: '© 2026 A long list of owners '.repeat(10) };
  const p = { ...buildFromRows(['AB', 'CD']), ...long };
  expect(problems(p, print(p))).toEqual([]);
  // All three still get a share of the line.
  const line = texts(print(p).pages[0]!).map(t => t.text);
  for (const start of ['A very long', 'By Someone', '© 2026 A']) expect(line.some(t => t.startsWith(start) && t.endsWith('…'))).toBe(true);
  expect(problems(p, print({ ...p, title: 'Short' }))).toEqual([]);
});

test('text is broken at spaces, and italics keep their place', () => {
  const lines = wrap('One two <i>three four</i> five', 200, 30, measure);
  expect(lines.map(l => l.map(p => (p.italic ? `/${p.text}/` : p.text)))).toEqual([['One two', '/three/'], ['/four/', 'five']]);
  for (const line of lines) for (const p of line) expect(p.x + p.width).toBeLessThanOrEqual(200);
  const cut = wrap('W'.repeat(40), 200, 30, measure);
  expect(cut.map(l => l[0]!.text).join('')).toBe('W'.repeat(40));
  for (const line of cut) expect(line[0]!.width).toBeLessThanOrEqual(200);
  expect(wrap('', 200, 30, measure)).toEqual([[]]);
  expect(wrap('W', 5, 30, measure)).toHaveLength(1);
});

test('the listed characters are all a layout ever measures', () => {
  for (const file of ['fifteen.puz', 'scripts.puz', 'accents.puz', 'html-clues.puz', 'rebus.puz']) {
    const { puzzle } = open(file);
    const known = new Set(charactersOf(puzzle));
    const asked = new Set<string>();
    layoutPuzzle(puzzle, { ...NOMAD, measure: (t, s, f) => { for (const c of t) asked.add(c); return measure(t, s, f); } });
    expect([...asked].filter(c => !known.has(c))).toEqual([]);
  }
  expect(tableMeasurer(widths as WidthTable)('', 30)).toBe(0);
});

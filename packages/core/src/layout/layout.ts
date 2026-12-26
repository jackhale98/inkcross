/**
 * Turns a puzzle into printed pages. Nothing here knows about a tablet: it takes a page size and a way
 * to measure text, and gives back lines, rectangles and words with exact positions.
 */
import type { Clue, Dir, Puzzle } from '../model';
import type { DrawItem, GridGeometry, PageDrawing } from './drawList';
import type { MeasureText } from './measure';
import { type Line, wrap } from './wrap';

export type LayoutStyle = 'one-page' | 'split' | 'large-grid';

export interface LayoutOptions {
  width: number;
  height: number;
  measure: MeasureText;
  /** 'auto' puts minis on one page and everything else on two. */
  style?: LayoutStyle | 'auto';
}

export interface PuzzleLayout {
  style: LayoutStyle;
  pages: PageDrawing[];
  /** Always on the first page. */
  grid: GridGeometry;
  clueSize: number;
  /** One side of a square on paper. */
  squareMm: number;
  warnings: ('small-squares' | 'long-clue-cut')[];
}

export class LayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LayoutError';
  }
}

export const MIN_SQUARE = 60;
export const MAX_SQUARE = 130;
export const MIN_CLUE = 28;
/** Below this the owner is warned before the note is made. 5.5 mm. */
const COMFORTABLE = 65;
/** Larger text is worth this many pixels off each square, and no more. */
const TEXT_IS_WORTH = 3;
const DPI = 300;

const MARGIN = 36;
const GAP = 28;
const MIN_COLUMN = 240;
const BLACK = 0;
const MID = 120;
const SHADE = 222;

const lineHeight = (size: number) => Math.round(size * 1.18);
const clueGap = (size: number) => Math.round(size * 0.32);

interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One clue, or one heading, already broken into lines. */
interface Block {
  kind: 'heading' | 'clue' | 'note';
  label: string;
  lines: Line[];
}

interface Placed {
  items: DrawItem[];
  /** How far down each area was used. */
  used: number[];
}

export function layoutPuzzle(puzzle: Puzzle, options: LayoutOptions): PuzzleLayout {
  const { width, height, measure } = options;
  const innerWidth = width - 2 * MARGIN;
  const top = MARGIN + 52;
  const bottom = height - MARGIN - (puzzle.copyright ? 30 : 0);
  const largest = Math.min(MAX_SQUARE, Math.floor((innerWidth - 4) / puzzle.width), Math.floor((bottom - top - 4) / puzzle.height));
  if (largest < MIN_SQUARE) {
    const mm = ((largest / DPI) * 25.4).toFixed(1);
    throw new LayoutError(
      `A ${puzzle.width}×${puzzle.height} grid would have squares of only ${mm} mm on this page, which is too small to write in.`,
    );
  }

  const flow = new ClueFlow(puzzle, measure);
  const style = options.style && options.style !== 'auto' ? options.style : puzzle.width <= 9 && puzzle.height <= 9 ? 'one-page' : 'split';
  const chosen =
    (style === 'one-page' && fitBeside(flow, puzzle, ['across', 'down'], true, largest, top, bottom, innerWidth)) ||
    (style !== 'large-grid' && fitBeside(flow, puzzle, ['across'], puzzle.clues.every(c => c.dir === 'across'), largest, top, bottom, innerWidth)) ||
    null;

  const warnings: PuzzleLayout['warnings'] = [];
  const cell = chosen?.cell ?? largest;
  const grid: GridGeometry = { page: 0, originX: MARGIN + 2, originY: top + 2, cell, rows: puzzle.height, cols: puzzle.width };
  const first: DrawItem[] = [...header(puzzle, width, measure), ...gridItems(puzzle, grid, measure), ...footer(puzzle, height, width, measure)];
  if (chosen) first.push(...chosen.items);
  const pages: PageDrawing[] = [{ width, height, items: first }];

  const size = chosen?.size ?? 0;
  const missing: Dir[] = chosen ? (['across', 'down'] as const).filter(d => !chosen.dirs.includes(d)) : ['across', 'down'];
  const rest = missing.filter(d => puzzle.clues.some(c => c.dir === d));
  const needsNote = puzzle.notes !== '' && !(chosen && chosen.noteIncluded);
  let clueSize = size || MIN_CLUE;
  if (rest.length || needsNote) {
    const more = cluePages(flow, puzzle, rest, needsNote, width, height, bottom, measure);
    pages.push(...more.pages);
    if (more.cut) warnings.push('long-clue-cut');
    if (!size) clueSize = more.size;
  }
  if (cell < COMFORTABLE) warnings.push('small-squares');
  return { style: chosen ? (chosen.dirs.length === 2 ? 'one-page' : 'split') : 'large-grid', pages, grid, clueSize, squareMm: (cell / DPI) * 25.4, warnings };
}

interface Beside {
  cell: number;
  size: number;
  items: DrawItem[];
  dirs: Dir[];
  noteIncluded: boolean;
}

/** The largest squares that still leave room for these clues beside and below the grid. */
function fitBeside(
  flow: ClueFlow,
  puzzle: Puzzle,
  dirs: Dir[],
  last: boolean,
  largest: number,
  top: number,
  bottom: number,
  innerWidth: number,
): Beside | null {
  const withNote = last && puzzle.notes !== '';
  const largestFor = (size: number, smallest: number): Beside | null => {
    for (let cell = largest; cell >= smallest; cell--) {
      const placed = flow.place(dirs, withNote, size, areasAround(puzzle, cell, size, top, bottom, innerWidth), false);
      if (placed) return { cell, size, items: placed.items, dirs, noteIncluded: withNote };
    }
    return null;
  };
  const base = largestFor(MIN_CLUE, MIN_SQUARE);
  if (!base) return null;
  for (const size of [36, 34, 32, 30]) {
    const better = largestFor(size, Math.max(MIN_SQUARE, base.cell - TEXT_IS_WORTH));
    if (better) return better;
  }
  return base;
}

/** Columns to the right of the grid, then columns under it, in reading order. */
function areasAround(puzzle: Puzzle, cell: number, size: number, top: number, bottom: number, innerWidth: number): Area[] {
  const gridW = puzzle.width * cell + 4;
  const gridH = puzzle.height * cell + 4;
  const areas: Area[] = [];
  const target = size * 12;
  const underTop = top + gridH + GAP;
  const under = bottom - underTop;
  if (under >= size * 3) {
    const n = Math.max(1, Math.floor((innerWidth + GAP) / (target + GAP)));
    const w = Math.floor((innerWidth - (n - 1) * GAP) / n);
    for (let i = 0; i < n; i++) areas.push({ x: MARGIN + i * (w + GAP), y: underTop, w, h: under });
  }
  const right = innerWidth - gridW - GAP;
  if (right >= MIN_COLUMN) {
    const n = Math.max(1, Math.floor((right + GAP) / (target + GAP)));
    const w = Math.floor((right - (n - 1) * GAP) / n);
    const side: Area[] = [];
    for (let i = 0; i < n; i++) side.push({ x: MARGIN + gridW + GAP + i * (w + GAP), y: top, w, h: under >= size * 3 ? gridH : bottom - top });
    areas.unshift(...side);
  }
  return areas;
}

/** Whole pages of clues, in the largest text that needs no extra page. */
function cluePages(
  flow: ClueFlow,
  puzzle: Puzzle,
  dirs: Dir[],
  withNote: boolean,
  width: number,
  height: number,
  bottom: number,
  measure: MeasureText,
): { pages: PageDrawing[]; size: number; cut: boolean } {
  const top = MARGIN + 52;
  const inner = width - 2 * MARGIN;
  const columns = (n: number, pages: number): Area[] => {
    const w = Math.floor((inner - (n - 1) * GAP) / n);
    return Array.from({ length: n * pages }, (_, i) => ({ x: MARGIN + (i % n) * (w + GAP), y: top, w, h: bottom - top }));
  };
  for (let count = 1; ; count++) {
    for (const size of [38, 36, 34, 32, 30, MIN_CLUE]) {
      for (const n of [2, 3]) {
        const last = size === MIN_CLUE && n === 3;
        const placed = flow.place(dirs, withNote, size, columns(n, count), last && count >= 2);
        if (!placed) continue;
        const pages = Array.from({ length: count }, (_, p) => ({
          width,
          height,
          items: [...header(puzzle, width, measure), ...footer(puzzle, height, width, measure), ...placed.items.slice(placed.used[p * n]!, placed.used[(p + 1) * n])],
        }));
        return { pages, size, cut: flow.cut };
      }
    }
    if (count > 60) throw new LayoutError('These clues are too long to print.');
  }
}

class ClueFlow {
  cut = false;
  private readonly wrapped = new Map<string, Block[]>();
  constructor(
    private readonly puzzle: Puzzle,
    private readonly measure: MeasureText,
  ) {}

  private blocks(dirs: Dir[], withNote: boolean, size: number, width: number): { blocks: Block[]; indent: number } {
    const widest = Math.max(1, ...this.puzzle.clues.map(c => c.number));
    const indent = Math.ceil(this.measure('0'.repeat(String(widest).length), size, { bold: true }) + size * 0.4);
    const key = `${dirs.join()}|${withNote}|${size}|${width}`;
    let blocks = this.wrapped.get(key);
    if (!blocks) {
      blocks = [];
      for (const dir of dirs) {
        const clues = this.puzzle.clues.filter((c: Clue) => c.dir === dir);
        if (!clues.length) continue;
        blocks.push({ kind: 'heading', label: dir === 'across' ? 'ACROSS' : 'DOWN', lines: [[]] });
        for (const c of clues) {
          blocks.push({ kind: 'clue', label: String(c.number), lines: wrap(c.text, width - indent, size, this.measure) });
        }
      }
      if (withNote) {
        blocks.push({ kind: 'heading', label: 'NOTE', lines: [[]] });
        for (const part of this.puzzle.notes.split('\n')) {
          blocks.push({ kind: 'note', label: '', lines: wrap(part, width, size, this.measure) });
        }
      }
      this.wrapped.set(key, blocks);
    }
    return { blocks, indent };
  }

  /**
   * Fills the areas in order. A clue stays in one piece unless `mayCut`, and a heading is never left
   * alone at the foot of a column. Null when it does not all fit.
   */
  place(dirs: Dir[], withNote: boolean, size: number, areas: Area[], mayCut: boolean): Placed | null {
    const items: DrawItem[] = [];
    const used = [0];
    const step = lineHeight(size);
    const gap = clueGap(size);
    let a = 0;
    let y = 0;
    const next = () => {
      a++;
      y = 0;
      used.push(items.length);
    };
    this.cut = false;
    // Columns can have different widths, so each block is wrapped for the column it lands in.
    const total = areas.length ? this.blocks(dirs, withNote, size, areas[0]!.w).blocks.length : 0;
    if (!total) return areas.length || (!dirs.length && !withNote) ? { items, used: areas.reduce(u => [...u, 0], [0]) } : null;
    for (let b = 0; b < total; b++) {
      for (;;) {
        const area = areas[a];
        if (!area) return null;
        const { blocks, indent } = this.blocks(dirs, withNote, size, area.w);
        const block = blocks[b]!;
        const start = y === 0 ? 0 : y + (block.kind === 'heading' ? gap * 2 : gap);
        const following = block.kind === 'heading' && blocks[b + 1] ? gap + blocks[b + 1]!.lines.length * step : 0;
        const need = block.lines.length * step;
        if (start + need + following <= area.h) {
          this.draw(items, block, block.lines, area, start, size, indent, true);
          y = start + need;
          break;
        }
        const room = Math.floor((area.h - start) / step);
        if (mayCut && y === 0 && block.kind !== 'heading' && room > 0) {
          // Longer than a whole column: carry on in the next one.
          let from = 0;
          this.cut = true;
          while (from < block.lines.length) {
            const here = areas[a];
            if (!here) return null;
            const fit = Math.max(1, Math.floor(here.h / step));
            const part = block.lines.slice(from, from + fit);
            this.draw(items, block, part, here, 0, size, indent, from === 0);
            y = part.length * step;
            from += fit;
            if (from < block.lines.length) next();
          }
          break;
        }
        if (mayCut && y === 0 && block.kind === 'heading') {
          this.draw(items, block, block.lines, area, 0, size, indent, true);
          y = need;
          break;
        }
        next();
      }
    }
    while (used.length <= areas.length) used.push(items.length);
    return { items, used };
  }

  private draw(items: DrawItem[], block: Block, lines: Line[], area: Area, y: number, size: number, indent: number, labelled: boolean) {
    const step = lineHeight(size);
    const base = (i: number) => Math.round(area.y + y + i * step + size * 0.92);
    if (labelled && block.label) {
      const w = this.measure(block.label, size, { bold: true });
      const x = block.kind === 'heading' ? area.x : area.x + indent - size * 0.4 - w;
      items.push({ kind: 'text', x: Math.round(x), y: base(0), size, text: block.label, gray: BLACK, bold: true });
    }
    const left = area.x + (block.kind === 'clue' ? indent : 0);
    lines.forEach((line, i) => {
      for (const piece of line) {
        const item: DrawItem = { kind: 'text', x: Math.round(left + piece.x), y: base(i), size, text: piece.text, gray: BLACK };
        if (piece.italic) item.italic = true;
        items.push(item);
      }
    });
  }
}

/** Cuts a line of text to a width, with an ellipsis if anything was lost. */
function shorten(text: string, size: number, max: number, measure: MeasureText, bold = false): string {
  if (measure(text, size, { bold }) <= max) return text;
  const chars = [...text];
  while (chars.length && measure(`${chars.join('')}…`, size, { bold }) > max) chars.pop();
  return chars.length ? `${chars.join('').trimEnd()}…` : '';
}

function header(p: Puzzle, width: number, measure: MeasureText): DrawItem[] {
  const inner = width - 2 * MARGIN;
  const by = p.author ? shorten(/^by\b/i.test(p.author) ? p.author : `By ${p.author}`, 26, inner * 0.4, measure) : '';
  const byWidth = by ? measure(by, 26) : 0;
  const title = shorten(p.title || 'Crossword', 34, inner - byWidth - (by ? GAP : 0), measure, true);
  const items: DrawItem[] = [{ kind: 'text', x: MARGIN, y: MARGIN + 32, size: 34, text: title, gray: BLACK, bold: true }];
  if (by) items.push({ kind: 'text', x: Math.floor(width - MARGIN - byWidth), y: MARGIN + 32, size: 26, text: by, gray: BLACK });
  return items;
}

function footer(p: Puzzle, height: number, width: number, measure: MeasureText): DrawItem[] {
  if (!p.copyright) return [];
  const text = shorten(p.copyright, 20, width - 2 * MARGIN, measure);
  return [{ kind: 'text', x: MARGIN, y: height - MARGIN - 2, size: 20, text, gray: MID }];
}

/** Numbers and circles are mid-grey, so the pen's black stands out. */
export function gridItems(p: Puzzle, g: GridGeometry, measure: MeasureText): DrawItem[] {
  const items: DrawItem[] = [];
  const x = (col: number) => g.originX + col * g.cell;
  const y = (row: number) => g.originY + row * g.cell;
  const right = x(g.cols);
  const bottom = y(g.rows);
  for (const c of p.cells) {
    if (!c.block && c.shaded) items.push({ kind: 'rect', x: x(c.col), y: y(c.row), w: g.cell, h: g.cell, gray: SHADE });
  }
  for (let row = 0; row < g.rows; row++) {
    for (let col = 0; col < g.cols; col++) {
      let end = col;
      while (end < g.cols && p.cells[row * g.cols + end]!.block) end++;
      if (end > col) items.push({ kind: 'rect', x: x(col), y: y(row), w: (end - col) * g.cell, h: g.cell, gray: BLACK });
      col = Math.max(col, end);
    }
  }
  for (let i = 1; i < g.cols; i++) items.push({ kind: 'line', x1: x(i), y1: g.originY, x2: x(i), y2: bottom, width: 2, gray: BLACK });
  for (let i = 1; i < g.rows; i++) items.push({ kind: 'line', x1: g.originX, y1: y(i), x2: right, y2: y(i), width: 2, gray: BLACK });
  items.push(
    { kind: 'line', x1: g.originX - 2, y1: g.originY, x2: right + 2, y2: g.originY, width: 4, gray: BLACK },
    { kind: 'line', x1: g.originX - 2, y1: bottom, x2: right + 2, y2: bottom, width: 4, gray: BLACK },
    { kind: 'line', x1: g.originX, y1: g.originY - 2, x2: g.originX, y2: bottom + 2, width: 4, gray: BLACK },
    { kind: 'line', x1: right, y1: g.originY - 2, x2: right, y2: bottom + 2, width: 4, gray: BLACK },
  );
  const size = Math.max(17, Math.min(24, Math.round(g.cell * 0.27)));
  for (const c of p.cells) {
    if (c.block) continue;
    if (c.circled) {
      items.push({ kind: 'circle', cx: x(c.col) + g.cell / 2, cy: y(c.row) + g.cell / 2, r: g.cell / 2 - 4, width: 2, gray: MID });
    }
    if (c.number !== undefined) {
      const text = String(c.number);
      const fit = Math.min(size, Math.floor((size * (g.cell - 10)) / Math.max(1, measure(text, size))));
      items.push({ kind: 'text', x: x(c.col) + 5, y: y(c.row) + Math.round(fit * 0.75) + 5, size: fit, text, gray: MID });
    }
  }
  return items;
}

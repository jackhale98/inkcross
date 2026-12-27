/** Decides which square each stroke belongs to. PLAN.md section 8. */
import { cellAt, type GridGeometry } from '../layout/drawList';
import type { InkPoint, InkStroke } from './types';

/** Supernote pen types that are not handwriting: the lasso and the marker. */
const NOT_WRITING = [4, 11];

/** Only handwritten strokes on the main layer count. The host asks this before handing strokes over. */
export function isWriting(stroke: { penType: number; layer: number }): boolean {
  return stroke.layer === 0 && !NOT_WRITING.includes(stroke.penType);
}

/** Digitiser units per page pixel, as reported from real devices. */
export const DIGITISER_SCALE = 8.45;

/**
 * Some pen events have carried digitiser units instead of pixels. A stroke that reaches well past any
 * edge of the page is scaled back. Returns the ids of those strokes, so they can be logged.
 */
export function toPagePixels(strokes: InkStroke[], page: { width: number; height: number }): { strokes: InkStroke[]; rescaled: string[] } {
  const rescaled: string[] = [];
  const out = strokes.map(s => {
    if (!s.points.some(p => p.x > page.width * 1.2 || p.y > page.height * 1.2)) return s;
    rescaled.push(s.id);
    return { id: s.id, points: s.points.map(p => ({ ...p, x: p.x / DIGITISER_SCALE, y: p.y / DIGITISER_SCALE })) };
  });
  return { strokes: out, rescaled };
}

/** A stroke counts as in a square outright when this much of its ink is there. */
const CLEAR_SHARE = 0.6;
/** A square with less of the ink than this is never considered. */
const SOME_SHARE = 0.15;
/** Strokes this close, in squares, touch. */
const TOUCH = 0.07;
/** Nobody writes a letter this many squares wide or tall. It is a doodle or a crossing-out line. */
const TOO_BIG = 1.9;

export interface Assignment {
  /** Strokes by square, in the order they were written. Squares without ink are absent. */
  cells: Map<number, InkStroke[]>;
  /** Scrap work outside the grid, and marks on blocks. */
  ignored: string[];
}

interface Spread {
  total: number;
  inCell: Map<number, number>;
}

/** How much of a stroke's length lies in each square. A dot counts as one unit where it is. */
function spread(stroke: InkStroke, grid: GridGeometry): Spread {
  const inCell = new Map<number, number>();
  let total = 0;
  const add = (x: number, y: number, amount: number) => {
    total += amount;
    const cell = cellAt(grid, x, y);
    if (cell >= 0) inCell.set(cell, (inCell.get(cell) ?? 0) + amount);
  };
  const points = stroke.points;
  const step = grid.cell / 16;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(length > 0) || !Number.isFinite(length)) continue;
    const parts = Math.min(400, Math.ceil(length / step));
    for (let k = 0; k < parts; k++) {
      const t = (k + 0.5) / parts;
      add(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, length / parts);
    }
  }
  if (total === 0 && points.length) add(points[0]!.x, points[0]!.y, 1);
  return { total, inCell };
}

function extent(stroke: InkStroke): number {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const p of stroke.points) {
    left = Math.min(left, p.x);
    top = Math.min(top, p.y);
    right = Math.max(right, p.x);
    bottom = Math.max(bottom, p.y);
  }
  return Math.max(right - left, bottom - top);
}

export function assignStrokes(strokes: InkStroke[], grid: GridGeometry, isBlock: (index: number) => boolean = () => false): Assignment {
  const home = new Map<string, number>();
  const ignored: string[] = [];
  const unclear: { stroke: InkStroke; options: [number, number][] }[] = [];
  const sure = new Map<number, InkStroke[]>();

  for (const stroke of strokes) {
    const { total, inCell } = spread(stroke, grid);
    let inside = 0;
    inCell.forEach(v => (inside += v));
    const options = [...inCell.entries()].filter(([cell]) => !isBlock(cell)).sort((a, b) => b[1] - a[1]);
    const best = options[0];
    if (!best || inside < total / 2 || extent(stroke) > grid.cell * TOO_BIG) {
      ignored.push(stroke.id);
      continue;
    }
    if (best[1] >= total * CLEAR_SHARE) {
      home.set(stroke.id, best[0]);
      sure.set(best[0], [...(sure.get(best[0]) ?? []), stroke]);
    } else {
      unclear.push({ stroke, options: options.filter(([, v]) => v >= total * SOME_SHARE) });
    }
  }

  for (const { stroke, options } of unclear) {
    let cell = options[0]![0];
    let nearest = grid.cell * TOUCH;
    for (const [option] of options) {
      for (const other of sure.get(option) ?? []) {
        const d = gapBetween(stroke.points, other.points);
        if (d < nearest) {
          nearest = d;
          cell = option;
        }
      }
    }
    home.set(stroke.id, cell);
  }

  const cells = new Map<number, InkStroke[]>();
  for (const stroke of strokes) {
    const cell = home.get(stroke.id);
    if (cell !== undefined) cells.set(cell, [...(cells.get(cell) ?? []), stroke]);
  }
  return { cells, ignored };
}

/** A rest of the pen, too small to be a letter. */
export const isDot = (strokes: InkStroke[], grid: GridGeometry): boolean => strokes.every(s => extent(s) < grid.cell * 0.12);

/** Smallest distance between two strokes. */
export function gapBetween(a: InkPoint[], b: InkPoint[]): number {
  let best = Infinity;
  for (let i = 0; i < a.length; i++) {
    for (let k = 0; k < b.length; k++) {
      const a2 = a[i + 1];
      const b2 = b[k + 1];
      if (a2 && b2 && cross(a[i]!, a2, b[k]!, b2)) return 0;
      best = Math.min(best, toSegment(a[i]!, b[k]!, b[k + 1] ?? b[k]!), toSegment(b[k]!, a[i]!, a[i + 1] ?? a[i]!));
      if (best === 0) return 0;
    }
  }
  return best;
}

/** Which side of the line a–b the point is on. */
const side = (a: InkPoint, b: InkPoint, p: InkPoint) => Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
const cross = (a: InkPoint, b: InkPoint, c: InkPoint, d: InkPoint) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

function toSegment(p: InkPoint, a: InkPoint, b: InkPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Changes whenever the ink in a square does, so untouched squares can keep their last reading. */
export function inkKey(strokes: InkStroke[]): string {
  let count = 0;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const s of strokes) {
    for (const p of s.points) {
      count++;
      left = Math.min(left, p.x);
      top = Math.min(top, p.y);
      right = Math.max(right, p.x);
      bottom = Math.max(bottom, p.y);
    }
  }
  return count === 0 ? 'empty' : [strokes.length, count, ...[left, top, right, bottom].map(n => n.toFixed(1))].join(':');
}

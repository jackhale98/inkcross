/** The marks that Check leaves on a square, each as one line with no lifting of the pen. */
import { cellBox, type GridGeometry } from './drawList';

/** `rewrite` is for the letter sheet, where a frame cannot hide behind the letter. */
export type Mark = 'wrong' | 'unsure' | 'rewrite';

export interface MarkPoint {
  x: number;
  y: number;
}

/** Whole pixels, because the tablet's geometry takes nothing else. */
export function markPath(mark: Mark, g: GridGeometry, cell: number): MarkPoint[] {
  return { wrong: triangle, unsure: question, rewrite: frame }[mark](g, cell);
}

/** Wound inwards, so that it looks solid. */
function triangle(g: GridGeometry, cell: number): MarkPoint[] {
  const box = cellBox(g, cell);
  const side = Math.round(g.cell * 0.26);
  const right = box.right - 5;
  const top = box.top + 5;
  const points: MarkPoint[] = [];
  const add = (x: number, y: number) => points.push({ x: Math.round(x), y: Math.round(y) });
  for (let inset = 0; side - inset * 3.4 > 2; inset += 2) {
    add(right - side + inset * 2.4, top + inset);
    add(right - inset, top + inset);
    add(right - inset, top + side - inset * 2.4);
    add(right - side + inset * 2.4, top + inset);
  }
  return points;
}

/** Twice around, just inside the lines. */
function frame(g: GridGeometry, cell: number): MarkPoint[] {
  const { left, top, right, bottom } = cellBox(g, cell);
  return [4, 6].flatMap(d => [
    { x: left + d, y: top + d },
    { x: right - d, y: top + d },
    { x: right - d, y: bottom - d },
    { x: left + d, y: bottom - d },
    { x: left + d, y: top + d },
  ]);
}

const QUESTION = [[0, 0.25], [0.08, 0.1], [0.3, 0], [0.5, 0.08], [0.6, 0.25], [0.5, 0.42], [0.3, 0.55], [0.3, 0.75]] as const;

function question(g: GridGeometry, cell: number): MarkPoint[] {
  const box = cellBox(g, cell);
  const h = Math.round(g.cell * 0.36);
  const left = box.right - 6 - Math.round(h * 0.6);
  return QUESTION.map(([x, y]) => ({ x: Math.round(left + x * h), y: Math.round(box.top + 6 + y * h) }));
}

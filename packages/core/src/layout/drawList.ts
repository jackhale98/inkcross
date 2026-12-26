/**
 * What a page looks like, in page pixels, without saying who draws it.
 * The Kotlin module draws this to PNG; the PWA draws the same list to canvas.
 */
export interface FontStyle {
  bold?: boolean;
  italic?: boolean;
}

export interface RectItem {
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0 = black, 255 = white. */
  gray: number;
}

export interface LineItem {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  gray: number;
}

/** Outline only. Used for circled squares. */
export interface CircleItem {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
  width: number;
  gray: number;
}

export interface TextItem extends FontStyle {
  kind: 'text';
  /** Left edge of the first glyph. */
  x: number;
  /** Baseline, not top. */
  y: number;
  /** Font size in pixels. */
  size: number;
  text: string;
  gray: number;
}

export type DrawItem = RectItem | LineItem | CircleItem | TextItem;

export interface PageDrawing {
  width: number;
  height: number;
  /** Painted in order on a white page. */
  items: DrawItem[];
}

/** Where the squares are on one page. Saved with the puzzle so ink can be mapped back. */
export interface GridGeometry {
  page: number;
  originX: number;
  originY: number;
  /** Side of one square. */
  cell: number;
  rows: number;
  cols: number;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function cellBox(g: GridGeometry, index: number): Box {
  const row = Math.floor(index / g.cols);
  const col = index % g.cols;
  const left = g.originX + col * g.cell;
  const top = g.originY + row * g.cell;
  return { left, top, right: left + g.cell, bottom: top + g.cell };
}

/** Index of the square containing a point, or -1 when the point is off the grid. */
export function cellAt(g: GridGeometry, x: number, y: number): number {
  const col = Math.floor((x - g.originX) / g.cell);
  const row = Math.floor((y - g.originY) / g.cell);
  if (col < 0 || row < 0 || col >= g.cols || row >= g.rows) return -1;
  return row * g.cols + col;
}

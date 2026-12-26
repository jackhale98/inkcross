import type { Dir } from '../model';

/** A run of two or more white squares, and the number it starts with. */
export interface Slot {
  dir: Dir;
  number: number;
  cells: number[];
}

export interface Numbering {
  /** By cell index. */
  numbers: (number | undefined)[];
  /** In square order, Across before Down when both start in one square. */
  slots: Slot[];
}

/** The usual rule: a square is numbered when a word of at least two letters starts there. */
export function numberGrid(width: number, height: number, isBlock: (index: number) => boolean): Numbering {
  const numbers: (number | undefined)[] = new Array(width * height).fill(undefined);
  const slots: Slot[] = [];
  const open = (row: number, col: number) => row >= 0 && col >= 0 && row < height && col < width && !isBlock(row * width + col);
  let next = 1;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      if (!open(row, col)) continue;
      const across = !open(row, col - 1) && open(row, col + 1);
      const down = !open(row - 1, col) && open(row + 1, col);
      if (!across && !down) continue;
      const number = next++;
      numbers[row * width + col] = number;
      if (across) {
        const cells: number[] = [];
        for (let c = col; open(row, c); c++) cells.push(row * width + c);
        slots.push({ dir: 'across', number, cells });
      }
      if (down) {
        const cells: number[] = [];
        for (let r = row; open(r, col); r++) cells.push(r * width + col);
        slots.push({ dir: 'down', number, cells });
      }
    }
  }
  return { numbers, slots };
}

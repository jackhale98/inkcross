export type FormatErrorCode =
  /** Larger than 5 MB, or a grid larger than 50×50. */
  | 'too-large'
  /** A web page or some other kind of file. */
  | 'not-a-puzzle'
  /** A real puzzle of a kind we do not read. */
  | 'unsupported'
  /** The right kind of file, but cut short or inconsistent. */
  | 'damaged';

/** The message is written for the person solving, and can be shown as it is. */
export class FormatError extends Error {
  constructor(
    readonly code: FormatErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'FormatError';
  }
}

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_GRID_SIDE = 50;

export interface ParsedPuzzle {
  puzzle: import('../model').Puzzle;
  /** Things that were odd but survivable. For logs and Diagnostics. */
  warnings: string[];
}

export interface PuzzleOrigin {
  sourceId: string;
  url?: string;
  fetchedAt?: string;
}

export function checkGridSize(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new FormatError('damaged', 'This file does not say how big its grid is.');
  }
  if (width > MAX_GRID_SIDE || height > MAX_GRID_SIDE) {
    throw new FormatError('too-large', `This grid is ${width}×${height}. The limit is ${MAX_GRID_SIDE}×${MAX_GRID_SIDE}.`);
  }
}

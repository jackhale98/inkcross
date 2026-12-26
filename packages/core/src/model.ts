export type Dir = 'across' | 'down';

export interface Cell {
  row: number;
  col: number;
  block: boolean;
  number?: number;
  /** Upper case. More than one character means rebus. Undefined when unknown or locked. */
  solution?: string;
  circled?: boolean;
  shaded?: boolean;
}

export interface Clue {
  dir: Dir;
  number: number;
  /** Plain text. The only markup ever present is balanced `<i>`…`</i>`; see text/clueText.ts. */
  text: string;
  /** Indexes into Puzzle.cells, in order. */
  cells: number[];
}

export interface Puzzle {
  schema: 1;
  /** Stable hash of size, blocks and clues. Never of the title or date. */
  id: string;
  title: string;
  author: string;
  copyright: string;
  notes: string;
  /** ISO date, if the source knows it. */
  date?: string;
  width: number;
  height: number;
  cells: Cell[];
  clues: Clue[];
  /** 'locked' = scrambled .puz; 'none' = published without answers. */
  solutionState: 'present' | 'locked' | 'none';
  origin: { sourceId: string; url?: string; fetchedAt?: string };
}

import type {Box, InkStroke, MarkPoint} from '@inkcross/core';

export interface PageStroke extends InkStroke {
  penType: number;
  layer: number;
}

export interface PageRead {
  strokes: PageStroke[];
  /** Something on the layer for our marks is not ours, so that layer must be left alone. */
  inTheWay: boolean;
}

/** What Check needs from the tablet. Nothing here can change or remove what somebody wrote. */
export interface PageHost {
  /** Null when no note is open. */
  openPage(): Promise<{path: string; page: number} | null>;
  /** How often the pen was lifted since the plugin started. Shows whether somebody wrote during a check. */
  penCount(): number;
  /** Reading looks at the saved note, so this comes first. */
  save(): Promise<void>;
  /** The handwriting on the main layer of a saved page. */
  read(path: string, page: number): Promise<PageRead>;
  /**
   * Takes away the marks of the last check and draws these, on a layer of their own. Changes nothing and
   * says false if the pen was used since it had been lifted `pens` times.
   */
  showMarks(path: string, page: number, marks: MarkPoint[][], pens: number): Promise<boolean>;
  /** What the lasso holds, in page pixels. Takes the lasso away. */
  takeSelection(): Promise<Box | null>;
  /** A message that goes away by itself. */
  say(message: string): Promise<void>;
  /** A message that stays until it is answered. True for `yes`. */
  ask(message: string, no: string, yes: string): Promise<boolean>;
  showView(): Promise<void>;
  /** Frees what the tablet kept for `read`. */
  release(): void;
}

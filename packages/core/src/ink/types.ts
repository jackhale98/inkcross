export interface InkPoint {
  x: number;
  y: number;
  t?: number;
  p?: number;
}

export interface InkStroke {
  id: string;
  points: InkPoint[];
}

/** A letter somebody wrote, and which letter it is. */
export interface LetterSample {
  letter: string;
  strokes: InkStroke[];
}

export interface LetterGuess {
  /** Best first, A–Z only, confidences sum to at most 1. `letter` is a whole word when a square holds several. */
  candidates: { letter: string; confidence: number }[];
}

/** Must never be given the solution. See "Honest checking" in PLAN.md section 8. */
export interface LetterRecognizer {
  readonly id: string;
  recognize(cells: { cellIndex: number; strokes: InkStroke[] }[]): Promise<Map<number, LetterGuess>>;
}

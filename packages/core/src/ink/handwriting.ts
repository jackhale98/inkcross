/**
 * The owner's own letters, which make the reader better at their writing. They come from the letter sheet
 * and from letters confirmed in puzzles. InkCross sends them nowhere.
 */
import type { InkStroke, LetterSample } from './types';

export const HANDWRITING_SCHEMA = 1;
/** For each letter. Older ones make way, so that the reader keeps up with how somebody writes now. */
export const SAMPLES_KEPT = 8;

export interface StoredSample {
  letter: string;
  at: string;
  /** The code of a letter sheet, or 'puzzle'. */
  from: string;
  /** x, y, x, y, … for each stroke, in whole pixels from the corner of the letter. */
  strokes: number[][];
}

export interface Handwriting {
  schema: typeof HANDWRITING_SCHEMA;
  samples: StoredSample[];
}

export const emptyHandwriting = (): Handwriting => ({ schema: HANDWRITING_SCHEMA, samples: [] });

export function storedSample(letter: string, strokes: InkStroke[], from: string, at: string): StoredSample {
  const points = strokes.flatMap(s => s.points);
  const left = Math.min(...points.map(p => p.x));
  const top = Math.min(...points.map(p => p.y));
  return { letter, at, from, strokes: strokes.map(s => s.points.flatMap(p => [Math.round(p.x - left), Math.round(p.y - top)])) };
}

const inkOf = (s: StoredSample) => `${s.letter}${JSON.stringify(s.strokes)}`;

/** Also how two copies are brought together. The same ink counts once. */
export function addLetters(to: Handwriting, samples: StoredSample[]): Handwriting {
  const all = new Map([...to.samples, ...samples].map(s => [inkOf(s), s]));
  const newest = [...all.values()].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const count = new Map<string, number>();
  const kept = newest.filter(s => {
    const n = (count.get(s.letter) ?? 0) + 1;
    count.set(s.letter, n);
    return n <= SAMPLES_KEPT;
  });
  return { schema: HANDWRITING_SCHEMA, samples: kept };
}

/** A sheet that is checked again says everything anew. */
export const withoutSource = (h: Handwriting, from: string): Handwriting => ({ ...h, samples: h.samples.filter(s => s.from !== from) });

/** Letters with at least one sample. */
export const lettersKnown = (h: Handwriting): Set<string> => new Set(h.samples.map(s => s.letter));

export function samplesFor(h: Handwriting): LetterSample[] {
  return h.samples.map((s, n) => ({
    letter: s.letter,
    strokes: s.strokes.map((xy, i) => ({
      id: `${n}-${i}`,
      points: Array.from({ length: xy.length / 2 }, (_, k) => ({ x: xy[2 * k]!, y: xy[2 * k + 1]! })),
    })),
  }));
}

const isStroke = (v: unknown): v is number[] =>
  Array.isArray(v) && v.length >= 2 && v.length <= 8000 && v.length % 2 === 0 && v.every(n => typeof n === 'number' && Number.isFinite(n));

/** Null if the file cannot be used. Damaged samples are dropped, and the rest kept. */
export function readHandwriting(text: string): Handwriting | null {
  let data: { schema?: unknown; samples?: unknown };
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    return null;
  }
  if (data?.schema !== HANDWRITING_SCHEMA || !Array.isArray(data.samples)) return null;
  const sound = (data.samples as Partial<StoredSample>[]).filter(
    (s): s is StoredSample =>
      typeof s === 'object' &&
      s !== null &&
      /^[A-Z]$/.test(String(s.letter)) &&
      typeof s.at === 'string' &&
      typeof s.from === 'string' &&
      Array.isArray(s.strokes) &&
      s.strokes.length > 0 &&
      s.strokes.length <= 40 &&
      s.strokes.every(isStroke),
  );
  return addLetters(emptyHandwriting(), sound);
}

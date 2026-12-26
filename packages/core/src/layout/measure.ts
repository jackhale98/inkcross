import type { Puzzle } from '../model';
import { plainText } from '../text/clueText';
import type { FontStyle } from './drawList';

/** Width in pixels of one line of text. Supplied by whoever will draw it. */
export type MeasureText = (text: string, size: number, style?: FontStyle) => number;

export type FaceName = 'regular' | 'bold' | 'italic' | 'boldItalic';
export const FACES: FaceName[] = ['regular', 'bold', 'italic', 'boldItalic'];

/** Widths of single characters at a size of 1 pixel. */
export type WidthTable = Record<FaceName, Record<string, number>>;

export const faceName = (s: FontStyle = {}): FaceName => (s.bold ? (s.italic ? 'boldItalic' : 'bold') : s.italic ? 'italic' : 'regular');

/**
 * Text is drawn without kerning or ligatures, so a line is exactly as wide as its characters. That
 * lets the tablet measure each character once and lay out the page without asking again.
 */
export function tableMeasurer(table: WidthTable, fallback = 0.8): MeasureText {
  return (text, size, style) => {
    const widths = table[faceName(style)];
    let sum = 0;
    for (const ch of text) sum += widths[ch] ?? fallback;
    return sum * size;
  };
}

/** Every character that a layout of this puzzle can print. */
export function charactersOf(puzzle: Puzzle): string[] {
  const all = new Set<string>('ACROSSDOWNNOTEBybyCrossword0123456789 .,-–—©…()\'"');
  const add = (s: string) => {
    for (const ch of s) if (ch !== '\n') all.add(ch);
  };
  add(puzzle.title);
  add(puzzle.author);
  add(puzzle.copyright);
  add(puzzle.notes);
  for (const c of puzzle.clues) add(plainText(c.text));
  return [...all].sort();
}

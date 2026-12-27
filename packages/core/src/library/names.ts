/** Names for files and folders that every file system accepts. */

/** Control characters and odd spaces, most punctuation beyond ASCII, symbols, and half characters. */
const UNFIT: readonly [from: number, to: number][] = [[0x00, 0x1f], [0x7f, 0xa0], [0x2000, 0x2018], [0x201a, 0x2bff], [0xfe00, 0xffff]];

/** Letters of any alphabet stay. Signs that mean something in a path go, and so do emoji. */
function unfit(ch: string): boolean {
  const code = ch.codePointAt(0)!;
  return code > 0xffff || '\\/:*?"<>|[]{}#%$^~`=;@'.includes(ch) || UNFIT.some(([from, to]) => code >= from && code <= to);
}

export function cleanName(text: string, longest: number): string {
  return [...text.normalize('NFC')]
    .map(ch => (unfit(ch) ? ' ' : ch))
    .slice(0, longest)
    .join('')
    .replace(/\s+/g, ' ')
    .replace(/^[ .]+|[ .]+$/g, '');
}

/** Control characters, and invisible ones that turn or split text. */
const HIDDEN: readonly [from: number, to: number][] = [[0x00, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x2028, 0x202e], [0x2066, 0x2069]];

export const isHidden = (ch: string): boolean => HIDDEN.some(([from, to]) => ch.codePointAt(0)! >= from && ch.codePointAt(0)! <= to);

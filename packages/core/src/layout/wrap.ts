import { textRuns } from '../text/clueText';
import type { MeasureText } from './measure';

export interface Piece {
  text: string;
  /** From the left edge of the text column. */
  x: number;
  width: number;
  italic: boolean;
}
export type Line = Piece[];

interface Word {
  text: string;
  italic: boolean;
  /** Was there a space before it? */
  gap: boolean;
}

function words(clue: string): Word[] {
  const out: Word[] = [];
  let gap = false;
  for (const run of textRuns(clue)) {
    for (const part of run.text.split(/( +|\n)/)) {
      if (part === '') continue;
      if (part[0] === ' ' || part === '\n') gap = true;
      else {
        out.push({ text: part, italic: run.italic, gap });
        gap = false;
      }
    }
  }
  return out;
}

/** Breaks a cleaned clue into lines no wider than `width`. A word that is too long is cut. */
export function wrap(clue: string, width: number, size: number, measure: MeasureText): Line[] {
  const lines: Line[] = [];
  let line: Line = [];
  let x = 0;
  const end = () => {
    if (line.length) lines.push(line);
    line = [];
    x = 0;
  };
  const put = (text: string, italic: boolean, space: number, w: number) => {
    const last = line[line.length - 1];
    if (last && last.italic === italic) {
      last.text += (space ? ' ' : '') + text;
      last.width = x + space + w - last.x;
    } else {
      line.push({ text, x: x + space, width: w, italic });
    }
    x += space + w;
  };
  for (const word of words(clue)) {
    const style = { italic: word.italic };
    const space = word.gap && line.length ? measure(' ', size, style) : 0;
    const w = measure(word.text, size, style);
    if (x + space + w <= width) {
      put(word.text, word.italic, space, w);
      continue;
    }
    if (line.length && w <= width) {
      end();
      put(word.text, word.italic, 0, w);
      continue;
    }
    // Wider than a whole line: cut it wherever the line fills up.
    let rest = [...word.text];
    let lead = space;
    while (rest.length) {
      let take = 0;
      let used = 0;
      while (take < rest.length) {
        const step = measure(rest[take]!, size, style);
        if (x + lead + used + step > width && (take > 0 || line.length > 0)) break;
        used += step;
        take++;
      }
      if (take > 0) put(rest.slice(0, take).join(''), word.italic, lead, used);
      rest = rest.slice(take);
      lead = 0;
      if (rest.length) end();
    }
  }
  end();
  return lines.length ? lines : [[]];
}

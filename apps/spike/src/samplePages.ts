import {base64Decode, charactersOf, FACES, layoutPuzzle, parsePuzzle, tableMeasurer, type PageDrawing, type WidthTable} from '@inkcross/core';

import {nativeModule, type FontPaths} from './native';
import {SAMPLE_PUZ} from './samplePuzzle';

/** Characters are measured once at this size, and scaled. */
const MEASURED_AT = 200;

/**
 * Pages 2 and on: a real 15×15 crossword, read and laid out on the tablet by the same code the app will
 * use. The facts say how long each part took and whether text is as wide as its letters add up to.
 */
export async function samplePages(width: number, height: number, fonts: FontPaths): Promise<{pages: PageDrawing[]; facts: unknown}> {
  const native = nativeModule();
  const fontsJson = JSON.stringify(fonts);
  const start = Date.now();
  const {puzzle, warnings} = parsePuzzle(base64Decode(SAMPLE_PUZ), {sourceId: 'sample'});
  const read = Date.now();

  const characters = charactersOf(puzzle);
  const table = {} as WidthTable;
  for (const face of FACES) {
    const widths = await native.measureText(characters, MEASURED_AT, face.startsWith('bold'), /italic/i.test(face), fontsJson);
    table[face] = Object.fromEntries(characters.map((c, i) => [c, widths[i]! / MEASURED_AT]));
  }
  const measure = tableMeasurer(table);
  const line = puzzle.clues.map(c => c.text).find(t => t.length > 40 && !t.includes('<')) ?? puzzle.title;
  const [whole] = await native.measureText([line], 30, false, false, fontsJson);
  const measured = Date.now();

  const layout = layoutPuzzle(puzzle, {width, height, measure});
  return {
    pages: layout.pages,
    facts: {
      pages: layout.pages.length,
      style: layout.style,
      cell: layout.grid.cell,
      squareMm: layout.squareMm,
      clueSize: layout.clueSize,
      warnings: [...warnings, ...layout.warnings],
      lineWidth: {whole, added: measure(line, 30)},
      ms: {read: read - start, measure: measured - read, layout: Date.now() - measured},
    },
  };
}

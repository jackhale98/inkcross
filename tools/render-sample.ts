// Draws the sample puzzles as the Nomad would print them, into docs/sample. Run it as `npm run sample`.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { layoutPuzzle, parsePuzzle, type LayoutStyle } from '../packages/core/src';
import { measureText, renderPng } from './lib/render';

const root = resolve(__dirname, '..');
const out = join(root, 'docs/sample');
mkdirSync(out, { recursive: true });

const samples: [file: string, name: string, style?: LayoutStyle][] = [
  ['fifteen.puz', '15x15'],
  ['fifteen.puz', '15x15-large-squares', 'large-grid'],
  ['nine.puz', '9x9'],
];
for (const [file, name, style] of samples) {
  const { puzzle } = parsePuzzle(new Uint8Array(readFileSync(join(root, 'packages/core/test/fixtures', file))), { sourceId: 'sample' });
  const layout = layoutPuzzle(puzzle, { width: 1404, height: 1872, measure: measureText, ...(style ? { style } : {}) });
  layout.pages.forEach((page, i) => writeFileSync(join(out, `${name}-page-${i + 1}.png`), renderPng(page)));
  console.log(`${name}: ${layout.pages.length} page(s), squares ${layout.squareMm.toFixed(1)} mm, clues ${layout.clueSize} px`);
}

// `npm run build:try-out`: puts the page, with core and the sample puzzles, in apps/try-out/build.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = join(here, 'build');
const esbuild = createRequire(join(root, 'tools/package.json'))('esbuild');

mkdirSync(out, { recursive: true });
for (const f of ['index.html', 'app.js', 'letters.js']) copyFileSync(join(here, f), join(out, f));

esbuild.buildSync({
  entryPoints: [join(root, 'packages/core/src/index.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'InkCross',
  target: 'es2020',
  charset: 'utf8',
  outfile: join(out, 'core.js'),
  banner: { js: '// Built from packages/core of the InkCross repository. Change it there, not here. MIT licence.' },
});

const puzzles = [
  ['five', 'Tiny One, 5 × 5', 'five.puz'],
  ['nine', 'Lunch Break, 9 × 9', 'nine.puz'],
  ['fifteen', 'First Page, 15 × 15', 'fifteen.puz'],
  ['sunday', 'Size test, 21 × 21', 'twenty-one.puz'],
].map(([key, name, file]) => ({ key, name, file: readFileSync(join(root, 'packages/core/test/fixtures', file)).toString('base64') }));
writeFileSync(
  join(out, 'puzzles.js'),
  `// Original InkCross puzzles, as .puz files in base64. Written by build.mjs.\nconst PUZZLES = ${JSON.stringify(puzzles, null, 1)};\n`,
);
console.log(`Open ${join(out, 'index.html')}`);

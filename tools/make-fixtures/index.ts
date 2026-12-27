// Writes every test puzzle into packages/core/test/fixtures. With --check it only compares.
// Run it as `npm run fixtures`. Nothing here is a published puzzle.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildFromRows } from '../../packages/core/test/grids';
import { five, fifteen, nine, synthetic } from './puzzles';
import { writeIpuz, writePuz } from './write-puz';

const folder = resolve(__dirname, '../../packages/core/test/fixtures');
const files = new Map<string, Buffer>();
const json = (value: unknown) => Buffer.from(`${JSON.stringify(value, null, 1)}\n`, 'utf8');
const words = (list: Record<string, string>) => (_n: number, _d: string, word: string) => {
  const clue = list[word];
  if (clue === undefined) throw new Error(`no clue for ${word}`);
  return clue;
};

// Ordinary puzzles.
files.set('five.puz', writePuz(five));
files.set('nine.puz', writePuz(nine));
files.set('fifteen.puz', writePuz(fifteen, { version: '2.0' }));
files.set('fifteen.ipuz', json(writeIpuz(fifteen, { date: '10/09/2026', publisher: 'InkCross' })));

const sunday = synthetic(
  [
    '......#...#......#...',
    '......#...#......#...',
    '......#...#......#...',
    '........#......#.....',
    '........#...#........',
    '.......#.....#....###',
    '......#...##....#....',
    '....##....#.....#....',
    '........##....##.....',
    '####....##...#.......',
    '.......#.....#.......',
    '.......#...##....####',
    '.....##....##........',
    '....#.....#....##....',
    '....#....##...#......',
    '###....#.....#.......',
    '........#...#........',
    '.....#......#........',
    '...#......#...#......',
    '...#......#...#......',
    '...#......#...#......',
  ],
  21,
);
files.set('twenty-one.puz', writePuz(sunday, { version: '2.0' }));

// Rebus, circles and shading. The middle square of the first puzzle holds HEART.
const hearts = buildFromRows(
  ['SWE@T', '#EAR#', 'BE@TS'].map(r => r.replace(/@/g, '*')),
  () => 'One square here holds a whole word',
  { title: 'All Heart', author: 'InkCross', copyright: '© 2026 InkCross', notes: 'One word is written\nin a single square.' },
);
for (const cell of hearts.cells) if (cell.solution === '*') cell.solution = 'HEART';
hearts.cells[6]!.circled = true;
hearts.cells[8]!.circled = true;
files.set('rebus.puz', writePuz(hearts));
hearts.cells[7]!.shaded = true;
files.set('rebus.ipuz', json(writeIpuz(hearts)));

// Locked with 2718. The test unlocks it with the key, and only with the key.
files.set('locked.puz', writePuz(nine, { key: '2718' }));
files.set('no-answers.puz', writePuz(five, { placeholder: 'X' }));

// Text beyond plain English.
const cafe = buildFromRows(
  ['CAFÉ', 'A##T', 'NOTÉ'],
  words({ CAFÉ: 'Où l’on boit un express', NOTÉ: 'Écrit dans la marge', CAN: 'Lata, en inglés: ¿qué es?', ÉTÉ: 'Årets varmeste tid, på fransk' }),
  { title: 'Café Ñandú', author: 'InkCross', copyright: '© 2026 InkCross' },
);
files.set('accents.puz', writePuz(cafe));
const kot = buildFromRows(['КОТ', 'И#О', 'ТОК'], words({ КОТ: 'Мурлычет дома', ТОК: 'Течёт по проводам', КИТ: 'Самое большое животное (鯨, φάλαινα)' }), { title: 'Кошки и киты', author: 'InkCross' });
files.set('cyrillic.ipuz', json(writeIpuz(kot)));
const mixed = buildFromRows(['CAT', 'O#O', 'WAR'], words({ CAT: '猫 or γάτα', WAR: 'Война', COW: 'गाय', TOR: 'تل صخري' }), { title: '猫と牛 😀', author: 'InkCross' });
files.set('scripts.puz', writePuz(mixed, { version: '2.0' }));

// Odd shapes.
files.set('one-row.puz', writePuz(buildFromRows(['CROSS#PEN'], words({ CROSS: 'Not happy', PEN: 'Mightier than the sword' }), { title: 'One Row' })));
files.set('stray-bytes.puz', writePuz(five, { lead: Buffer.from('\r\n\r\nstray', 'latin1') }));

// Clues with HTML in them, some of it hostile.
const marked = buildFromRows(['CAT', 'O#O', 'WAR'], undefined, { title: 'Marked <i>Up</i>', author: 'InkCross' });
// Set afterwards, because buildFromRows cleans what it is given.
[
  '<b>Pet</b> in <i>Alice&#39;s Adventures</i> &amp; elsewhere',
  '<script>alert("no")</script><em>Peace</em>&rsquo;s opposite<br>for Tolstoy',
  'Is 1 < 2 > 0? <img src=x onerror=alert(1)>Moo',
  '<I>Rocky <I>hill</I>',
].forEach((text, i) => (marked.clues[i]!.text = text));
files.set('html-clues.puz', writePuz(marked));
files.set('wrapped.ipuz', Buffer.concat([Buffer.from('ipuz('), json(writeIpuz(five)), Buffer.from(')')]));

// Broken on purpose, or not crosswords at all.
const good = writePuz(five);
files.set('broken-cut-grid.puz', good.subarray(0, 0x34 + 30));
files.set('broken-cut-clue.puz', good.subarray(0, good.length - 60));
files.set('broken-no-size.puz', Buffer.concat([good.subarray(0, 0x2c), Buffer.from([0, 0]), good.subarray(0x2e)]));
files.set('broken-huge-grid.puz', Buffer.concat([good.subarray(0, 0x2c), Buffer.from([255, 255]), good.subarray(0x2e)]));
files.set('broken-checksum.puz', Buffer.concat([Buffer.from([1, 2]), good.subarray(2)]));
files.set('broken-empty.puz', Buffer.alloc(0));
files.set('broken-cut.ipuz', json(writeIpuz(five)).subarray(0, 700));
files.set('broken-huge-grid.ipuz', json(writeIpuz(five, { dimensions: { width: 5000, height: 5000 } })));
files.set('broken-short-row.ipuz', json(writeIpuz(five, { puzzle: [[1, 2, 3]] })));
files.set('other-sudoku.ipuz', json({ version: 'http://ipuz.org/v2', kind: ['http://ipuz.org/sudoku#1'], dimensions: { width: 9, height: 9 }, puzzle: [] }));
files.set('other-barred.ipuz', json(writeIpuz(five, { puzzle: [[{ cell: 1, style: { barred: 'R' } }, 2, 3, 4, '#'], ...(writeIpuz(five).puzzle as unknown[]).slice(1)] })));
files.set('other-web-page.puz', Buffer.from('<!DOCTYPE html>\n<html><head><title>Not found</title></head><body>No puzzle today.</body></html>\n'));
files.set('other-jpz.jpz', Buffer.from('<?xml version="1.0"?>\n<crossword-compiler xmlns="http://crossword.info/xml/crossword-compiler"></crossword-compiler>\n'));

// Both plugins carry puzzles inside them, and read them with the real reader.
const base64 = (name: string, indent: string) =>
  files
    .get(name)!
    .toString('base64')
    .match(/.{1,100}/g)!
    .map(line => `${indent}'${line}'`)
    .join(' +\n');
const bundled: [path: string, text: string][] = [
  [
    'apps/spike/src/samplePuzzle.ts',
    `// Written by tools/make-fixtures. The original puzzle "${fifteen.title}", as a .puz file in base64.\nexport const SAMPLE_PUZ =\n${base64('fifteen.puz', '  ')};\n`,
  ],
  [
    'apps/supernote/src/library/samples.ts',
    `// Written by tools/make-fixtures. Original InkCross puzzles, as .puz files in base64.\nexport const SAMPLES = [\n${['five.puz', 'nine.puz', 'fifteen.puz']
      .map(name => `${base64(name, '  ').replace(/\n {2}/g, '\n    ')},`)
      .join('\n')}\n];\n`,
  ],
];
const root = resolve(__dirname, '../..');

const check = process.argv.includes('--check');
if (check) {
  const bad = [...files].filter(([name, data]) => !existsSync(join(folder, name)) || !readFileSync(join(folder, name)).equals(data)).map(([name]) => name);
  const extra = existsSync(folder) ? readdirSync(folder).filter(name => !files.has(name)) : [];
  for (const [path, text] of bundled) if (!existsSync(join(root, path)) || readFileSync(join(root, path), 'utf8') !== text) bad.push(path);
  if (bad.length + extra.length) {
    console.error(`Out of date: ${[...bad, ...extra].join(', ')}. Run "npm run fixtures".`);
    process.exit(1);
  }
  console.log(`${files.size} fixtures are up to date`);
} else {
  mkdirSync(folder, { recursive: true });
  for (const name of readdirSync(folder)) if (!files.has(name)) rmSync(join(folder, name));
  for (const [name, data] of files) writeFileSync(join(folder, name), data);
  for (const [path, text] of bundled) writeFileSync(join(root, path), text);
  console.log(`wrote ${files.size} fixtures to ${folder}`);
}

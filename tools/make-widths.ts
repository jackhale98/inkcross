// Writes the character widths of Liberation Sans that the core tests lay pages out with.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FACES, type WidthTable } from '../packages/core/src';
import { measureText } from './lib/render';

const chars: string[] = [];
for (let c = 0x20; c < 0x7f; c++) chars.push(String.fromCharCode(c));
for (let c = 0xa1; c < 0x180; c++) chars.push(String.fromCharCode(c));
chars.push(...'–—‘’“”…•€™‹');

const table = {} as WidthTable;
for (const face of FACES) {
  const style = { bold: face.startsWith('bold'), italic: /italic/i.test(face) };
  table[face] = Object.fromEntries(chars.map((c) => [c, Math.round(measureText(c, 1000, style)) / 1000]));
}
const file = join(__dirname, '..', 'packages', 'core', 'test', 'liberation-sans.json');
writeFileSync(file, `${JSON.stringify(table)}\n`);
console.log(`${chars.length} characters in ${FACES.length} faces`);

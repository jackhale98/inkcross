// Writes `.puz` files for the tests, from the format description in PLAN.md section 6.
import type { Puzzle } from '../../packages/core/src';

export interface PuzOptions {
  /** "1.3" writes Latin-1 text. "2.0" writes UTF-8. */
  version?: '1.3' | '2.0';
  /** Four digits from 1 to 9. Locks the solution. */
  key?: string;
  /** Bytes in front of the header, as a few real files have. */
  lead?: Buffer;
  /** Written instead of the real solution, to stand for a puzzle published without answers. */
  placeholder?: string;
}

function checksum(bytes: Uint8Array, start = 0): number {
  let sum = start;
  for (const b of bytes) {
    sum = sum % 2 ? (sum - 1) / 2 + 0x8000 : sum / 2;
    sum = (sum + b) % 0x10000;
  }
  return sum;
}

/** For each key digit: shift the letters by the key, cut the deck at the digit, riffle the halves. */
function scramble(letters: string, key: string): string {
  let deck = letters;
  for (const digit of key) {
    const shifted = [...deck].map((ch, i) => String.fromCharCode(65 + ((ch.charCodeAt(0) - 65 + Number(key[i % 4])) % 26))).join('');
    const cut = shifted.slice(Number(digit)) + shifted.slice(0, Number(digit));
    const half = Math.floor(cut.length / 2);
    deck = '';
    for (let i = 0; i < half; i++) deck += cut[half + i]! + cut[i]!;
    if (cut.length % 2) deck += cut[cut.length - 1];
  }
  return deck;
}

export function writePuz(p: Puzzle, options: PuzOptions = {}): Buffer {
  const version = options.version ?? '1.3';
  const encode = (s: string): Buffer => {
    if (version === '2.0') return Buffer.from(s, 'utf8');
    // Latin-1 has no curly quotes or dashes. Real 1.3 files use plain ones, or Windows-1252.
    const plain = s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-');
    if (/[^\u0000-\u00ff]/.test(plain)) throw new Error(`not Latin-1: ${plain}`);
    return Buffer.from(plain, 'latin1');
  };
  const zero = Buffer.from([0]);
  const solution = p.cells.map(c => (c.block ? '.' : options.placeholder ?? c.solution![0]!));
  let scrambledSum = 0;
  if (options.key) {
    const order: number[] = [];
    for (let col = 0; col < p.width; col++) for (let row = 0; row < p.height; row++) if (!p.cells[row * p.width + col]!.block) order.push(row * p.width + col);
    const open = order.map(i => solution[i]).join('');
    scrambledSum = checksum(Buffer.from(open, 'latin1'));
    [...scramble(open, options.key)].forEach((ch, k) => (solution[order[k]!] = ch));
  }
  const letters = Buffer.from(solution.join(''), 'latin1');
  const state = Buffer.from(p.cells.map(c => (c.block ? '.' : '-')).join(''), 'latin1');
  const clues = [...p.clues].sort((a, b) => a.number - b.number || (a.dir === 'across' ? -1 : 1)).map(c => encode(c.text));
  const heads = [p.title, p.author, p.copyright].map(encode);
  const notes = encode(p.notes);

  const header = Buffer.alloc(0x34);
  header.write('ACROSS&DOWN\0', 2, 'latin1');
  header.write(`${version}\0`, 0x18, 'latin1');
  header.writeUInt16LE(scrambledSum, 0x1e);
  header[0x2c] = p.width;
  header[0x2d] = p.height;
  header.writeUInt16LE(clues.length, 0x2e);
  header.writeUInt16LE(1, 0x30);
  header.writeUInt16LE(options.key ? 4 : 0, 0x32);

  const cib = checksum(header.subarray(0x2c));
  const withEnd = (b: Buffer, sum: number) => (b.length ? checksum(Buffer.concat([b, zero]), sum) : sum);
  const text = (from: number) => withEnd(notes, clues.reduce((sum, c) => checksum(c, sum), heads.reduce((sum, h) => withEnd(h, sum), from)));
  header.writeUInt16LE(cib, 0x0e);
  header.writeUInt16LE(text(checksum(state, checksum(letters, cib))), 0);
  [cib, checksum(letters), checksum(state), text(0)].forEach((sum, i) => {
    header[0x10 + i] = 'ICHE'.charCodeAt(i) ^ (sum & 0xff);
    header[0x14 + i] = 'ATED'.charCodeAt(i) ^ (sum >> 8);
  });

  const sections: Buffer[] = [];
  const section = (name: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.write(name, 0, 'latin1');
    head.writeUInt16LE(data.length, 4);
    head.writeUInt16LE(checksum(data), 6);
    sections.push(head, data, zero);
  };
  const words = [...new Set(p.cells.flatMap(c => (c.solution && c.solution.length > 1 ? [c.solution] : [])))];
  if (words.length) {
    section('GRBS', Buffer.from(p.cells.map(c => (c.solution && c.solution.length > 1 ? words.indexOf(c.solution) + 2 : 0))));
    section('RTBL', Buffer.from(words.map((w, i) => `${String(i + 1).padStart(2)}:${w};`).join(''), 'latin1'));
  }
  if (p.cells.some(c => c.circled)) section('GEXT', Buffer.from(p.cells.map(c => (c.circled ? 0x80 : 0))));

  return Buffer.concat([options.lead ?? Buffer.alloc(0), header, letters, state, ...[...heads, ...clues, notes].flatMap(b => [b, zero]), ...sections]);
}

export function writeIpuz(p: Puzzle, more: Record<string, unknown> = {}): Record<string, unknown> {
  const lines = <T>(f: (c: Puzzle['cells'][number]) => T): T[][] =>
    Array.from({ length: p.height }, (_, r) => p.cells.slice(r * p.width, (r + 1) * p.width).map(f));
  return {
    version: 'http://ipuz.org/v2',
    kind: ['http://ipuz.org/crossword#1'],
    title: p.title,
    author: p.author,
    copyright: p.copyright,
    ...(p.notes ? { notes: p.notes } : {}),
    dimensions: { width: p.width, height: p.height },
    puzzle: lines(c => {
      const cell = c.block ? '#' : c.number ?? 0;
      const style = { ...(c.circled ? { shapebg: 'circle' } : {}), ...(c.shaded ? { color: 'dcdcdc' } : {}) };
      return Object.keys(style).length ? { cell, style } : cell;
    }),
    solution: lines(c => (c.block ? '#' : c.solution ?? null)),
    clues: {
      Across: p.clues.filter(c => c.dir === 'across').map(c => [c.number, c.text]),
      Down: p.clues.filter(c => c.dir === 'down').map(c => [c.number, c.text]),
    },
    ...more,
  };
}

/**
 * Just enough of .zip (APPNOTE 6.3) and DEFLATE (RFC 1951) to take one small file out of an archive.
 * Archives come from strangers, so every read is checked and the output has a limit.
 */

const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTANCE_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DISTANCE_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const MAX_BITS = 15;

/** How many codes there are of each length, and the symbols in code order. */
interface Huffman {
  count: Uint16Array;
  symbol: Uint16Array;
}

function huffman(lengths: number[]): Huffman {
  const count = new Uint16Array(MAX_BITS + 1);
  lengths.forEach(n => count[n]!++);
  count[0] = 0;
  const start = new Uint16Array(MAX_BITS + 2);
  let left = 1;
  for (let n = 1; n <= MAX_BITS; n++) {
    left = left * 2 - count[n]!;
    if (left < 0) throw new Error('The archive is damaged.');
    start[n + 1] = start[n]! + count[n]!;
  }
  const symbol = new Uint16Array(lengths.length);
  lengths.forEach((n, s) => {
    if (n) symbol[start[n]!++] = s;
  });
  return { count, symbol };
}

const FIXED_LENGTHS = huffman(Array.from({ length: 288 }, (_, s) => (s < 144 ? 8 : s < 256 ? 9 : s < 280 ? 7 : 8)));
const FIXED_DISTANCES = huffman(Array.from({ length: 30 }, () => 5));

export function inflate(input: Uint8Array, maxBytes: number): Uint8Array {
  let out = new Uint8Array(Math.min(maxBytes, Math.max(1024, input.length * 4)));
  let size = 0;
  let at = 0;
  let held = 0;
  let bits = 0;
  const damaged = () => new Error('The archive is damaged.');
  const take = (n: number): number => {
    while (bits < n) {
      if (at >= input.length) throw damaged();
      held |= input[at++]! << bits;
      bits += 8;
    }
    const v = held & ((1 << n) - 1);
    held >>>= n;
    bits -= n;
    return v;
  };
  const symbol = ({ count, symbol: symbols }: Huffman): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let n = 1; n <= MAX_BITS; n++) {
      code |= take(1);
      const c = count[n]!;
      if (code - first < c) return symbols[index + code - first]!;
      index += c;
      first = (first + c) << 1;
      code <<= 1;
    }
    throw damaged();
  };
  const room = (n: number) => {
    if (size + n > maxBytes) throw new Error('The file in this archive is too large.');
    if (size + n <= out.length) return;
    const larger = new Uint8Array(Math.min(maxBytes, Math.max(size + n, out.length * 2)));
    larger.set(out.subarray(0, size));
    out = larger;
  };
  let last = 0;
  while (!last) {
    last = take(1);
    const kind = take(2);
    if (kind === 0) {
      held = 0;
      bits = 0;
      const n = (input[at] ?? 0) | ((input[at + 1] ?? 0) << 8);
      const check = (input[at + 2] ?? 0) | ((input[at + 3] ?? 0) << 8);
      at += 4;
      if (n !== (~check & 0xffff) || at + n > input.length) throw damaged();
      room(n);
      out.set(input.subarray(at, at + n), size);
      size += n;
      at += n;
      continue;
    }
    if (kind === 3) throw damaged();
    let lengths = FIXED_LENGTHS;
    let distances = FIXED_DISTANCES;
    if (kind === 2) {
      const literals = take(5) + 257;
      const total = literals + take(5) + 1;
      const codes = take(4) + 4;
      const small = new Array<number>(19).fill(0);
      for (let i = 0; i < codes; i++) small[CODE_ORDER[i]!] = take(3);
      const table = huffman(small);
      const all: number[] = [];
      while (all.length < total) {
        const s = symbol(table);
        if (s < 16) {
          all.push(s);
          continue;
        }
        const again = s === 16 ? 3 + take(2) : s === 17 ? 3 + take(3) : 11 + take(7);
        const what = s === 16 ? all[all.length - 1] : 0;
        if (what === undefined || all.length + again > total) throw damaged();
        for (let i = 0; i < again; i++) all.push(what);
      }
      lengths = huffman(all.slice(0, literals));
      distances = huffman(all.slice(literals));
    }
    for (let s = symbol(lengths); s !== 256; s = symbol(lengths)) {
      if (s < 256) {
        room(1);
        out[size++] = s;
        continue;
      }
      const base = LENGTH_BASE[s - 257];
      if (base === undefined) throw damaged();
      const n = base + take(LENGTH_EXTRA[s - 257]!);
      const d = symbol(distances);
      const far = DISTANCE_BASE[d];
      if (far === undefined) throw damaged();
      const back = far + take(DISTANCE_EXTRA[d]!);
      if (back > size) throw damaged();
      room(n);
      for (let i = 0; i < n; i++, size++) out[size] = out[size - back]!;
    }
  }
  return out.slice(0, size);
}

const u16 = (b: Uint8Array, at: number) => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
const u32 = (b: Uint8Array, at: number) => (u16(b, at) | (u16(b, at + 2) << 16)) >>> 0;

/** The first file in the archive whose name fits, or null. Throws if the archive is damaged. */
export function fileInZip(zip: Uint8Array, wanted: (name: string) => boolean, maxBytes: number): Uint8Array | null {
  // The list of files is at the end, before a comment of at most 65,535 bytes.
  let end = zip.length - 22;
  const stop = Math.max(0, end - 0xffff);
  while (end >= stop && u32(zip, end) !== 0x06054b50) end--;
  if (end < stop) throw new Error('The archive is damaged.');
  const files = Math.min(u16(zip, end + 10), 1000);
  let at = u32(zip, end + 16);
  for (let i = 0; i < files; i++) {
    if (u32(zip, at) !== 0x02014b50) throw new Error('The archive is damaged.');
    const nameLength = u16(zip, at + 28);
    const name = String.fromCharCode(...zip.subarray(at + 46, at + 46 + Math.min(nameLength, 1000)));
    if (wanted(name)) {
      const method = u16(zip, at + 10);
      const packed = u32(zip, at + 20);
      const local = u32(zip, at + 42);
      if (u16(zip, at + 8) & 1) throw new Error('The archive has a password.');
      if (u32(zip, local) !== 0x04034b50) throw new Error('The archive is damaged.');
      const from = local + 30 + u16(zip, local + 26) + u16(zip, local + 28);
      if (from + packed > zip.length) throw new Error('The archive is damaged.');
      const body = zip.subarray(from, from + packed);
      if (method === 8) return inflate(body, maxBytes);
      if (method === 0 && packed <= maxBytes) return body.slice();
      throw new Error('The archive cannot be opened.');
    }
    at += 46 + nameLength + u16(zip, at + 30) + u16(zip, at + 32);
  }
  return null;
}

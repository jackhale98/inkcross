import { createHash } from 'crypto';
import { base64Decode, latin1Decode, utf8Decode, utf8Encode } from '../src/util/bytes';
import { sha256Hex } from '../src/util/sha256';

test('sha256 agrees with Node for every length around the block boundary', () => {
  for (const n of [0, 1, 3, 55, 56, 57, 63, 64, 65, 119, 120, 1000, 70001]) {
    const data = Uint8Array.from({ length: n }, (_, i) => (i * 31 + n) & 255);
    expect(sha256Hex(data)).toBe(createHash('sha256').update(data).digest('hex'));
  }
});

test('utf8 agrees with Node, including astral characters and lone surrogates', () => {
  for (const s of ['', 'plain', 'naïve “quotes” – Ωμέγα Привет 漢字', '🖋️ end', 'lone \ud800 half', 'x'.repeat(9000) + 'é']) {
    expect(Buffer.from(utf8Encode(s))).toEqual(Buffer.from(s, 'utf8'));
    expect(utf8Decode(Buffer.from(s, 'utf8'))).toBe(Buffer.from(s, 'utf8').toString('utf8'));
  }
});

test('malformed utf8 is reported rather than patched up', () => {
  const bad = [[0x80], [0xc3], [0xc0, 0x80], [0xe2, 0x82], [0xed, 0xa0, 0x80], [0xf5, 0x80, 0x80, 0x80], [0x41, 0xe9, 0x42]];
  for (const b of bad) expect(utf8Decode(Uint8Array.from(b))).toBeNull();
});

test('latin1 reads Windows-1252 punctuation', () => {
  expect(latin1Decode(Uint8Array.from([0x93, 0x48, 0x69, 0x94, 0x20, 0x96, 0x20, 0xe9]))).toBe('“Hi” – é');
});

test('base64 is decoded, with or without line breaks and padding', () => {
  const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (const length of [0, 1, 2, 3, 100, 256]) {
    const part = bytes.subarray(0, length);
    const text = Buffer.from(part).toString('base64');
    expect(base64Decode(text)).toEqual(Uint8Array.from(part));
    expect(base64Decode(text.replace(/(.{20})/g, '$1\n').replace(/=/g, ''))).toEqual(Uint8Array.from(part));
  }
  expect(() => base64Decode('not base64!')).toThrow('not base64');
});

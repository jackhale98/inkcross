/** Byte and text helpers. Hermes has no TextDecoder, so core carries its own. */

export function utf8Encode(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let c = text.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (next - 0xdc00);
        i++;
      } else {
        c = 0xfffd;
      }
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      c = 0xfffd;
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

/** Strict: returns null for any malformed sequence, so callers can fall back to Latin-1. */
export function utf8Decode(bytes: Uint8Array): string | null {
  const parts: string[] = [];
  let run: number[] = [];
  const flush = () => {
    parts.push(String.fromCharCode(...run));
    run = [];
  };
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i]!;
    let need: number;
    let min: number;
    let cp: number;
    if (b < 0x80) {
      need = 0;
      min = 0;
      cp = b;
    } else if (b >= 0xc2 && b <= 0xdf) {
      need = 1;
      min = 0x80;
      cp = b & 0x1f;
    } else if (b >= 0xe0 && b <= 0xef) {
      need = 2;
      min = 0x800;
      cp = b & 0x0f;
    } else if (b >= 0xf0 && b <= 0xf4) {
      need = 3;
      min = 0x10000;
      cp = b & 0x07;
    } else {
      return null;
    }
    if (i + need >= bytes.length + (need === 0 ? 1 : 0)) return null;
    for (let k = 1; k <= need; k++) {
      const c = bytes[i + k]!;
      if ((c & 0xc0) !== 0x80) return null;
      cp = (cp << 6) | (c & 0x3f);
    }
    if (cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return null;
    if (cp >= 0x10000) {
      cp -= 0x10000;
      run.push(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      run.push(cp);
    }
    if (run.length > 4096) flush();
    i += need + 1;
  }
  flush();
  return parts.join('');
}

/** What Windows software writes in 0x80–0x9F when it claims ISO-8859-1. 0 = undefined there. */
const CP1252 = [
  0x20ac, 0, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0, 0x017d, 0,
  0, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0, 0x017e, 0x0178,
];

/** ISO-8859-1, reading 0x80–0x9F as Windows-1252 because real files put curly quotes there. */
export function latin1Decode(bytes: Uint8Array): string {
  const parts: string[] = [];
  let run: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    run.push(b >= 0x80 && b < 0xa0 ? CP1252[b - 0x80] || b : b);
    if (run.length > 4096) {
      parts.push(String.fromCharCode(...run));
      run = [];
    }
  }
  parts.push(String.fromCharCode(...run));
  return parts.join('');
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** File bytes cross from Kotlin as base64. Line breaks and padding are skipped; anything else is an error. */
export function base64Decode(text: string): Uint8Array {
  const clean = text.replace(/[\r\n=]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let held = 0;
  let at = 0;
  for (let i = 0; i < clean.length; i++) {
    const value = BASE64.indexOf(clean[i]!);
    if (value < 0) throw new Error('This is not base64 text.');
    held = ((held << 6) | value) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[at++] = (held >> bits) & 0xff;
    }
  }
  return out;
}

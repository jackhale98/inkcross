import widths from './liberation-sans.json';
import { buildFromRows } from './grids';
import { tableMeasurer, type InkStroke, type WidthTable } from '../src';

export { buildFromRows };
export const measure = tableMeasurer(widths as WidthTable);

/** Repeatable randomness, so a failure can be run again. */
export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const latin1 = (s: string): Uint8Array => Uint8Array.from(s, c => c.charCodeAt(0));

/** Plain capitals as pen strokes on a 0–1 square, y downwards. Our own, drawn by hand from numbers. */
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number): [number, number][] =>
  Array.from({ length: 17 }, (_, i) => {
    const a = ((from + ((to - from) * i) / 16) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
export const LETTERS: Record<string, [number, number][][]> = {
  A: [[[0.5, 0], [0.1, 1]], [[0.5, 0], [0.9, 1]], [[0.25, 0.62], [0.75, 0.62]]],
  B: [[[0.2, 0], [0.2, 1]], [[0.2, 0], ...arc(0.45, 0.24, 0.3, 0.24, -90, 90), [0.2, 0.48]], [[0.2, 0.48], ...arc(0.48, 0.74, 0.34, 0.26, -90, 90), [0.2, 1]]],
  C: [arc(0.55, 0.5, 0.42, 0.5, -45, -315)],
  D: [[[0.2, 0], [0.2, 1]], [[0.2, 0], ...arc(0.4, 0.5, 0.45, 0.5, -90, 90), [0.2, 1]]],
  E: [[[0.8, 0], [0.2, 0], [0.2, 1], [0.8, 1]], [[0.2, 0.5], [0.7, 0.5]]],
  F: [[[0.2, 0], [0.2, 1]], [[0.2, 0], [0.8, 0]], [[0.2, 0.48], [0.65, 0.48]]],
  G: [[...arc(0.52, 0.5, 0.42, 0.5, -45, -340), [0.93, 0.58], [0.6, 0.58]]],
  H: [[[0.15, 0], [0.15, 1]], [[0.85, 0], [0.85, 1]], [[0.15, 0.5], [0.85, 0.5]]],
  I: [[[0.5, 0], [0.5, 1]]],
  J: [[[0.7, 0], [0.7, 0.75], ...arc(0.45, 0.75, 0.25, 0.25, 0, 170)]],
  K: [[[0.2, 0], [0.2, 1]], [[0.8, 0], [0.2, 0.55]], [[0.35, 0.42], [0.85, 1]]],
  L: [[[0.2, 0], [0.2, 1], [0.8, 1]]],
  M: [[[0.05, 1], [0.15, 0], [0.5, 0.7], [0.85, 0], [0.95, 1]]],
  N: [[[0.15, 1], [0.15, 0], [0.85, 1], [0.85, 0]]],
  O: [arc(0.5, 0.5, 0.42, 0.5, -90, 270)],
  P: [[[0.2, 0], [0.2, 1]], [[0.2, 0], ...arc(0.45, 0.27, 0.35, 0.27, -90, 90), [0.2, 0.54]]],
  Q: [arc(0.48, 0.48, 0.42, 0.48, -90, 270), [[0.6, 0.7], [0.95, 1.05]]],
  R: [[[0.2, 0], [0.2, 1]], [[0.2, 0], ...arc(0.45, 0.25, 0.33, 0.25, -90, 90), [0.2, 0.5]], [[0.4, 0.5], [0.85, 1]]],
  S: [[...arc(0.5, 0.25, 0.33, 0.25, -30, -270), ...arc(0.5, 0.75, 0.35, 0.25, -90, 150)]],
  T: [[[0.1, 0], [0.9, 0]], [[0.5, 0], [0.5, 1]]],
  U: [[[0.15, 0], [0.15, 0.65], ...arc(0.5, 0.65, 0.35, 0.35, 180, 0), [0.85, 0]]],
  V: [[[0.1, 0], [0.5, 1], [0.9, 0]]],
  W: [[[0, 0], [0.25, 1], [0.5, 0.35], [0.75, 1], [1, 0]]],
  X: [[[0.15, 0], [0.85, 1]], [[0.85, 0], [0.15, 1]]],
  Y: [[[0.1, 0], [0.5, 0.5]], [[0.9, 0], [0.5, 0.5], [0.5, 1]]],
  Z: [[[0.15, 0], [0.85, 0], [0.15, 1], [0.85, 1]]],
};

/** Writes a letter into a square, a little differently each time: size, place, slant, stretch and shake. */
export function scribble(letter: string, box: { left: number; top: number; right: number; bottom: number }, rnd: () => number, wild = 1): InkStroke[] {
  const jitter = (n: number) => (rnd() - 0.5) * 2 * n * wild;
  const side = box.right - box.left;
  const h = side * (0.58 + jitter(0.08));
  const w = h * (0.78 + jitter(0.1));
  const left = box.left + (side - w) / 2 + jitter(side * 0.08);
  const top = box.top + (side - h) / 2 + side * 0.05 + jitter(side * 0.06);
  const slant = jitter(0.12);
  return LETTERS[letter]!.map((line, k) => {
    const dx = jitter(0.03);
    const dy = jitter(0.03);
    const points = line.flatMap(([x, y], i) => {
      const [px, py] = line[i - 1] ?? [x, y];
      const n = i === 0 ? 1 : Math.max(1, Math.round(Math.hypot(x - px, y - py) * 14));
      return Array.from({ length: n }, (_, j) => {
        const t = i === 0 ? 1 : (j + 1) / n;
        const u = px + (x - px) * t + dx + jitter(0.012);
        const v = py + (y - py) * t + dy + jitter(0.012);
        return { x: left + (u + (0.5 - v) * slant) * w, y: top + v * h };
      });
    });
    return { id: `${letter}${k}-${Math.floor(rnd() * 1e9)}`, points: rnd() < 0.3 ? points.reverse() : points };
  });
}

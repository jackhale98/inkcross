// Starter letter shapes for the reader, drawn from numbers for this project. Nobody's handwriting is in here.
// Each letter is one or more ways of writing it; each way is a list of pen strokes on a 0-1 square, y downwards.
const arc = (cx, cy, rx, ry, from, to) =>
  Array.from({ length: 17 }, (_, i) => {
    const a = ((from + ((to - from) * i) / 16) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
const stem = [[0.2, 0], [0.2, 1]];
const LETTER_SHAPES = {
  A: [
    [[[0.5, 0], [0.1, 1]], [[0.5, 0], [0.9, 1]], [[0.25, 0.62], [0.75, 0.62]]],
    [[[0.1, 1], [0.12, 0.45], ...arc(0.5, 0.4, 0.38, 0.4, 180, 360), [0.9, 1]], [[0.12, 0.6], [0.9, 0.6]]],
  ],
  B: [[stem, [[0.2, 0], ...arc(0.45, 0.24, 0.3, 0.24, -90, 90), [0.2, 0.48]], [[0.2, 0.48], ...arc(0.48, 0.74, 0.34, 0.26, -90, 90), [0.2, 1]]]],
  C: [[arc(0.55, 0.5, 0.42, 0.5, -45, -315)], [arc(0.7, 0.5, 0.55, 0.5, -80, -280)]],
  D: [[stem, [[0.2, 0], ...arc(0.4, 0.5, 0.45, 0.5, -90, 90), [0.2, 1]]]],
  E: [
    [[[0.8, 0], [0.2, 0], [0.2, 1], [0.8, 1]], [[0.2, 0.5], [0.7, 0.5]]],
    [[...arc(0.6, 0.25, 0.38, 0.25, -50, -260), ...arc(0.6, 0.75, 0.42, 0.25, -100, -310)]],
  ],
  F: [[stem, [[0.2, 0], [0.8, 0]], [[0.2, 0.48], [0.65, 0.48]]]],
  G: [
    [[...arc(0.52, 0.5, 0.42, 0.5, -45, -340), [0.93, 0.58], [0.6, 0.58]]],
    [[...arc(0.5, 0.45, 0.4, 0.45, -45, -330), [0.86, 0.55]], [[0.55, 0.55], [0.88, 0.55], [0.88, 1.05]]],
  ],
  H: [[[[0.15, 0], [0.15, 1]], [[0.85, 0], [0.85, 1]], [[0.15, 0.5], [0.85, 0.5]]]],
  I: [[[[0.5, 0], [0.5, 1]]], [[[0.5, 0], [0.5, 1]], [[0.2, 0], [0.8, 0]], [[0.2, 1], [0.8, 1]]]],
  J: [
    [[[0.7, 0], [0.7, 0.75], ...arc(0.45, 0.75, 0.25, 0.25, 0, 170)]],
    [[[0.6, 0], [0.6, 0.75], ...arc(0.36, 0.75, 0.24, 0.25, 0, 170)], [[0.25, 0], [0.95, 0]]],
  ],
  K: [[stem, [[0.8, 0], [0.2, 0.55]], [[0.35, 0.42], [0.85, 1]]]],
  L: [[[[0.2, 0], [0.2, 1], [0.8, 1]]]],
  M: [[[[0.05, 1], [0.15, 0], [0.5, 0.7], [0.85, 0], [0.95, 1]]], [[[0.05, 1], [0.05, 0], [0.5, 0.5], [0.95, 0], [0.95, 1]]]],
  N: [[[[0.15, 1], [0.15, 0], [0.85, 1], [0.85, 0]]]],
  O: [[arc(0.5, 0.5, 0.42, 0.5, -90, 270)], [arc(0.5, 0.5, 0.5, 0.45, -90, 270)]],
  P: [[stem, [[0.2, 0], ...arc(0.45, 0.27, 0.35, 0.27, -90, 90), [0.2, 0.54]]]],
  Q: [[arc(0.48, 0.48, 0.42, 0.48, -90, 270), [[0.6, 0.7], [0.95, 1.05]]]],
  R: [[stem, [[0.2, 0], ...arc(0.45, 0.25, 0.33, 0.25, -90, 90), [0.2, 0.5]], [[0.4, 0.5], [0.85, 1]]]],
  S: [[[...arc(0.5, 0.25, 0.33, 0.25, -30, -270), ...arc(0.5, 0.75, 0.35, 0.25, -90, 150)]]],
  T: [[[[0.1, 0], [0.9, 0]], [[0.5, 0], [0.5, 1]]]],
  U: [
    [[[0.15, 0], [0.15, 0.65], ...arc(0.5, 0.65, 0.35, 0.35, 180, 0), [0.85, 0]]],
    [[[0.15, 0], [0.15, 0.6], ...arc(0.48, 0.65, 0.33, 0.35, 180, 0), [0.82, 0], [0.82, 1]]],
  ],
  V: [[[[0.1, 0], [0.5, 1], [0.9, 0]]]],
  W: [[[[0, 0], [0.25, 1], [0.5, 0.35], [0.75, 1], [1, 0]]], [[[0, 0], ...arc(0.25, 0.65, 0.23, 0.35, 180, 0), [0.5, 0.25], ...arc(0.75, 0.65, 0.23, 0.35, 180, 0), [1, 0]]]],
  X: [[[[0.15, 0], [0.85, 1]], [[0.85, 0], [0.15, 1]]]],
  Y: [
    [[[0.1, 0], [0.5, 0.5]], [[0.9, 0], [0.5, 0.5], [0.5, 1]]],
    [[[0.15, 0], [0.5, 0.52]], [[0.9, 0], [0.25, 1]]],
  ],
  Z: [
    [[[0.15, 0], [0.85, 0], [0.15, 1], [0.85, 1]]],
    [[[0.15, 0], [0.85, 0], [0.15, 1], [0.85, 1]], [[0.25, 0.5], [0.75, 0.5]]],
  ],
};

/** Repeatable randomness, so everyone starts with the same shapes. */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Writes a letter into a square, a little differently each time. */
function handwrite(letter, box, rnd, way = 0, wild = 1) {
  const shake = (n) => (rnd() - 0.5) * 2 * n * wild;
  const side = box.right - box.left;
  const h = side * (0.58 + shake(0.08));
  const w = h * (0.78 + shake(0.12));
  const left = box.left + (side - w) / 2 + shake(side * 0.06);
  const top = box.top + (side - h) / 2 + side * 0.07 + shake(side * 0.05);
  const slant = shake(0.14);
  return LETTER_SHAPES[letter][way].map((line) => {
    const dx = shake(0.03);
    const dy = shake(0.03);
    const points = [];
    line.forEach(([x, y], i) => {
      const [px, py] = line[i - 1] ?? [x, y];
      const n = i === 0 ? 1 : Math.max(1, Math.round(Math.hypot(x - px, y - py) * 14));
      for (let j = 1; j <= n; j++) {
        const u = px + ((x - px) * j) / n + dx + shake(0.008);
        const v = py + ((y - py) * j) / n + dy + shake(0.008);
        points.push({ x: left + (u + (0.5 - v) * slant) * w, y: top + v * h });
      }
    });
    return { id: `s${Math.floor(rnd() * 1e9)}`, points };
  });
}

function starterSamples(times = 2, wild = 1.4) {
  const rnd = seeded(5);
  const box = { left: 0, top: 0, right: 100, bottom: 100 };
  return Object.keys(LETTER_SHAPES).flatMap((letter) =>
    LETTER_SHAPES[letter].flatMap((_, way) => Array.from({ length: times }, () => ({ letter, strokes: handwrite(letter, box, rnd, way, wild) }))),
  );
}

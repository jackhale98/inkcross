import { readFileSync } from 'fs';
import { join } from 'path';
import {
  addLetters,
  emptyHandwriting,
  layoutLetterSheet,
  LETTER_NET,
  LetterNet,
  LetterReader,
  lettersKnown,
  letterPicture,
  lettersIn,
  markPath,
  readHandwriting,
  samplesFor,
  SAMPLES_KEPT,
  settle,
  sheetLetter,
  splitReading,
  storedSample,
  withoutSource,
  type InkStroke,
  type LetterSample,
} from '../src';
import { measure } from './helpers';

/** One person’s capitals, written twice. The network has seen them, so this tests the code and not how well it reads. */
const { letters } = JSON.parse(readFileSync(join(__dirname, 'letters.json'), 'utf8')) as {
  letters: { letter: string; strokes: number[][]; scores: number[] }[];
};
const ink = (strokes: number[][]): InkStroke[] =>
  strokes.map((xy, i) => ({ id: `${i}`, points: xy.flatMap((x, k) => (k % 2 ? [] : [{ x, y: xy[k + 1]! }])) }));
const written: LetterSample[] = letters.map(l => ({ letter: l.letter, strokes: ink(l.strokes) }));
const net = new LetterNet(LETTER_NET);
const run = async (list: InkStroke[][]) => list.map(l => net.read(l));
const read = async (reader: LetterReader, list: LetterSample[]) => {
  const found = await reader.recognize(list.map((l, i) => ({ cellIndex: i, strokes: l.strokes })));
  return list.map((_, i) => found.get(i)!);
};
const moved = (s: InkStroke[], change: (p: { x: number; y: number }) => { x: number; y: number }) => s.map(k => ({ ...k, points: k.points.map(change) }));

describe('the letter network', () => {
  test('gives the scores it gave where it was trained', () => {
    for (const l of letters) {
      const { scores, feature } = net.read(ink(l.strokes))!;
      expect(scores).toHaveLength(l.scores.length);
      expect(feature).toHaveLength(96);
      // The weights are rounded to whole numbers for the app, so a little is lost.
      l.scores.forEach((s, i) => expect(Math.abs(scores[i]! - s)).toBeLessThan(0.35));
    }
  });

  test('place, size and the direction of strokes hardly matter', () => {
    const [a] = written;
    const one = net.read(a!.strokes)!;
    const two = net.read(moved(a!.strokes, p => ({ x: p.x * 0.31 + 900, y: p.y * 0.31 + 1200 })))!;
    const back = net.read(a!.strokes.map(s => ({ ...s, points: [...s.points].reverse() })))!;
    one.scores.forEach((v, i) => expect(two.scores[i]).toBeCloseTo(v, 3));
    const best = (s: Float32Array) => s.indexOf(Math.max(...s));
    expect(best(back.scores)).toBe(best(one.scores));
    one.feature.forEach((v, i) => expect(Math.abs(back.feature[i]! - v)).toBeLessThan(1));
  });

  test('dots and damaged ink have no shape, and nothing else breaks it', () => {
    const p = { x: 4, y: 4 };
    expect(letterPicture([])).toBeNull();
    expect(net.read([{ id: 'dot', points: [p] }])).toBeNull();
    expect(net.read([{ id: 'still', points: [p, p, p] }])).toBeNull();
    expect(net.read([{ id: 'nan', points: [p, { x: NaN, y: 1 }] }])).toBeNull();
    const strange = net.read([{ id: 'line', points: [p, { x: 4, y: 1e7 }] }, { id: 'dot', points: [p] }])!;
    expect([...strange.scores, ...strange.feature].every(Number.isFinite)).toBe(true);
    expect(() => new LetterNet('AAAAAAAA')).toThrow(/not a letter network/);
  });

  test('the tablet’s list is taken apart in the right place', () => {
    const { scores, feature } = net.read(written[0]!.strokes)!;
    expect(splitReading([...scores, ...feature])).toEqual({ scores, feature });
  });
});

describe('the letter reader', () => {
  test('reads a new hand, and is surer of it with samples', async () => {
    const test = written.filter((_, i) => i % 2 === 1);
    const samples = written.filter((_, i) => i % 2 === 0);
    expect(new Set(samples.map(s => s.letter)).size).toBe(26);
    const reader = new LetterReader(run);
    const right = (g: Awaited<ReturnType<typeof read>>) => g.filter((x, i) => x.candidates[0]?.letter === test[i]!.letter).length;
    const sure = (g: Awaited<ReturnType<typeof read>>) => g.filter((x, i) => settle(x) === test[i]!.letter).length;
    const alone = await read(reader, test);
    await reader.learn(samples);
    const taught = await read(reader, test);
    expect(right(alone)).toBeGreaterThanOrEqual(23);
    expect(right(taught)).toBeGreaterThanOrEqual(25);
    expect(sure(taught)).toBeGreaterThan(sure(alone) - 1);
    expect(taught.filter((x, i) => ![null, test[i]!.letter].includes(settle(x)))).toEqual([]);
  });

  test('confidences are in order, and what is no letter leaves little for the letters', async () => {
    const reader = new LetterReader(run);
    for (const g of await read(reader, written)) {
      const c = g.candidates.map(x => x.confidence);
      expect(c.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1 + 1e-9);
      expect([...c].sort((a, b) => b - a)).toEqual(c);
    }
    const pile = [...written[0]!.strokes, ...written[20]!.strokes, ...written[40]!.strokes];
    const [guess] = await read(reader, [{ letter: 'A', strokes: pile }]);
    expect(settle(guess)).toBeNull();
    expect((await read(reader, [{ letter: 'A', strokes: [{ id: 'dot', points: [{ x: 1, y: 1 }] }] }]))[0]).toEqual({ candidates: [] });
  });

  test('a small letter counts only for somebody who writes it small', async () => {
    // An upright line: a small l to one person, and an I to another.
    const line = [{ id: 'l', points: [{ x: 0, y: 0 }, { x: 1, y: 40 }] }];
    const reader = new LetterReader(run);
    const alone = (await read(reader, [{ letter: 'I', strokes: line }]))[0]!;
    expect(alone.candidates[0]!.letter).toBe('I');
    await reader.learn([{ letter: 'L', strokes: moved(line, p => ({ x: p.x + p.y * 0.05, y: p.y })) }]);
    const small = (await read(reader, [{ letter: 'L', strokes: line }]))[0]!;
    expect(small.candidates[0]!.letter).toBe('L');
    await reader.learn([{ letter: 'I', strokes: moved(line, p => ({ x: p.x + p.y * 0.05, y: p.y })) }]);
    expect(settle((await read(reader, [{ letter: 'I', strokes: line }]))[0])).toBe('I');
  });

  test('unchanged ink is read once', async () => {
    let asked = 0;
    const reader = new LetterReader(async l => {
      asked += l.length;
      return run(l);
    });
    await read(reader, written);
    const first = asked;
    await read(reader, written);
    expect(asked).toBe(first);
  });

  test('a sheet proves itself: a letter in the wrong square stands out', async () => {
    const reader = new LetterReader(run);
    const slip = written.map((w, i) => (i === 7 ? { letter: w.letter === 'W' ? 'E' : 'W', strokes: w.strokes } : w));
    const proof = await reader.proof(slip);
    const odd = proof.flatMap((g, i) => (![null, slip[i]!.letter].includes(settle(g)) ? [i] : []));
    expect(odd).toEqual([7]);
  });
});

describe('saved handwriting', () => {
  const sample = (letter: string, at: string, from = 'puzzle', x = 0) => storedSample(letter, [{ id: 's', points: [{ x: 100 + x, y: 200 }, { x: 130.4, y: 260 }] }], from, at);

  test('keeps the newest few of each letter, and the same ink once', () => {
    let h = emptyHandwriting();
    for (let i = 0; i < SAMPLES_KEPT + 3; i++) h = addLetters(h, [sample('E', `2026-12-${10 + i}`, 'puzzle', i)]);
    h = addLetters(h, [sample('F', '2026-01-01')]);
    h = addLetters(h, [sample('F', '2026-01-02')]);
    expect(h.samples.filter(s => s.letter === 'E')).toHaveLength(SAMPLES_KEPT);
    expect(h.samples.some(s => s.at === '2026-12-10')).toBe(false);
    expect(h.samples.filter(s => s.letter === 'F').map(s => s.at)).toEqual(['2026-01-02']);
    expect([...lettersKnown(h)].sort()).toEqual(['E', 'F']);
    expect(samplesFor(h).at(-1)!.strokes[0]!.points).toEqual([{ x: 0, y: 0 }, { x: 30, y: 60 }]);
  });

  test('a sheet can be taken back, and damaged files lose only what is damaged', () => {
    const h = addLetters(emptyHandwriting(), [sample('A', '1', 'abc-1'), sample('B', '1', 'puzzle')]);
    expect(withoutSource(h, 'abc-1').samples.map(s => s.letter)).toEqual(['B']);
    expect(readHandwriting(JSON.stringify(h))).toEqual(h);
    const bad = { schema: 1, samples: [...h.samples, null, 4, { letter: 'é' }, { ...h.samples[0], strokes: [[1]] }, { ...h.samples[0], strokes: [['x', 2]] }] };
    expect(readHandwriting(JSON.stringify(bad))).toEqual(h);
    expect(readHandwriting('{"schema":2,"samples":[]}')).toBeNull();
    expect(readHandwriting('not json')).toBeNull();
    expect(readHandwriting('null')).toBeNull();
  });
});

describe('the letter sheet', () => {
  test.each([[1404, 1872], [1920, 2560]])('fits a page of %i × %i, clear of the tablet’s bars', (width, height) => {
    const { page, grid } = layoutLetterSheet({ width, height, measure });
    expect([grid.cols, grid.rows]).toEqual([13, 6]);
    expect(grid.cell).toBeGreaterThan(62);
    for (const i of page.items) {
      if (i.kind === 'rect') {
        expect(i.x).toBeGreaterThanOrEqual(0);
        expect(i.x + i.w).toBeLessThanOrEqual(width);
        expect(i.y).toBeGreaterThanOrEqual(100);
        expect(i.y + i.h).toBeLessThanOrEqual(height - 100);
      } else if (i.kind === 'text') {
        expect(i.y - i.size).toBeGreaterThanOrEqual(100);
        expect(i.x + measure(i.text, i.size, { bold: !!i.bold })).toBeLessThanOrEqual(width);
      }
    }
    expect([0, 12, 13, 25, 26, 77].map(sheetLetter).join('')).toBe('AMNZAZ');
  });
});

test('the frame on the letter sheet runs just inside all four lines', () => {
  const grid = { page: 0, originX: 45, originY: 140, cell: 101, rows: 6, cols: 13 };
  const path = markPath('rewrite', grid, 14);
  const [xs, ys] = [path.map(p => p.x), path.map(p => p.y)];
  expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([45 + 101 + 4, 45 + 202 - 4, 140 + 101 + 4, 140 + 202 - 4]);
  expect(path.every(p => Number.isInteger(p.x) && Number.isInteger(p.y))).toBe(true);
});

test('marks are whole numbers inside the corner of their square', () => {
  const grid = { page: 0, originX: 32, originY: 146, cell: 62, rows: 15, cols: 15 };
  for (const mark of ['wrong', 'unsure'] as const) {
    const path = markPath(mark, grid, 17);
    expect(path.length).toBeGreaterThan(5);
    for (const p of path) {
      expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
      expect(p.x).toBeGreaterThan(32 + 2 * 62 + 31);
      expect(p.x).toBeLessThan(32 + 3 * 62);
      expect(p.y).toBeGreaterThan(146 + 62);
      expect(p.y).toBeLessThan(146 + 62 + 31);
    }
  }
});

describe('several letters in one square', () => {
  /** Side by side and small, as somebody writes a rebus. */
  const word = (text: string, gap = 12): InkStroke[] => {
    let at = 0;
    const strokes = [...text].flatMap((ch, n) => {
      const { strokes: one } = written.find(w => w.letter === ch)!;
      const xs = one.flatMap(s => s.points.map(p => p.x));
      const ys = one.flatMap(s => s.points.map(p => p.y));
      const scale = 100 / (Math.max(...ys) - Math.min(...ys));
      const from = at;
      at += (Math.max(...xs) - Math.min(...xs)) * scale + gap;
      return moved(one, p => ({ x: from + (p.x - Math.min(...xs)) * scale, y: (p.y - Math.min(...ys)) * scale })).map(s => ({ ...s, id: `${n}-${s.id}` }));
    });
    return moved(strokes, p => ({ x: 300 + p.x * (56 / at), y: 420 + p.y * (56 / at) }));
  };

  test('are taken apart and read as one word', async () => {
    const reader = new LetterReader(run);
    for (const text of ['STAR', 'ONE', 'HEART']) {
      expect(lettersIn(word(text)).map(l => l[0]!.id[0])).toEqual([...text].map((_, i) => `${i}`));
      const [guess] = await read(reader, [{ letter: '', strokes: word(text) }]);
      expect(guess!.candidates.map(c => c.letter)).toEqual([text]);
      expect(settle(guess)).toBe(text);
    }
  });

  test('a single letter stays whole, also a wide one in many strokes', () => {
    expect(written.filter(w => lettersIn(w.strokes).length !== 1).map(w => w.letter)).toEqual([]);
    const upright = (x: number): InkStroke => ({ id: `${x}`, points: [{ x, y: 0 }, { x, y: 30 }] });
    const h = [upright(0), upright(44), { id: 'bar', points: [{ x: 1, y: 15 }, { x: 43, y: 15 }] }];
    expect(lettersIn(h)).toEqual([h]);
    expect(lettersIn([])).toEqual([[]]);
  });

  test('one that cannot be read leaves the whole word unread', async () => {
    const reader = new LetterReader(async list => (await run(list)).map((r, i) => (i === 1 ? null : r)));
    expect((await read(reader, [{ letter: '', strokes: word('ONE') }]))[0]).toEqual({ candidates: [] });
  });
});

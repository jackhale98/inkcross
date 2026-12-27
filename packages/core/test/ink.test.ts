import { assignStrokes, cellBox, inkKey, isWriting, NEAREST_RULES, NearestSampleRecognizer, settle, toPagePixels, type GridGeometry, type InkStroke, type LetterSample } from '../src';
import { LETTERS, random, scribble } from './helpers';

const grid: GridGeometry = { page: 0, originX: 40, originY: 90, cell: 70, rows: 5, cols: 5 };
const line = (id: string, ...xy: number[]): InkStroke => {
  const points = [];
  for (let i = 0; i < xy.length; i += 2) points.push({ x: 40 + xy[i]! * 70, y: 90 + xy[i + 1]! * 70 });
  return { id, points };
};

describe('which square a stroke belongs to', () => {
  test('letters that poke over the lines still land in their own square', () => {
    const rnd = random(1);
    const strokes: InkStroke[] = [];
    const want = new Map<number, string[]>();
    for (let round = 0; round < 8; round++) {
      strokes.length = 0;
      want.clear();
      for (let i = 0; i < 25; i++) {
        const box = cellBox(grid, i);
        // Written larger than the square and off centre.
        const grown = { left: box.left - 8, top: box.top - 8, right: box.right + 8, bottom: box.bottom + 8 };
        const ink = scribble(String.fromCharCode(65 + i), grown, rnd);
        want.set(i, ink.map(s => s.id));
        strokes.push(...ink);
      }
      const { cells, ignored } = assignStrokes(strokes, grid);
      expect(ignored).toEqual([]);
      for (const [i, ids] of want) expect(cells.get(i)?.map(s => s.id)).toEqual(ids);
    }
  });

  test('ink length decides, not the middle of the box', () => {
    // A long tail reaches far into the next square, but most of the ink is at home.
    const g = line('g', 0.9, 0.2, 0.2, 0.2, 0.2, 0.8, 0.8, 0.8, 0.8, 0.5, 0.5, 0.5, 0.8, 0.5, 1.7, 0.6);
    expect([...assignStrokes([g], grid).cells.keys()]).toEqual([0]);
  });

  test('a stroke split between two squares joins the letter it touches', () => {
    const stem = line('stem', 1.12, 0.2, 1.12, 0.9);
    const bar = line('bar', 0.7, 0.5, 1.28, 0.5);
    const cells = assignStrokes([stem, bar], grid).cells;
    expect(cells.get(1)?.map(s => s.id)).toEqual(['stem', 'bar']);
    expect(cells.has(0)).toBe(false);
  });

  test('scrap work, long crossings-out and ink on blocks are left alone', () => {
    const outside = line('note', 6, 1, 7, 2, 6.5, 3);
    const doodle = line('doodle', -0.4, 2.5, 5.4, 2.6);
    const dot = line('dot', 2.5, 2.5);
    const onBlock = line('block', 3.2, 3.2, 3.8, 3.8);
    const { cells, ignored } = assignStrokes([outside, doodle, dot, onBlock], grid, i => i === 18);
    expect(ignored.sort()).toEqual(['block', 'doodle', 'note']);
    expect(cells.get(12)?.map(s => s.id)).toEqual(['dot']);
  });

  test('damaged strokes do no harm', () => {
    const odd: InkStroke[] = [
      { id: 'none', points: [] },
      { id: 'nan', points: [{ x: NaN, y: 1 }, { x: 2, y: NaN }] },
      { id: 'huge', points: [{ x: -1e12, y: 0 }, { x: 1e12, y: 1e12 }] },
    ];
    expect(assignStrokes(odd, grid).cells.size).toBe(0);
  });

  test('digitiser units are brought back to pixels', () => {
    const page = { width: 1404, height: 1872 };
    const normal = line('ok', 1, 1, 2, 2);
    const raw: InkStroke = { id: 'raw', points: normal.points.map(p => ({ x: p.x * 8.45, y: p.y * 8.45 })) };
    const far: InkStroke = { id: 'far', points: [{ x: 1000 * 8.45, y: 900 * 8.45 }] };
    const out = toPagePixels([normal, far], page);
    expect(out.rescaled).toEqual(['far']);
    expect(out.strokes[1]!.points[0]!.x).toBeCloseTo(1000);
    expect(toPagePixels([raw], { width: 100, height: 100 }).strokes[0]!.points[0]!.x).toBeCloseTo(normal.points[0]!.x);
  });

  test('marker, lasso and other layers are not writing', () => {
    expect(isWriting({ penType: 10, layer: 0 })).toBe(true);
    expect(isWriting({ penType: 11, layer: 0 })).toBe(false);
    expect(isWriting({ penType: 4, layer: 0 })).toBe(false);
    expect(isWriting({ penType: 10, layer: 1 })).toBe(false);
  });

  test('the ink key changes when the ink does', () => {
    const a = line('a', 1.2, 1.2, 1.8, 1.8);
    const b = line('b', 1.8, 1.2, 1.2, 1.8);
    expect(inkKey([a])).toBe(inkKey([{ id: 'renumbered', points: a.points }]));
    expect(inkKey([a, b])).not.toBe(inkKey([a]));
    expect(inkKey([])).toBe('empty');
  });
});

describe('the baseline recogniser', () => {
  const box = { left: 0, top: 0, right: 70, bottom: 70 };
  const letters = Object.keys(LETTERS);
  const samples = (seed: number, times: number): LetterSample[] => {
    const rnd = random(seed);
    return letters.flatMap(letter => Array.from({ length: times }, () => ({ letter, strokes: scribble(letter, box, rnd) })));
  };

  test('reads made-up handwriting after three samples of each letter', () => {
    const reader = new NearestSampleRecognizer(samples(1, 3));
    expect(reader.sampleCount).toBe(78);
    const tests = samples(2, 10);
    let right = 0;
    let boldlyWrong = 0;
    for (const t of tests) {
      const guess = reader.read(t.strokes);
      if (guess.candidates[0]?.letter === t.letter) right++;
      const said = settle(guess, NEAREST_RULES);
      if (said !== null && said !== t.letter) boldlyWrong++;
    }
    expect(right / tests.length).toBeGreaterThan(0.97);
    expect(boldlyWrong / tests.length).toBeLessThan(0.01);
  });

  test('stroke order, direction, place and size make no difference', () => {
    const reader = new NearestSampleRecognizer(samples(1, 3));
    const ink = scribble('E', box, random(5));
    const changed = ink
      .map(s => ({ id: s.id, points: [...s.points].reverse().map(p => ({ x: p.x * 3 + 500, y: p.y * 3 + 900 })) }))
      .reverse();
    const a = reader.read(ink).candidates[0]!;
    const b = reader.read(changed).candidates[0]!;
    expect(b.letter).toBe(a.letter);
    expect(b.confidence).toBeCloseTo(a.confidence, 1);
  });

  test('confidences are in order and never add up to more than one', async () => {
    const reader = new NearestSampleRecognizer(samples(1, 1));
    const guesses = await reader.recognize(samples(3, 1).map((s, i) => ({ cellIndex: i, strokes: s.strokes })));
    expect(guesses.size).toBe(26);
    for (const g of guesses.values()) {
      const c = g.candidates.map(x => x.confidence);
      expect(c.reduce((x, y) => x + y, 0)).toBeLessThanOrEqual(1 + 1e-9);
      expect([...c].sort((x, y) => y - x)).toEqual(c);
      expect(g.candidates.every(x => /^[A-Z]$/.test(x.letter))).toBe(true);
    }
  });

  test('a scrawl is not read with confidence', () => {
    const reader = new NearestSampleRecognizer(samples(1, 3));
    const rnd = random(9);
    const scrawl: InkStroke = { id: 'x', points: Array.from({ length: 80 }, () => ({ x: rnd() * 60, y: rnd() * 60 })) };
    expect(settle(reader.read([scrawl]), NEAREST_RULES)).toBeNull();
  });

  test('without samples, or without a shape, it says nothing', () => {
    expect(new NearestSampleRecognizer([]).read(scribble('A', box, random(1))).candidates).toEqual([]);
    const reader = new NearestSampleRecognizer(samples(1, 1));
    expect(reader.read([]).candidates).toEqual([]);
    expect(reader.read([{ id: 'dot', points: [{ x: 1, y: 1 }] }]).candidates).toEqual([]);
    expect(reader.read([{ id: 'nan', points: [{ x: NaN, y: 1 }, { x: 3, y: 3 }] }]).candidates).toEqual([]);
  });
});

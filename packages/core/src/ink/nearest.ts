/**
 * The first recogniser, kept for the probes in apps/spike. The app uses LetterReader. This one compares a letter with the owner's own samples and takes the nearest.
 * It ignores stroke order and direction, needs no training, and runs in plain TypeScript.
 */
import type { ReadingRules } from '../game/check';
import type { InkStroke, LetterGuess, LetterRecognizer, LetterSample } from './types';

const POINTS = 40;
/** The page is cut into this many zones each way for the quick first comparison. */
const ZONES = 4;
const ANGLES = 4;
/** How many samples get the careful comparison. */
const SHORTLIST = 24;

export interface Tuning {
  /** How much a difference in direction counts against a difference in place. */
  angle: number;
  /** Distances are turned into confidence on this scale. Smaller is bolder. */
  softness: number;
  /** A letter this far from every sample is probably not a letter at all. */
  strange: number;
}

/** When to believe this reader. */
export const NEAREST_RULES: ReadingRules = { confidence: 0.6, lead: 0.25 };

/** Set on public handwriting samples. */
export const DEFAULT_TUNING: Tuning = { angle: 0.4, softness: 0.008, strange: 0.05 };

interface Shape {
  /** x, y, then the direction as cos and sin of twice its angle, so opposite directions agree. */
  points: Float64Array;
  zones: Float64Array;
}

function shapeOf(strokes: InkStroke[]): Shape | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  let total = 0;
  for (const s of strokes) {
    s.points.forEach((p, i) => {
      left = Math.min(left, p.x);
      right = Math.max(right, p.x);
      top = Math.min(top, p.y);
      bottom = Math.max(bottom, p.y);
      const q = s.points[i - 1];
      if (q) total += Math.hypot(p.x - q.x, p.y - q.y);
    });
  }
  if (!Number.isFinite(left + top + right + bottom)) return null;
  const scale = Math.max(right - left, bottom - top);
  if (!(scale > 0) || !(total > 0)) return null;
  // Same scale both ways: an I must stay narrow.
  const offX = (left + right) / 2;
  const offY = (top + bottom) / 2;

  const points = new Float64Array(POINTS * 4);
  const zones = new Float64Array(ZONES * ZONES * ANGLES);
  const step = total / POINTS;
  let n = 0;
  let until = step / 2;
  for (const s of strokes) {
    for (let i = 1; i < s.points.length; i++) {
      const a = s.points[i - 1]!;
      const b = s.points[i]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (!(length > 0)) continue;
      const cos = (b.x - a.x) / length;
      const sin = (b.y - a.y) / length;
      let along = until;
      while (along <= length && n < POINTS) {
        const x = (a.x + cos * along - offX) / scale;
        const y = (a.y + sin * along - offY) / scale;
        points[n * 4] = x;
        points[n * 4 + 1] = y;
        points[n * 4 + 2] = cos * cos - sin * sin;
        points[n * 4 + 3] = 2 * cos * sin;
        addToZones(zones, x, y, cos, sin);
        n++;
        along += step;
      }
      until = along - length;
    }
  }
  if (n === 0) return null;
  for (let k = n; k < POINTS; k++) points.copyWithin(k * 4, (n - 1) * 4, n * 4);
  let sum = 0;
  for (const v of zones) sum += v * v;
  const norm = Math.sqrt(sum) || 1;
  for (let k = 0; k < zones.length; k++) zones[k]! /= norm;
  return { points, zones };
}

/** Shares each point between neighbouring zones and directions, so small shifts change little. */
function addToZones(zones: Float64Array, x: number, y: number, cos: number, sin: number): void {
  const fx = Math.max(0, Math.min(ZONES - 1, (x + 0.5) * ZONES - 0.5));
  const fy = Math.max(0, Math.min(ZONES - 1, (y + 0.5) * ZONES - 0.5));
  let angle = (Math.atan2(sin, cos) / Math.PI) * ANGLES;
  if (angle < 0) angle += ANGLES;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const a0 = Math.floor(angle) % ANGLES;
  const wa = angle - Math.floor(angle);
  for (const [zx, wx] of [[x0, 1 - (fx - x0)], [x0 + 1, fx - x0]] as const) {
    for (const [zy, wy] of [[y0, 1 - (fy - y0)], [y0 + 1, fy - y0]] as const) {
      if (wx * wy === 0) continue;
      const at = (zy * ZONES + zx) * ANGLES;
      zones[at + a0]! += wx * wy * (1 - wa);
      zones[at + ((a0 + 1) % ANGLES)]! += wx * wy * wa;
    }
  }
}

const columnBest = new Float64Array(POINTS);

/**
 * Mean distance from each point of one shape to the nearest point of the other, averaged over both
 * directions. One pass does both, because this is where nearly all the time goes.
 */
function distance(one: Shape, two: Shape, angle: number): number {
  const a = one.points;
  const b = two.points;
  const turn = angle * angle;
  let sum = 0;
  columnBest.fill(Infinity);
  for (let i = 0; i < a.length; i += 4) {
    let best = Infinity;
    const x = a[i]!;
    const y = a[i + 1]!;
    const c = a[i + 2]!;
    const s = a[i + 3]!;
    for (let k = 0, n = 0; n < POINTS; k += 4, n++) {
      const dx = x - b[k]!;
      const dy = y - b[k + 1]!;
      const d = dx * dx + dy * dy + turn * (1 - (c * b[k + 2]! + s * b[k + 3]!));
      if (d < best) best = d;
      if (d < columnBest[n]!) columnBest[n] = d;
    }
    sum += best;
  }
  for (let n = 0; n < POINTS; n++) sum += columnBest[n]!;
  return sum / (2 * POINTS);
}

function zoneDistance(a: Float64Array, b: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i]! - b[i]!;
    sum += d * d;
  }
  return sum;
}

export class NearestSampleRecognizer implements LetterRecognizer {
  readonly id = 'nearest-sample-1';
  private readonly known: { letter: string; shape: Shape }[] = [];

  private readonly tuning: Tuning;

  constructor(samples: LetterSample[], tuning: Partial<Tuning> = {}) {
    this.tuning = { ...DEFAULT_TUNING, ...tuning };
    for (const s of samples) {
      const letter = s.letter.toUpperCase();
      const shape = /^[A-Z]$/.test(letter) ? shapeOf(s.strokes) : null;
      if (shape) this.known.push({ letter, shape });
    }
  }

  get sampleCount(): number {
    return this.known.length;
  }

  async recognize(cells: { cellIndex: number; strokes: InkStroke[] }[]): Promise<Map<number, LetterGuess>> {
    const out = new Map<number, LetterGuess>();
    for (const c of cells) out.set(c.cellIndex, this.read(c.strokes));
    return out;
  }

  /** One letter. No candidates when there is nothing to compare, or the ink has no shape. */
  read(strokes: InkStroke[]): LetterGuess {
    const shape = shapeOf(strokes);
    if (!shape || !this.known.length) return { candidates: [] };
    const near = this.known
      .map(k => ({ k, d: zoneDistance(shape.zones, k.shape.zones) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, SHORTLIST);
    const best = new Map<string, number>();
    for (const { k } of near) {
      const d = distance(shape, k.shape, this.tuning.angle);
      if (d < (best.get(k.letter) ?? Infinity)) best.set(k.letter, d);
    }
    const ranked = [...best.entries()].sort((a, b) => a[1] - b[1]);
    const closest = ranked[0]![1];
    const weights = ranked.map(([, d]) => Math.exp((closest - d) / this.tuning.softness));
    const sum = weights.reduce((a, b) => a + b, 0);
    // The closest sample may still be a poor match. Then nobody should be confident.
    const fit = Math.min(1, Math.exp(1 - closest / this.tuning.strange));
    return { candidates: ranked.map(([letter], i) => ({ letter, confidence: (fit * weights[i]!) / sum })) };
  }
}

/**
 * The letter network: strokes in, 27 scores and 96 numbers describing the shape out. Trained by
 * tools/letter-model, which has the same picture-making in ink.py. The tablet runs the Kotlin twin,
 * LetterNet.kt in packages/host-android, because JavaScript is slow there. A shared test file keeps all
 * three in step.
 */
import { base64Decode } from '../util/bytes';
import type { InkStroke } from './types';

const POINTS = 64;
const GRID = 16;
const TIPS = 16;
const BLUR = 0.045;
const SPAN = 1.15;

export interface NetReading {
  /** One for each letter A–Z, then one for "not a letter". Higher is likelier. */
  scores: Float32Array;
  /** What the shape is like. Two letters by one hand have nearly the same direction here. */
  feature: Float32Array;
}

interface Layer {
  outputs: number;
  inputs: number;
  weights: Float32Array;
  bias: Float32Array;
}

/** What the network sees: ink by place and direction, and where strokes begin and end. Null for a dot. */
export function letterPicture(strokes: InkStroke[]): Float32Array | null {
  let total = 0;
  for (const s of strokes) for (let i = 1; i < s.points.length; i++) total += Math.hypot(s.points[i]!.x - s.points[i - 1]!.x, s.points[i]!.y - s.points[i - 1]!.y);
  if (!(total > 0) || !Number.isFinite(total)) return null;

  const xs = new Float64Array(POINTS);
  const ys = new Float64Array(POINTS);
  const dx = new Float64Array(POINTS);
  const dy = new Float64Array(POINTS);
  const tips: { x: number; y: number }[] = [];
  let n = 0;
  let before = 0;
  for (const s of strokes) {
    let moved = false;
    for (let i = 1; i < s.points.length; i++) {
      const a = s.points[i - 1]!;
      const b = s.points[i]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (!(length > 0)) continue;
      moved = true;
      for (; n < POINTS && ((n + 0.5) * total) / POINTS <= before + length; n++) {
        const along = ((n + 0.5) * total) / POINTS - before;
        dx[n] = (b.x - a.x) / length;
        dy[n] = (b.y - a.y) / length;
        xs[n] = a.x + dx[n]! * along;
        ys[n] = a.y + dy[n]! * along;
      }
      before += length;
    }
    if (moved && tips.length < TIPS) tips.push(s.points[0]!, s.points[s.points.length - 1]!);
  }
  // Rounding can leave the last point just past the end.
  for (; n < POINTS; n++) for (const list of [xs, ys, dx, dy]) list[n] = list[n - 1]!;

  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const size = Math.max(Math.max(...xs) - left, Math.max(...ys) - top, 1e-6);
  const midX = (left + Math.max(...xs)) / 2;
  const midY = (top + Math.max(...ys)) / 2;

  const plane = GRID * GRID;
  const out = new Float32Array(6 * plane);
  const colsOf = new Float64Array(GRID);
  const rowsOf = new Float64Array(GRID);
  const spot = (px: number, py: number) => {
    for (let k = 0; k < GRID; k++) {
      const centre = ((k + 0.5) / GRID) * SPAN - SPAN / 2;
      const x = (px - midX) / size - centre;
      const y = (py - midY) / size - centre;
      colsOf[k] = Math.exp(-(x * x) / (2 * BLUR * BLUR));
      rowsOf[k] = Math.exp(-(y * y) / (2 * BLUR * BLUR));
    }
  };
  const add = (channel: number, amount: number) => {
    if (amount <= 0) return;
    for (let r = 0; r < GRID; r++) {
      const inRow = amount * rowsOf[r]!;
      if (inRow < 1e-9) continue;
      const at = channel * plane + r * GRID;
      for (let c = 0; c < GRID; c++) out[at + c]! += inRow * colsOf[c]!;
    }
  };
  for (let i = 0; i < POINTS; i++) {
    spot(xs[i]!, ys[i]!);
    const flat = dx[i]! * dx[i]! - dy[i]! * dy[i]!;
    const rise = 2 * dx[i]! * dy[i]!;
    add(0, 1);
    add(1, flat);
    add(2, -flat);
    add(3, rise);
    add(4, -rise);
  }
  for (const t of tips) {
    spot(t.x, t.y);
    add(5, 1);
  }
  for (let i = 0; i < out.length; i++) out[i] = out[i]! / (1 + out[i]!);
  return out;
}

export class LetterNet {
  private readonly layers: Layer[] = [];

  /** Takes the base64 text made by tools/letter-model/export.py. */
  constructor(base64: string) {
    const bytes = base64Decode(base64);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (String.fromCharCode(...bytes.slice(0, 4)) !== 'ICN1') throw new Error('not a letter network');
    let at = 5;
    for (let i = 0; i < bytes[4]!; i++) {
      const outputs = view.getUint16(at, true);
      const inputs = view.getUint16(at + 2, true);
      at += 4;
      const layer: Layer = { outputs, inputs, weights: new Float32Array(outputs * inputs), bias: new Float32Array(outputs) };
      for (let o = 0; o < outputs; o++) {
        const scale = view.getFloat32(at, true);
        layer.bias[o] = view.getFloat32(at + 4, true);
        at += 8;
        for (let k = 0; k < inputs; k++) layer.weights[o * inputs + k] = view.getInt8(at++) * scale;
      }
      this.layers.push(layer);
    }
  }

  read(strokes: InkStroke[]): NetReading | null {
    let image = letterPicture(strokes);
    if (!image) return null;
    let side = GRID;
    for (const layer of this.layers.slice(0, -2)) {
      image = halve(convolve(image, side, layer), side, layer.outputs);
      side /= 2;
    }
    const [shape, last] = this.layers.slice(-2) as [Layer, Layer];
    const feature = dense(image, shape).map(v => Math.max(0, v));
    return { feature, scores: dense(feature, last) };
  }
}

/** 3×3, zeros around the edge, negative results cut to 0. */
function convolve(image: Float32Array, side: number, { outputs, inputs, weights, bias }: Layer): Float32Array {
  const channels = inputs / 9;
  const plane = side * side;
  const out = new Float32Array(outputs * plane);
  for (let o = 0; o < outputs; o++) {
    const to = out.subarray(o * plane, (o + 1) * plane).fill(bias[o]!);
    for (let c = 0; c < channels; c++) {
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const w = weights[o * inputs + c * 9 + (ky + 1) * 3 + kx + 1]!;
          const x0 = Math.max(0, -kx);
          const x1 = Math.min(side, side - kx);
          for (let y = Math.max(0, -ky); y < Math.min(side, side - ky); y++) {
            const from = c * plane + (y + ky) * side + kx;
            for (let x = x0; x < x1; x++) to[y * side + x]! += w * image[from + x]!;
          }
        }
      }
    }
    for (let i = 0; i < plane; i++) if (to[i]! < 0) to[i] = 0;
  }
  return out;
}

/** The largest of every 2×2. */
function halve(image: Float32Array, side: number, channels: number): Float32Array {
  const half = side / 2;
  const out = new Float32Array(channels * half * half);
  for (let c = 0; c < channels; c++) {
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < half; x++) {
        const at = c * side * side + 2 * y * side + 2 * x;
        out[(c * half + y) * half + x] = Math.max(image[at]!, image[at + 1]!, image[at + side]!, image[at + side + 1]!);
      }
    }
  }
  return out;
}

function dense(from: Float32Array, { outputs, inputs, weights, bias }: Layer): Float32Array {
  const out = new Float32Array(outputs);
  for (let o = 0; o < outputs; o++) {
    let sum = bias[o]!;
    for (let k = 0; k < inputs; k++) sum += weights[o * inputs + k]! * from[k]!;
    out[o] = sum;
  }
  return out;
}

/**
 * A rebus square holds several letters, written small and side by side. This takes them apart, from the
 * ink alone. It cannot know whether the answer has one letter or more, and it must not.
 */
import type { InkStroke } from './types';

/** One letter is hardly ever this much wider than tall: 142 of 3120 capitals, and nearly all of those stay whole. */
const WIDE = 1.3;
/** Strokes that lie over each other by this much of the narrower one are one letter. */
const OVERLAP = 0.3;
/** An upright this close to something, in heights of the ink, belongs to it: the sides of an H and its bar. */
const NEAR = 0.06;
/** At most this wide, a stroke is an upright. */
const UPRIGHT = 0.12;

interface Part {
  left: number;
  right: number;
  strokes: InkStroke[];
}

const shared = (a: Part, b: Part) => Math.min(a.right, b.right) - Math.max(a.left, b.left);
const width = (p: Part) => p.right - p.left;

function join(parts: Part[], a: Part, b: Part): void {
  a.left = Math.min(a.left, b.left);
  a.right = Math.max(a.right, b.right);
  a.strokes.push(...b.strokes);
  parts.splice(parts.indexOf(b), 1);
}

/** The strokes of each letter, from left to right. One list when this is a single letter, or cannot be taken apart. */
export function lettersIn(strokes: InkStroke[]): InkStroke[][] {
  const ys = strokes.flatMap(s => s.points.map(p => p.y));
  const height = Math.max(...ys) - Math.min(...ys);
  const parts: Part[] = strokes
    .filter(s => s.points.length > 0)
    .map(s => {
      const xs = s.points.map(p => p.x);
      return { left: Math.min(...xs), right: Math.max(...xs), strokes: [s] };
    });
  if (parts.length < 2 || Math.max(...parts.map(p => p.right)) - Math.min(...parts.map(p => p.left)) < WIDE * height) return [strokes];

  // First what lies over each other, until nothing does.
  for (let again = true; again; ) {
    again = false;
    for (const a of parts) {
      const b = parts.find(p => p !== a && shared(a, p) >= 0 && shared(a, p) >= OVERLAP * Math.min(width(a), width(p)));
      if (b) {
        join(parts, a, b);
        again = true;
        break;
      }
    }
  }
  // Then the uprights still on their own, each to its nearest neighbour. An I with room around it stays one.
  for (const lone of parts.filter(p => p.strokes.length === 1 && width(p) < UPRIGHT * height)) {
    const near = parts.filter(p => p !== lone).sort((a, b) => shared(b, lone) - shared(a, lone))[0];
    if (parts.includes(lone) && near && shared(near, lone) > -NEAR * height) join(parts, near, lone);
  }

  // The order they were written in matters to the network, and joining has mixed it up.
  const order = new Map(strokes.map((s, i) => [s, i]));
  return parts.sort((a, b) => a.left - b.left).map(p => p.strokes.sort((a, b) => order.get(a)! - order.get(b)!));
}

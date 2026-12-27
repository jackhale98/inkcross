/**
 * Reads letters: what the network sees, mixed with what the owner's own samples say. Knows nothing of any
 * puzzle. The same sums are in tools/letter-model/evaluate.py, which found the numbers in LETTER_MIXING.
 */
import { inkKey } from './assign';
import { LETTER_MIXING } from './letterNet.data';
import type { NetReading } from './letterNet';
import { lettersIn } from './parts';
import type { InkStroke, LetterGuess, LetterRecognizer, LetterSample } from './types';

/** Runs the network: in TypeScript with LetterNet, or in Kotlin on the tablet. Null for a dot. */
export type RunNet = (letters: InkStroke[][]) => Promise<(NetReading | null)[]>;

export interface Mixing {
  pull: number;
  base: number;
  heat: number;
}

const CAPITALS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** Small letters with a shape of their own. The others are the capital, only smaller. */
const SMALL = 'abdefghijklmnpqrty';
const OTHER = CAPITALS.length + SMALL.length;
const smallOf = [...CAPITALS].map(c => {
  const i = SMALL.indexOf(c.toLowerCase());
  return i < 0 ? -1 : CAPITALS.length + i;
});
/** The tablet answers with one list: the scores, and then the feature. */
export const splitReading = (values: number[]): NetReading => ({
  scores: Float32Array.from(values.slice(0, OTHER + 1)),
  feature: Float32Array.from(values.slice(OTHER + 1)),
});
/** Letters this far behind the best one cannot catch up, so their samples need no looking at. */
const HOPELESS = 14;

interface Known {
  /** Length 1, so that comparing is only multiplying. */
  directions: Float32Array[];
  /** The owner writes this letter small. */
  small: boolean;
}

function direction(feature: Float32Array): Float32Array {
  let sum = 0;
  for (const v of feature) sum += v * v;
  const length = Math.sqrt(sum) || 1;
  return feature.map(v => v / length);
}

/** The best reading of each letter, joined. Nothing at all when one of them cannot be read. */
function together(letters: LetterGuess[]): LetterGuess {
  const best = letters.map(l => l.candidates[0]);
  if (best.some(b => !b)) return { candidates: [] };
  return { candidates: [{ letter: best.map(b => b!.letter).join(''), confidence: best.reduce((all, b) => all * b!.confidence, 1) }] };
}

export class LetterReader implements LetterRecognizer {
  readonly id = 'letter-net-1';
  private known: (Known | undefined)[] = [];
  /** By ink, so that squares nobody touched are not read twice. */
  private readonly seen = new Map<string, NetReading | null>();

  constructor(
    private readonly run: RunNet,
    private readonly mixing: Mixing = LETTER_MIXING,
  ) {}

  /** Replaces every sample learnt before. */
  async learn(samples: LetterSample[]): Promise<void> {
    const usable = samples.filter(s => /^[A-Z]$/.test(s.letter));
    const readings = await this.readings(usable.map(s => s.strokes));
    this.known = this.sort(usable.map((s, i) => ({ letter: s.letter, reading: readings[i]! })));
  }

  private sort(samples: { letter: string; reading: NetReading | null }[]): (Known | undefined)[] {
    return [...CAPITALS].map((letter, c) => {
      const mine = samples.flatMap(s => (s.letter === letter && s.reading ? [s.reading] : []));
      if (!mine.length) return undefined;
      const small = smallOf[c]!;
      return {
        directions: mine.map(r => direction(r.feature)),
        small: small >= 0 && mine.filter(r => r.scores[small]! > r.scores[c]!).length * 2 >= mine.length,
      };
    });
  }

  private async readings(letters: InkStroke[][]): Promise<(NetReading | null)[]> {
    const keys = letters.map(inkKey);
    const fresh = letters.filter((_, i) => !this.seen.has(keys[i]!));
    if (fresh.length) {
      if (this.seen.size > 2000) this.seen.clear();
      // After a clear, everything asked for now has to be read again.
      const todo = letters.map((strokes, i) => ({ strokes, key: keys[i]! })).filter(l => !this.seen.has(l.key));
      const found = await this.run(todo.map(l => l.strokes));
      todo.forEach((l, i) => this.seen.set(l.key, found[i] ?? null));
    }
    return keys.map(k => this.seen.get(k) ?? null);
  }

  /** Several letters in one square come back as one word, as sure as all of them together. */
  async recognize(cells: { cellIndex: number; strokes: InkStroke[] }[]): Promise<Map<number, LetterGuess>> {
    const parts = cells.map(c => lettersIn(c.strokes));
    const readings = await this.readings(parts.flat());
    let at = 0;
    return new Map(
      cells.map((c, i) => {
        const letters = parts[i]!.map(() => this.mix(readings[at++]!, this.known));
        return [c.cellIndex, letters.length === 1 ? letters[0]! : together(letters)];
      }),
    );
  }

  /** Reads each sample with the help of all the others, to find the ones that look like something else. */
  async proof(samples: LetterSample[]): Promise<LetterGuess[]> {
    const readings = await this.readings(samples.map(s => s.strokes));
    return samples.map((_, i) =>
      this.mix(readings[i]!, this.sort(samples.flatMap((s, k) => (k === i ? [] : [{ letter: s.letter, reading: readings[k]! }])))),
    );
  }

  /** The confidences add up to less than 1. What is missing is the chance that this is no letter. */
  private mix(reading: NetReading | null, known: (Known | undefined)[]): LetterGuess {
    if (!reading) return { candidates: [] };
    const { pull, base, heat } = this.mixing;
    const { scores } = reading;
    const seen = smallOf.map((small, c) => (known[c]?.small ? Math.max(scores[c]!, scores[small]!) : scores[c]!));
    const best = Math.max(...seen);
    const mine = direction(reading.feature);
    const total = seen.map((score, c) => {
      const samples = known[c]?.directions;
      if (!samples || score < best - HOPELESS) return score + pull * base;
      return score + pull * Math.max(...samples.map(s => s.reduce((sum, v, k) => sum + v * mine[k]!, 0)));
    });
    total.push(scores[OTHER]! + pull * base);
    const top = Math.max(...total);
    const weights = total.map(t => Math.exp((t - top) / heat));
    const sum = weights.reduce((a, b) => a + b, 0);
    return {
      candidates: [...CAPITALS]
        .map((letter, c) => ({ letter, confidence: weights[c]! / sum }))
        .filter(c => c.confidence > 0.001)
        .sort((a, b) => b.confidence - a.confidence),
    };
  }
}

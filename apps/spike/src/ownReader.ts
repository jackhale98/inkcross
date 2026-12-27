import {
  assignStrokes,
  isWriting,
  NearestSampleRecognizer,
  NEAREST_RULES,
  settle,
  toPagePixels,
  type GridGeometry,
  type InkStroke,
  type LetterSample,
} from '@inkcross/core';

import {toInk, type RawStroke} from './ink';
import {GRID_LETTERS} from './testPage';

interface Score {
  grid: number;
  samples: number;
  letters: number;
  empty: number;
  /** The best guess was right. */
  right: number;
  /** Sure enough to say so, and right or wrong. */
  sureRight: number;
  sureWrong: number;
  msPerLetter: number;
  misses: {expected: string; read: string; confidence: number}[];
}

/**
 * Learns the owner's letters from one grid and reads the next. The reader is given strokes and nothing
 * else. What was asked for is only looked at afterwards, to count the score.
 */
export function tryOwnReader(raw: RawStroke[], grids: GridGeometry[]): {scores: Score[]; ignored: number; assignMs: number} {
  const from = Date.now();
  const writing = raw.filter(s => isWriting({penType: s.penType, layer: s.layer})).map(toInk);
  const right = Math.max(...grids.map(g => g.originX + g.cols * g.cell));
  const bottom = Math.max(...grids.map(g => g.originY + g.rows * g.cell));
  const {strokes} = toPagePixels(writing, {width: Math.max(1404, right), height: Math.max(1872, bottom)});
  const cells = grids.map(g => assignStrokes(strokes, g).cells);
  const assignMs = Date.now() - from;
  const placed = new Set(cells.flatMap(c => [...c.values()].flatMap(list => list.map(s => s.id))));

  const samplesOf = (grid: number): LetterSample[] =>
    [...cells[grid]!].map(([cell, ink]: [number, InkStroke[]]) => ({letter: GRID_LETTERS[grid]![cell]!, strokes: ink}));

  const scores: Score[] = [];
  const known: LetterSample[] = [];
  for (let grid = 1; grid < grids.length; grid++) {
    known.push(...samplesOf(grid - 1));
    // A letter that was never taught cannot be read, so it is not counted.
    const taught = new Set(known.map(s => s.letter));
    const reader = new NearestSampleRecognizer(known);
    const score: Score = {grid: grid + 1, samples: known.length, letters: 0, empty: 0, right: 0, sureRight: 0, sureWrong: 0, msPerLetter: 0, misses: []};
    let spent = 0;
    [...GRID_LETTERS[grid]!].forEach((expected, cell) => {
      const ink = cells[grid]!.get(cell);
      if (!ink) {
        score.empty++;
        return;
      }
      if (!taught.has(expected)) {
        return;
      }
      const began = Date.now();
      const guess = reader.read(ink);
      spent += Date.now() - began;
      const said = settle(guess, NEAREST_RULES);
      const best = guess.candidates[0];
      score.letters++;
      if (best?.letter === expected) {
        score.right++;
      } else {
        score.misses.push({expected, read: best?.letter ?? '', confidence: Math.round((best?.confidence ?? 0) * 100) / 100});
      }
      if (said !== null) {
        if (said === expected) {
          score.sureRight++;
        } else {
          score.sureWrong++;
        }
      }
    });
    score.msPerLetter = score.letters ? Math.round((spent / score.letters) * 10) / 10 : 0;
    scores.push(score);
  }
  return {scores, ignored: strokes.length - placed.size, assignMs};
}

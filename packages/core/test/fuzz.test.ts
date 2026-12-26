import { cleanClue, cleanNotes, FormatError, layoutPuzzle, LayoutError, parsePuzzle, puzzleProblems, textRuns } from '../src';
import { fixture, fixtureNames } from './files';
import { latin1, measure, random } from './helpers';

/** Damages a file in one of the ways real ones get damaged, and some that only an attacker would. */
function damage(file: Uint8Array, rnd: () => number): Uint8Array {
  const at = () => Math.floor(rnd() * file.length);
  const out = Uint8Array.from(file);
  switch (Math.floor(rnd() * 7)) {
    case 0:
      return out.subarray(0, at());
    case 1:
      for (let i = 0, n = 1 + Math.floor(rnd() * 8); i < n; i++) out[at()] = Math.floor(rnd() * 256);
      return out;
    case 2: {
      // The header or the first line, where the sizes and counts are.
      for (let i = 0; i < 3; i++) out[Math.floor(rnd() * Math.min(90, file.length))] = Math.floor(rnd() * 256);
      return out;
    }
    case 3: {
      const from = at();
      return Uint8Array.from([...out.subarray(0, from), ...out.subarray(from + Math.floor(rnd() * 40))]);
    }
    case 4: {
      const from = at();
      return Uint8Array.from([...out.subarray(0, from), ...out.subarray(at(), at()), ...out.subarray(from)]);
    }
    case 5:
      out[at()] = 0;
      return out;
    default: {
      const from = at();
      const junk = Array.from({ length: Math.floor(rnd() * 60) }, () => '<>&;#{}[]",:0123456789"ie/x\u0000ÿ'.charCodeAt(Math.floor(rnd() * 33)));
      return Uint8Array.from([...out.subarray(0, from), ...junk, ...out.subarray(from)]);
    }
  }
}

test('6,000 damaged files give a puzzle or a clear error, quickly', () => {
  const rnd = random(20261226);
  const files = fixtureNames.map(fixture).filter(f => f.length > 0);
  const seen = { opened: 0, refused: 0, printed: 0 };
  let slowest = 0;
  for (let i = 0; i < 6000; i++) {
    const file = damage(files[i % files.length]!, rnd);
    const started = Date.now();
    try {
      const { puzzle } = parsePuzzle(file, { sourceId: 'fuzz' });
      expect(puzzleProblems(puzzle)).toEqual([]);
      seen.opened++;
      if (i % 20 === 0) {
        try {
          layoutPuzzle(puzzle, { width: 1404, height: 1872, measure });
          seen.printed++;
        } catch (e) {
          if (!(e instanceof LayoutError)) throw e;
        }
      }
    } catch (e) {
      if (!(e instanceof FormatError)) throw new Error(`file ${i} from ${fixtureNames[i % files.length]}: ${String((e as Error).stack)}`);
      expect(e.message).toMatch(/^[A-Z0-9].*[.]$/s);
      seen.refused++;
    }
    slowest = Math.max(slowest, Date.now() - started);
  }
  expect(seen.opened).toBeGreaterThan(1000);
  expect(seen.refused).toBeGreaterThan(1000);
  expect(seen.printed).toBeGreaterThan(50);
  expect(slowest).toBeLessThan(2000);
});

test('hostile clue text is cleaned quickly and never yields other markup', () => {
  const rnd = random(7);
  const parts = ['<i>', '</i>', '<I', '<em>', '</em>', '<script>', '</script', '<b>', '&amp;', '&lt;i&gt;', '&#60;', '&#x3c;', '<', '>', '&', '&#0;', '\u202e', '\u0000', ' ', '\n', 'word', 'é', '😀', '<!--', '-->', '"', "'"];
  for (let i = 0; i < 4000; i++) {
    const raw = Array.from({ length: Math.floor(rnd() * 25) }, () => parts[Math.floor(rnd() * parts.length)]).join('');
    const clean = cleanClue(raw);
    // Balanced, never nested, and nothing hidden.
    expect(clean.replace(/<i>[^]*?<\/i>/g, m => (m.slice(3).includes('<i>') ? '!!' : ''))).not.toMatch(/<\/?i>|!!/);
    expect([...clean].filter(c => c < ' ' || c === '\u202e')).toEqual([]);
    expect(textRuns(clean).map(r => r.text).join('')).not.toMatch(/<\/?i>/);
  }
  const started = Date.now();
  for (const bomb of ['<', '&', '<i>', '<script>', '&#', '<!--', ' ']) {
    expect(cleanClue(bomb.repeat(400_000)).length).toBeLessThan(1100);
    expect(cleanNotes(bomb.repeat(400_000)).length).toBeLessThan(5100);
  }
  expect(Date.now() - started).toBeLessThan(2000);
});

test('deeply nested and oversized JSON is refused, not followed', () => {
  const open = (s: string) => parsePuzzle(latin1(s), { sourceId: 'fuzz' });
  expect(() => open('{"a":'.repeat(200_000))).toThrow(FormatError);
  expect(() => open('['.repeat(200_000))).toThrow(FormatError);
  expect(() => open('{"kind":["http://ipuz.org/crossword#1"],"dimensions":{"width":1e9,"height":1e9},"puzzle":[]}')).toThrow(FormatError);
  expect(() => open('{"__proto__":{"kind":["http://ipuz.org/crossword#1"]}}')).toThrow(FormatError);
});

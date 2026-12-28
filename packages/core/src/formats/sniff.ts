import { notesBeforeAnswers, notesGiveAnswers } from '../puzzle/spoilers';
import { latin1Decode } from '../util/bytes';
import { fileInZip } from '../util/unzip';
import { FormatError, MAX_FILE_BYTES, type ParsedPuzzle, type PuzzleOrigin } from './errors';
import { parseIpuz } from './ipuz';
import { findPuzHeader, parsePuz } from './puz';

export type FileKind = 'puz' | 'ipuz' | 'jpz' | 'zip' | 'web-page' | 'empty' | 'unknown';

/** Trusts the bytes, never the file name: many "missing puzzle" answers are web pages with status 200. */
export function sniff(bytes: Uint8Array): FileKind {
  if (bytes.length === 0) return 'empty';
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
  if (zip) return 'zip';
  if (findPuzHeader(bytes) >= 0) return 'puz';
  const head = latin1Decode(bytes.subarray(0, 2048)).replace(/^(ï»¿)?\s+|^ï»¿/, '').toLowerCase();
  if (head.startsWith('<')) {
    if (/<(crossword-compiler|rectangular-puzzle|crossword)[\s>-]/.test(head)) return 'jpz';
    if (/<!doctype html|<html|<head|<body|<title/.test(head)) return 'web-page';
    return 'unknown';
  }
  if (head.startsWith('{') || /^[\w$.]{1,100}\s*\(\s*\{/.test(head)) return 'ipuz';
  return 'unknown';
}

export function parsePuzzle(bytes: Uint8Array, origin: PuzzleOrigin): ParsedPuzzle {
  const parsed = parseAny(sniff(bytes) === 'zip' ? puzzleInZip(bytes) : bytes, origin);
  if (notesGiveAnswers(parsed.puzzle)) {
    parsed.puzzle.notes = notesBeforeAnswers(parsed.puzzle);
    parsed.warnings.push('The notes explain the answers, so that part is left out.');
  }
  return parsed;
}

const JPZ = 'This looks like a .jpz puzzle, which cannot be opened yet. Look for a .puz version.';

/** Some sites pack their puzzle in a .zip. A .jpz is often one too, with nothing in it that we can read. */
function puzzleInZip(zip: Uint8Array): Uint8Array {
  let found: Uint8Array | null;
  try {
    found = fileInZip(zip, name => /\.i?puz$/i.test(name) && !/(^|\/)[._][^/]*$/.test(name), MAX_FILE_BYTES);
  } catch {
    throw new FormatError('damaged', 'This .zip file is damaged. Try downloading it again.');
  }
  if (!found) throw new FormatError('unsupported', JPZ);
  return found;
}

function parseAny(bytes: Uint8Array, origin: PuzzleOrigin): ParsedPuzzle {
  if (bytes.length > MAX_FILE_BYTES) throw new FormatError('too-large', 'This file is larger than 5 MB, which no crossword is.');
  switch (sniff(bytes)) {
    case 'puz':
      return parsePuz(bytes, origin);
    case 'ipuz':
      return parseIpuz(bytes, origin);
    case 'jpz':
    case 'zip':
      throw new FormatError('unsupported', JPZ);
    case 'web-page':
      throw new FormatError('not-a-puzzle', 'This is a web page, not a puzzle. The puzzle may not be published yet.');
    case 'empty':
      throw new FormatError('damaged', 'This file is empty. Try downloading it again.');
    case 'unknown':
      throw new FormatError('not-a-puzzle', 'This is not a crossword file. Use a .puz or .ipuz file.');
  }
}

import {addEntry, base64Decode, dateIn, entryOf, findEntry, FormatError, MAX_FILE_BYTES, parsePuzzle, wasRemoved, type Library} from '@inkcross/core';

import {errorText} from '../host/errors';
import {note, step} from '../host/log';
import {nativeModule, type FoundFile} from '../host/native';
import {PUZZLE_PLACES} from './paths';
import type {Store} from './store';

/** .jpz files are looked for so that we can say why they cannot be opened. */
const ENDINGS = ['.puz', '.ipuz', '.jpz'];
const AT_ONCE = 200;
const SAVE_EVERY = 20;

export interface ImportResult {
  library: Library;
  added: number;
  /** Files holding a puzzle that is in the library already. */
  already: number;
  /** A file for each puzzle that the owner deleted, by the id of the puzzle. They were not added. */
  deleted: Record<string, string>;
  failed: {name: string; reason: string}[];
  /** New files left for the next time. */
  left: number;
  found: number;
}

async function findFiles(): Promise<FoundFile[]> {
  const files = new Map<string, FoundFile>();
  for (const [folder, depth] of PUZZLE_PLACES) {
    const here = await step('look for puzzle files', 30000, () => nativeModule().listFiles(folder, depth, ENDINGS, 5000));
    here.forEach(f => files.set(f.path, f));
  }
  return [...files.values()];
}

export function readPuzzleFile(base64: string, sourceId: string, name: string, addedAt: string) {
  const {puzzle, warnings} = parsePuzzle(base64Decode(base64), {sourceId});
  if (!puzzle.title.trim()) {
    puzzle.title = name.replace(/\.\w+$/, '');
  }
  const day = puzzle.date ?? dateIn(puzzle.title) ?? dateIn(name);
  if (day) {
    puzzle.date = day;
  }
  return {puzzle, warnings, entry: entryOf(puzzle, addedAt)};
}

/**
 * Reads every puzzle file that is new or has changed, or only the files in `again`, which may bring back
 * deleted puzzles. The files themselves are never touched.
 */
export async function importFiles(
  start: Library,
  store: Store,
  now: () => Date,
  progress: (done: number, total: number) => void,
  again: readonly string[] = [],
): Promise<ImportResult> {
  const files = await findFiles();
  const isNew = (f: FoundFile) => {
    const seen = start.seen[f.path];
    return !(seen && seen.size === f.size && seen.modified === f.modified);
  };
  const fresh = files.filter(again.length ? f => again.includes(f.path) : isNew);
  const batch = fresh.slice(0, AT_ONCE);
  const result: ImportResult = {library: start, added: 0, already: 0, deleted: {}, failed: [], left: fresh.length - batch.length, found: files.length};
  let library: Library = {...start, seen: {...start.seen}};
  for (const [i, f] of batch.entries()) {
    progress(i, batch.length);
    try {
      if (f.size > MAX_FILE_BYTES) {
        throw new FormatError('too-large', 'This file is larger than 5 MB, which no crossword is.');
      }
      const base64 = await nativeModule().readFile(f.path, MAX_FILE_BYTES);
      const {puzzle, warnings, entry} = readPuzzleFile(base64, 'file', f.name, now().toISOString());
      if (warnings.length) {
        await note(`a puzzle file was odd: ${warnings.join('; ').slice(0, 300)}`);
      }
      if (findEntry(library, puzzle.id)) {
        result.already++;
      } else if (wasRemoved(library, puzzle.id) && !again.length) {
        result.deleted[puzzle.id] = f.path;
      } else {
        await store.savePuzzle(puzzle);
        library = addEntry(library, entry);
        result.added++;
      }
      library.seen[f.path] = {size: f.size, modified: f.modified};
    } catch (e) {
      const known = e instanceof FormatError;
      if (!known) {
        await note(`a puzzle file could not be read: ${errorText(e).slice(0, 300)}`);
      }
      result.failed.push({name: f.name, reason: known ? e.message : 'The tablet could not read this file.'});
    }
    if (i % SAVE_EVERY === SAVE_EVERY - 1) {
      await store.save(library);
    }
  }
  if (batch.length) {
    await store.save(library);
  }
  return {...result, library};
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What to tell the owner, one line each. */
export function importMessage(r: ImportResult): string[] {
  const lines: string[] = [];
  const deleted = Object.keys(r.deleted).length;
  if (r.added) {
    lines.push(`Added ${count(r.added, 'puzzle')}.${r.left ? ` There are ${r.left} more. Tap Add my files again.` : ''}`);
  } else if (r.found === 0) {
    lines.push('No puzzle files found. Copy .puz or .ipuz files to Document/Crosswords or INBOX.');
  } else if (r.failed.length === 0 && !deleted) {
    lines.push('No new puzzles. Everything in your folders is already here.');
  }
  if (deleted) {
    lines.push(`${count(deleted, 'puzzle')} in your folders ${deleted === 1 ? 'is one' : 'are some'} that you deleted from InkCross.`);
  }
  if (r.failed.length) {
    lines.push(`${count(r.failed.length, 'file')} could not be added:`);
    r.failed.slice(0, 3).forEach(f => lines.push(`${f.name}: ${f.reason}`));
    if (r.failed.length > 3) {
      lines.push(`And ${r.failed.length - 3} more.`);
    }
  }
  return lines;
}

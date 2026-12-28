import {addEntry, base64Decode, dateIn, entryOf, findEntry, FormatError, MAX_FILE_BYTES, parsePuzzle, wasRemoved, type Library} from '@inkcross/core';

import {errorText} from '../host/errors';
import {note, step} from '../host/log';
import {nativeModule, type FoundFile} from '../host/native';
import {cards} from './cards';
import {folderOf, puzzlePlaces} from './paths';
import type {Store} from './store';

/** .jpz files are looked for so that we can say why they cannot be opened. */
const ENDINGS = ['.puz', '.ipuz', '.jpz'];
const AT_ONCE = 200;
const SAVE_EVERY = 20;

/** More new files than this are not added without asking. A card can hold thousands. */
export const MANY_FILES = 30;
/** Folders inside folders. */
const DEPTH = 12;

/** Which of the new files to add. Without any of these: all, unless there are many. */
export interface Which {
  all?: boolean;
  /** Only the files directly in this one. */
  folder?: string;
  /** Exactly these, also if they were read before. Brings back deleted puzzles. */
  again?: readonly string[];
}

/** A folder or a .zip with new puzzle files in it. */
export interface NewFiles {
  folder: string;
  files: number;
}

export interface ImportResult {
  library: Library;
  added: number;
  /** Files holding a puzzle that is in the library already. */
  already: number;
  /** A file for each puzzle that the owner deleted, by the id of the puzzle. They were not added. */
  deleted: Record<string, string>;
  failed: {name: string; reason: string}[];
  /** Files that could not be read some other time, and have not changed. */
  failedBefore: number;
  /** New files left for the next time. */
  left: number;
  /** Where they are, when the owner should choose. Nothing was added yet, or only the folder they chose. */
  choose: NewFiles[];
  found: number;
}

async function findFiles(): Promise<FoundFile[]> {
  const files = new Map<string, FoundFile>();
  for (const folder of puzzlePlaces(await cards())) {
    const here = await step('look for puzzle files', 60000, () => nativeModule().listFiles(folder, DEPTH, ENDINGS, 5000));
    here.forEach(f => files.set(f.path, f));
  }
  return [...files.values()];
}

function byFolder(files: readonly FoundFile[]): NewFiles[] {
  const n = new Map<string, number>();
  files.forEach(f => n.set(folderOf(f.path), (n.get(folderOf(f.path)) ?? 0) + 1));
  return [...n].map(([folder, count]) => ({folder, files: count})).sort((x, y) => (x.folder < y.folder ? -1 : 1));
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

/** Reads puzzle files that are new or have changed. The files themselves are never touched. */
export async function importFiles(
  start: Library,
  store: Store,
  now: () => Date,
  progress: (done: number, total: number) => void,
  {all = false, folder, again}: Which = {},
): Promise<ImportResult> {
  const files = await findFiles();
  const seen = (f: FoundFile) => {
    const known = start.seen[f.path];
    return known && known.size === f.size && known.modified === f.modified ? known : undefined;
  };
  const fresh = files.filter(again ? f => again.includes(f.path) : f => !seen(f));
  const many = fresh.length > MANY_FILES && !all && !again && folder === undefined;
  const wanted = many ? [] : folder === undefined ? fresh : fresh.filter(f => folderOf(f.path) === folder);
  const batch = wanted.slice(0, AT_ONCE);
  const result: ImportResult = {
    library: start,
    added: 0,
    already: 0,
    deleted: {},
    failed: [],
    failedBefore: files.filter(f => seen(f)?.failed).length,
    left: fresh.length - batch.length,
    choose: many || folder !== undefined ? byFolder(fresh.filter(f => !batch.includes(f))) : [],
    found: files.length,
  };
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
      } else if (wasRemoved(library, puzzle.id) && !again) {
        result.deleted[puzzle.id] = f.path;
      } else {
        await store.savePuzzle(puzzle);
        library = addEntry(library, entry);
        result.added++;
      }
      library.seen[f.path] = {size: f.size, modified: f.modified};
    } catch (e) {
      const known = e instanceof FormatError;
      if (known) {
        library.seen[f.path] = {size: f.size, modified: f.modified, failed: true};
      } else {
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
  if (r.choose.length && !r.added && !r.already && !deleted && !r.failed.length) {
    return lines;
  }
  if (r.added) {
    lines.push(`Added ${count(r.added, 'puzzle')}.${r.left && !r.choose.length ? ` There are ${r.left} more. Tap Add my files again.` : ''}`);
  } else if (r.found === 0) {
    lines.push('No puzzle files found. Copy .puz or .ipuz files, or a .zip with them, to any folder of the tablet, such as INBOX.');
  } else if (r.failed.length === 0 && !deleted) {
    lines.push(
      r.failedBefore
        ? `No new puzzles. ${count(r.failedBefore, 'file')} could not be read earlier, and ${r.failedBefore === 1 ? 'has' : 'have'} not changed.`
        : 'No new puzzles. Everything in your folders is already here.',
    );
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

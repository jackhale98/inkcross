import {addEntry, findEntry, LibraryError, patchEntry, readLibrary, readPuzzle, setNote, wasRemoved, type Library, type Puzzle} from '@inkcross/core';

import {errorText} from '../host/errors';
import {note} from '../host/log';
import {nativeModule} from '../host/native';

const MAX_PUZZLE = 5 * 1024 * 1024;
const MAX_INDEX = 20 * 1024 * 1024;

/**
 * One folder holding `library.json` and a file for each puzzle. The library lives in the plugin's own
 * folder, and a copy with the same layout lives in Document/Crosswords/Backup.
 */
class Folder {
  constructor(readonly root: string) {}

  private get index() {
    return `${this.root}/library.json`;
  }
  private puzzleFile(id: string) {
    return `${this.root}/puzzles/${id}.json`;
  }

  /** Null when nothing was ever saved here. Throws a LibraryError when what is here cannot be used. */
  async readIndex(): Promise<Library | null> {
    const [file] = await nativeModule().listFiles(this.root, 0, ['library.json'], 1);
    if (!file) {
      return null;
    }
    if (file.size > MAX_INDEX) {
      throw new LibraryError('damaged', 'The saved library is far too large.');
    }
    return readLibrary((await nativeModule().readText(this.index)) ?? '');
  }
  writeIndex(library: Library): Promise<number> {
    return nativeModule().writeText(this.index, JSON.stringify(library));
  }
  /** Out of the way, but kept. */
  async setIndexAside(): Promise<void> {
    const text = await nativeModule().readText(this.index);
    if (text) {
      await nativeModule().writeText(`${this.root}/library-damaged-${Date.now()}.json`, text);
    }
  }
  async readPuzzle(id: string): Promise<Puzzle | null> {
    const text = await nativeModule().readText(this.puzzleFile(id));
    const puzzle = text === null ? null : readPuzzle(text);
    return puzzle?.id === id ? puzzle : null;
  }
  writePuzzle(puzzle: Puzzle): Promise<number> {
    return nativeModule().writeText(this.puzzleFile(puzzle.id), JSON.stringify(puzzle));
  }
  /** Leaves an empty file, because nothing in InkCross can delete one. */
  async emptyPuzzle(id: string): Promise<void> {
    if (await nativeModule().exists(this.puzzleFile(id))) {
      await nativeModule().writeText(this.puzzleFile(id), '');
    }
  }
  /** Ids of the puzzles here, leaving out deleted ones and files too large to be one. */
  async puzzleIds(): Promise<Set<string>> {
    const files = await nativeModule().listFiles(`${this.root}/puzzles`, 0, ['.json'], 100000);
    return new Set(files.filter(f => f.size > 0 && f.size <= MAX_PUZZLE).map(f => f.name.slice(0, -'.json'.length)));
  }
}

export class Store {
  private readonly main: Folder;
  private readonly copy: Folder;
  /** Puzzles known to be in the copy. Null until the copy has been looked at. */
  private copied: Set<string> | null = null;
  /** The copy belongs to a newer InkCross, so it is left alone. */
  private blocked = false;

  constructor(privateDir: string, copyDir: string) {
    this.main = new Folder(`${privateDir}/library`);
    this.copy = new Folder(copyDir);
  }

  /** Null when there is no library yet. A damaged one is set aside, and counts as none. */
  async load(): Promise<Library | null> {
    try {
      return await this.main.readIndex();
    } catch (e) {
      if (!(e instanceof LibraryError) || e.code === 'newer') {
        throw e;
      }
      await note(`the library was damaged: ${e.message}`);
      await this.main.setIndexAside();
      return null;
    }
  }

  save(library: Library): Promise<number> {
    return this.main.writeIndex(library);
  }
  savePuzzle(puzzle: Puzzle): Promise<number> {
    return this.main.writePuzzle(puzzle);
  }
  readPuzzle(id: string): Promise<Puzzle | null> {
    return this.main.readPuzzle(id);
  }

  /**
   * Adds whatever the copy holds and the library does not, such as everything after a fresh install.
   * A library knows what was deleted from it, so whatever else is missing here was lost here.
   */
  async mergeCopy(library: Library): Promise<{library: Library; back: number}> {
    if (this.copied) {
      return {library, back: 0};
    }
    let from: Library | null = null;
    try {
      from = await this.copy.readIndex();
    } catch (e) {
      await note(`the copy cannot be used: ${errorText(e)}`);
      this.blocked = e instanceof LibraryError && e.code === 'newer';
      if (!this.blocked) {
        await this.copy.setIndexAside();
      }
    }
    const there = await this.copy.puzzleIds();
    let merged = library;
    let back = 0;
    const gone = (from?.removed ?? []).filter(id => !findEntry(library, id) && !wasRemoved(library, id));
    if (gone.length) {
      merged = {...merged, removed: [...merged.removed, ...gone]};
    }
    for (const entry of from?.entries ?? []) {
      const here = findEntry(merged, entry.id);
      if (here) {
        if (entry.note && !here.note) {
          merged = setNote(merged, entry.id, entry.note);
        }
        if (entry.tags && !here.tags) {
          merged = patchEntry(merged, entry.id, {tags: entry.tags});
        }
        continue;
      }
      const puzzle = !wasRemoved(merged, entry.id) && there.has(entry.id) ? await this.copy.readPuzzle(entry.id) : null;
      if (puzzle) {
        await this.main.writePuzzle(puzzle);
        merged = addEntry(merged, entry);
        back++;
      }
    }
    if (merged !== library) {
      await this.save(merged);
    }
    this.copied = there;
    return {library: merged, back};
  }

  /** Frees the room of a deleted puzzle. The library has to be saved without it first. */
  async forget(id: string): Promise<void> {
    await this.main.emptyPuzzle(id);
    if (this.copied?.delete(id)) {
      await this.copy.emptyPuzzle(id);
    }
  }

  /** Brings the copy up to date. Only after `mergeCopy`, so that it can never forget a puzzle. */
  async writeCopy(library: Library): Promise<number> {
    if (this.blocked) {
      throw new Error('The copy was made by a newer version of InkCross. Install the newest version.');
    }
    if (!this.copied) {
      throw new Error('The copy has not been read yet.');
    }
    for (const {id} of library.entries) {
      if (this.copied.has(id)) {
        continue;
      }
      const puzzle = await this.main.readPuzzle(id);
      if (puzzle) {
        await this.copy.writePuzzle(puzzle);
        this.copied.add(id);
      }
    }
    // Last, so that the list never names a puzzle that is not there yet.
    await this.copy.writeIndex(library);
    return library.entries.length;
  }
}

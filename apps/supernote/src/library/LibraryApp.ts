import {
  addEntry,
  tidyTags,
  codeInName,
  defaultSettings,
  emptyLibrary,
  entryOf,
  findEntry,
  LayoutError,
  noteCode,
  noteName,
  patchEntry,
  samplesFor,
  setNote,
  SourceError,
  type LetterSample,
  type Library,
  type LibraryEntry,
  type NoteRef,
  type Puzzle,
  type Release,
  type Settings,
} from '@inkcross/core';

import {errorText} from '../host/errors';
import {note, openLog, readLog, step, stoppedDuring} from '../host/log';
import {nativeModule, type FoundFile} from '../host/native';
import type {NoteHost} from '../host/NoteHost';
import {Downloads, NEEDS_INTERNET} from './Downloads';
import {importFiles, importMessage, readPuzzleFile} from './importer';
import {Letters} from './letters';
import {COPY, isIn, NOTES, notesIn, REPORT, shown} from './paths';
import {Preferences} from './Preferences';
import {freeNote, Printer, SmallSquares} from './printer';
import {SAMPLES} from './samples';
import {Store} from './store';
import {Updates} from './Updates';

export type OpenResult =
  /** The note is open and the plugin's view is closed. */
  | {kind: 'opened'}
  | {kind: 'lost-note'}
  | {kind: 'small-squares'; squareMm: number}
  | {kind: 'trouble'; lines: string[]};

export interface OpenChoices {
  /** Print it again although its note is gone. */
  again?: boolean;
  smallIsFine?: boolean;
}

const NEEDS_FILES = 'InkCross needs to read and write files to do this. Try again, and choose Always allow.';

/** Everything the screens can do. Holds no screen state, and never deletes a note or a puzzle file. */
export class LibraryApp {
  library: Library = emptyLibrary();
  private store: Store | null = null;
  private printer: Printer | null = null;
  private hand: Letters | null = null;
  private net: Downloads | null = null;
  private prefs: Preferences | null = null;
  readonly updates: Updates;
  private dir = '';
  /** Set by the screen that is showing, to hear of changes it did not ask for. */
  changed: () => void = () => undefined;

  /** `version` ends in the number of the build, as in "0.1.0-5". */
  constructor(private readonly host: NoteHost, readonly version: string, private readonly now: () => Date = () => new Date()) {
    this.updates = new Updates(Number(version.slice(version.lastIndexOf('-') + 1)));
  }

  private last: Promise<unknown> = Promise.resolve();

  /**
   * The tablet can make the screens again while a print is running, and the new ones know nothing of it.
   * So everything waits its turn here, and not only on the screen.
   */
  inTurn<T>(run: () => Promise<T>): Promise<T> {
    const next = this.last.then(run);
    this.last = next.catch(() => undefined);
    return next;
  }

  /** Returns what the owner should know, if anything. */
  start = (): Promise<string[]> => this.inTurn(() => this.startNow());
  addPuzzles = (progress: (done: number, total: number) => void = () => undefined): Promise<string[]> => this.inTurn(() => this.addNow(progress));
  addSamples = (): Promise<string[]> => this.inTurn(() => this.addSamplesNow());
  /** Opens the puzzle's note, printing it first if there is none. */
  open = (id: string, choices: OpenChoices = {}): Promise<OpenResult> => this.inTurn(() => this.openNow(id, choices));
  openSheet = (): Promise<OpenResult> => this.inTurn(() => this.openSheetNow());
  forgetLetters = (): Promise<string[]> => this.inTurn(() => this.forgetLettersNow());
  /** After a check, when nobody is waiting. */
  backUp = (): Promise<void> => this.inTurn(async () => ((await this.mayUseFiles()) ? this.bringBack().then(() => this.copyQuietly()) : undefined));
  /** One downloaded puzzle. False if it is here already. Only this waits its turn, so a slow site never holds up Check. */
  keep = (puzzle: Puzzle): Promise<boolean> => this.inTurn(() => this.keepNow(puzzle));
  /** Difficulties and the owner's own tags for one puzzle. The copy follows with the next `backUp`. */
  setTags = (id: string, tags: string[]): Promise<void> => this.inTurn(() => this.patch(id, {tags: tidyTags(tags)}));
  choose = (change: Partial<Settings>): Promise<void> => this.inTurn(async () => this.prefs?.set(change));
  /** Brings the notes made earlier to the folder for new ones. */
  moveNotes = (): Promise<string[]> => this.inTurn(() => this.moveNotesNow());
  /** Puts a newer version where the tablet's settings find it. */
  fetchUpdate = (release: Release): Promise<{path: string} | {lines: string[]}> => this.inTurn(() => this.fetchUpdateNow(release));
  /** On request, so this one says how it went. */
  writeCopy = (): Promise<string[]> => this.inTurn(() => this.writeCopyNow());
  /** For sending back when something goes wrong. Holds no titles, no note names and no handwriting. */
  writeReport = (): Promise<string[]> => this.inTurn(() => this.writeReportNow());

  private async startNow(): Promise<string[]> {
    if (this.store) {
      return [];
    }
    nativeModule();
    this.dir = await this.host.privateDir();
    await openLog(this.dir, this.version);
    const store = new Store(this.dir, COPY);
    const saved = await store.load();
    this.library = saved ?? emptyLibrary();
    const prefs = new Preferences(`${this.dir}/library`, COPY);
    await prefs.load();
    this.prefs = prefs;
    this.printer = new Printer(this.host, this.dir, () => prefs.settings.folder);
    const hand = new Letters(`${this.dir}/library`, COPY);
    await hand.load();
    this.hand = hand;
    const net = new Downloads(
      {keep: this.keep, backUp: this.backUp, askToUseInternet: () => this.host.askToUseInternet(), now: this.now},
      `${this.dir}/library`,
      COPY,
    );
    await net.load();
    this.net = net;
    this.store = store;
    const lines: string[] = [];
    if (await this.host.mayUseFiles().catch(() => false)) {
      lines.push(...(await this.bringBack()));
    }
    const steps = stoppedDuring();
    if (steps.length) {
      lines.push(`Last time the tablet closed InkCross while it was busy (${steps.join(', ')}). If that happens again, tap More and save a report.`);
    }
    return lines;
  }

  private parts(): {store: Store; printer: Printer} {
    if (!this.store || !this.printer) {
      throw new Error('InkCross has not finished starting.');
    }
    return {store: this.store, printer: this.printer};
  }

  get letters(): Letters {
    if (!this.hand) {
      throw new Error('InkCross has not finished starting.');
    }
    return this.hand;
  }
  get downloads(): Downloads {
    if (!this.net) {
      throw new Error('InkCross has not finished starting.');
    }
    return this.net;
  }
  get settings(): Settings {
    return this.prefs?.settings ?? defaultSettings();
  }
  /** What the owner calls the place a puzzle came from. */
  sourceName(id: string): string {
    const known: Record<string, string> = {file: 'My files', sample: 'Samples', link: 'Typed addresses'};
    return known[id] ?? this.downloads.views.find(v => v.id === id)?.name ?? 'Removed sites';
  }
  samples = (): LetterSample[] => samplesFor(this.letters.known);
  mayUseFiles = (): Promise<boolean> => this.host.mayUseFiles().catch(() => false);

  // What Check needs. It holds the turn while it uses these.
  puzzle = (id: string): Promise<Puzzle | null> => this.parts().store.readPuzzle(id);
  async patch(id: string, change: Partial<LibraryEntry>): Promise<void> {
    this.library = patchEntry(this.library, id, change);
    await this.parts().store.save(this.library);
  }
  /** Where the squares are in a note that lost its record. */
  async findGrid(entry: LibraryEntry, path: string): Promise<NoteRef['print']> {
    const puzzle = await this.puzzle(entry.id);
    const print = puzzle ? await this.parts().printer.findGrid(puzzle, path) : undefined;
    if (print) {
      const at = this.now().toISOString();
      await this.patch(entry.id, {note: {printedAt: at, openedAt: at, ...entry.note, path, print}});
    }
    return print;
  }

  private async openSheetNow(): Promise<OpenResult> {
    const {printer} = this.parts();
    if (!(await this.host.askToUseFiles())) {
      return {kind: 'trouble', lines: [NEEDS_FILES]};
    }
    let {sheet} = this.letters;
    let printed = false;
    try {
      await printer.settle().catch(e => note(`an unfinished note is in the way: ${errorText(e)}`));
      if (sheet && !(await nativeModule().exists(sheet.path))) {
        const {code} = sheet;
        const files = await step('look for the sheet', 30000, () => nativeModule().listFiles(NOTES, 10, ['.note'], 50000));
        const found = files.find(f => f.name.includes(code));
        sheet = found && {...sheet, path: found.path};
      }
      if (!sheet) {
        sheet = await printer.printSheet(`abc-${this.now().getTime().toString(36)}`);
        printed = true;
      }
      await this.letters.setSheet(sheet);
    } catch (e) {
      return {kind: 'trouble', lines: ['The letter sheet could not be made.', errorText(e)]};
    }
    return this.show(sheet.path, printed);
  }

  private async show(path: string, justMade: boolean): Promise<OpenResult> {
    try {
      await this.host.openNote(path, 0, justMade);
      return {kind: 'opened'};
    } catch (e) {
      return {kind: 'trouble', lines: ['The tablet would not open the note. Open it yourself:', shown(path), errorText(e)]};
    }
  }

  private async forgetLettersNow(): Promise<string[]> {
    if (!(await this.host.askToUseFiles())) {
      return [NEEDS_FILES];
    }
    try {
      await this.letters.forget();
      return ['InkCross forgot your letters.'];
    } catch (e) {
      return ['The letters could not be removed everywhere.', errorText(e)];
    }
  }

  /** What an earlier install left in Document/Crosswords/Backup. Needs permission, so it may run late. */
  private async bringBack(): Promise<string[]> {
    try {
      await this.prefs!.merge();
      await this.letters.merge();
      await this.downloads.merge();
      const {library, back} = await this.parts().store.mergeCopy(this.library);
      this.library = library;
      return back ? [`Brought back ${back === 1 ? '1 puzzle' : `${back} puzzles`} from the copy in ${shown(COPY)}.`] : [];
    } catch (e) {
      await note(`bringing back the copy failed: ${errorText(e)}`);
      return [];
    }
  }

  /** The copy is a convenience, so trouble with it is logged and never stops anything. */
  private async copyQuietly(): Promise<void> {
    await this.parts()
      .store.writeCopy(this.library)
      .then(() => this.letters.writeCopy())
      .then(() => this.downloads.writeCopy())
      .then(() => this.prefs!.writeCopy())
      .catch(e => note(`the copy could not be written: ${errorText(e)}`));
  }

  private async addNow(progress: (done: number, total: number) => void): Promise<string[]> {
    const {store} = this.parts();
    if (!(await this.host.askToUseFiles())) {
      return [NEEDS_FILES];
    }
    const back = await this.bringBack();
    const result = await importFiles(this.library, store, this.now, progress);
    this.library = result.library;
    if (result.added) {
      await this.copyQuietly();
    }
    return [...back, ...importMessage(result)];
  }

  private async keepNow(puzzle: Puzzle): Promise<boolean> {
    if (findEntry(this.library, puzzle.id)) {
      return false;
    }
    const {store} = this.parts();
    // The puzzle first, so that the list never names one that is not there.
    await store.savePuzzle(puzzle);
    this.library = addEntry(this.library, entryOf(puzzle, this.now().toISOString()));
    await store.save(this.library);
    return true;
  }

  private async addSamplesNow(): Promise<string[]> {
    const {store} = this.parts();
    for (const base64 of SAMPLES) {
      const {puzzle, entry} = readPuzzleFile(base64, 'sample', 'Sample', this.now().toISOString());
      await store.savePuzzle(puzzle);
      this.library = addEntry(this.library, entry);
    }
    await store.save(this.library);
    return [];
  }

  /** Notes can be moved and renamed. The code in the name still gives them away. */
  private async findNote(code: string): Promise<string | undefined> {
    const files = await step('look for the note', 30000, () => nativeModule().listFiles(NOTES, 10, ['.note'], 50000));
    return files.filter(f => codeInName(f.name) === code).sort((a, b) => b.modified - a.modified)[0]?.path;
  }

  private async openNow(id: string, choices: OpenChoices): Promise<OpenResult> {
    const {store, printer} = this.parts();
    if (!(await this.host.askToUseFiles())) {
      return {kind: 'trouble', lines: [NEEDS_FILES]};
    }
    await this.bringBack();
    const entry = findEntry(this.library, id);
    if (!entry) {
      return {kind: 'trouble', lines: ['This puzzle is no longer in the library.']};
    }
    const now = this.now().toISOString();
    let ref: NoteRef | undefined;
    let printed = false;
    try {
      await printer.settle().catch(e => note(`an unfinished note is in the way: ${errorText(e)}`));
      if (entry.note && (await nativeModule().exists(entry.note.path))) {
        ref = entry.note;
      } else {
        const code = (entry.note && codeInName(entry.note.path)) ?? noteCode(this.library, id);
        const path = await this.findNote(code);
        if (path) {
          ref = entry.note ? {...entry.note, path} : {path, printedAt: now, openedAt: now};
        } else if (entry.note && !choices.again) {
          return {kind: 'lost-note'};
        }
      }
      if (!ref) {
        const puzzle = await store.readPuzzle(id);
        if (!puzzle) {
          return {kind: 'trouble', lines: ['The saved puzzle is damaged. Add its file again.']};
        }
        const code = noteCode(this.library, id);
        ref = {...(await printer.print(puzzle, noteName(entry, code), code, choices.smallIsFine === true)), printedAt: now, openedAt: now};
        printed = true;
      }
      // Saved before the note opens, because the tablet may end the plugin then.
      this.library = setNote(this.library, id, {...ref, openedAt: now});
      await store.save(this.library);
      if (printed) {
        await this.copyQuietly();
      }
    } catch (e) {
      if (e instanceof SmallSquares) {
        return {kind: 'small-squares', squareMm: e.squareMm};
      }
      if (e instanceof LayoutError) {
        return {kind: 'trouble', lines: [e.message]};
      }
      return {kind: 'trouble', lines: ['The note could not be made.', errorText(e)]};
    }
    return this.show(ref.path, printed);
  }

  private async writeCopyNow(): Promise<string[]> {
    if (!(await this.host.askToUseFiles())) {
      return [NEEDS_FILES];
    }
    await this.bringBack();
    try {
      const n = await this.parts().store.writeCopy(this.library);
      await this.letters.writeCopy();
      await this.downloads.writeCopy();
      await this.prefs!.writeCopy();
      return [`Copied ${n === 1 ? '1 puzzle' : `${n} puzzles`} to ${shown(COPY)}.`];
    } catch (e) {
      return ['The copy could not be written.', errorText(e)];
    }
  }

  private async writeReportNow(): Promise<string[]> {
    if (!(await this.host.askToUseFiles())) {
      return [NEEDS_FILES];
    }
    try {
      const device = await nativeModule().deviceInfo();
      const started = this.library.entries.filter(e => e.note).length;
      // Which sources are on and how they did. An address of the owner's own stays out.
      const sources = this.downloads.views.map(({id, on, status}) => ({id, on, ok: status?.ok}));
      const head = {version: this.version, at: this.now().toISOString(), puzzles: this.library.entries.length, started, sources, device};
      await nativeModule().writeText(REPORT, `${JSON.stringify(head, null, 2)}\n\n${await readLog()}`);
      return ['Saved the report. Send back this file:', shown(REPORT)];
    } catch (e) {
      return ['The report could not be saved.', errorText(e)];
    }
  }

  /** The folders in a folder inside Note, or what stopped us from looking. */
  folders = async (folder: string): Promise<{names: string[]} | {problem: string}> => {
    if (!(await this.host.askToUseFiles())) {
      return {problem: NEEDS_FILES};
    }
    try {
      return {names: await step('look for folders', 10000, () => nativeModule().listFolders(notesIn(folder), 500))};
    } catch (e) {
      return {problem: errorText(e)};
    }
  };

  /** How many of our notes are somewhere else than new ones, as far as we know. */
  get strays(): number {
    const paths = [...this.library.entries.map(e => e.note?.path), this.letters.sheet?.path];
    return paths.filter(p => p && !isIn(p, this.settings.folder)).length;
  }

  private async moveNotesNow(): Promise<string[]> {
    if (!(await this.host.askToUseFiles())) {
      return [NEEDS_FILES];
    }
    const {folder} = this.settings;
    let open: string | null;
    let files: FoundFile[];
    try {
      open = await this.host.noteOpenNow();
      files = await step('look for the notes', 30000, () => nativeModule().listFiles(NOTES, 10, ['.note'], 50000));
    } catch (e) {
      return ['InkCross could not tell which note is open, so it moved nothing.', errorText(e)];
    }
    const count = {moved: 0, open: 0, failed: 0};
    const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

    /** Returns where the note is afterwards. */
    const bring = async (known: string, code: string): Promise<string> => {
      const here = files.find(f => f.path === known) ?? files.filter(f => f.name.includes(code)).sort((a, b) => b.modified - a.modified)[0];
      if (!here) {
        // Gone from the tablet. Opening the puzzle asks what to do about that.
        return `${notesIn(folder)}/${nameOf(known)}`;
      }
      if (isIn(here.path, folder)) {
        return here.path;
      }
      if (open && (open === here.path || nameOf(open) === here.name)) {
        // The tablet may still save it, and that would go to the old place.
        count.open++;
        return here.path;
      }
      try {
        const to = await freeNote(folder, here.name.replace(/\.note$/i, ''));
        await this.host.moveNote(here.path, to);
        count.moved++;
        return to;
      } catch (e) {
        await note(`a note could not be moved: ${errorText(e)}`);
        count.failed++;
        return here.path;
      }
    };

    for (const {id, note: ref} of this.library.entries) {
      if (ref) {
        const path = await bring(ref.path, codeInName(ref.path) ?? noteCode(this.library, id));
        if (path !== ref.path) {
          // At once, although the code in the name would also lead back to it.
          await this.patch(id, {note: {...ref, path}});
        }
      }
    }
    const {sheet} = this.letters;
    if (sheet) {
      const path = await bring(sheet.path, sheet.code);
      if (path !== sheet.path) {
        await this.letters.setSheet({...sheet, path});
      }
    }
    if (count.moved) {
      await this.copyQuietly();
    }
    const notes = (n: number) => (n === 1 ? '1 note' : `${n} notes`);
    const lines = count.moved ? [`Moved ${notes(count.moved)} to ${shown(notesIn(folder))}.`] : [];
    if (count.open) {
      lines.push('The note that is open right now stayed where it was. Open another note, then tap InkCross, More and Move notes.');
    }
    if (count.failed) {
      lines.push(`${notes(count.failed)} could not be moved. Nothing in ${count.failed === 1 ? 'it' : 'them'} has changed.`);
    }
    return lines.length ? lines : ['All your notes are there already.'];
  }

  /** Asks GitHub. `newer` is null when this is the newest build. */
  async lookForUpdate(): Promise<{newer: Release | null} | {problem: string}> {
    if (!(await this.host.askToUseInternet())) {
      return {problem: NEEDS_INTERNET};
    }
    try {
      return {newer: await this.updates.look()};
    } catch (e) {
      return {problem: e instanceof SourceError ? e.message : errorText(e)};
    }
  }

  private async fetchUpdateNow(release: Release): Promise<{path: string} | {lines: string[]}> {
    if (!(await this.host.askToUseFiles())) {
      return {lines: [NEEDS_FILES]};
    }
    // Nobody has promised that the plugin's own folder outlives an update.
    await this.bringBack();
    await this.copyQuietly();
    try {
      return {path: await this.updates.fetch(release)};
    } catch (e) {
      return {lines: [e instanceof SourceError ? e.message : errorText(e)]};
    }
  }

  close(): Promise<void> {
    return this.host.close();
  }
}

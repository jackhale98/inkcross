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
  removeEntry,
  samplesFor,
  setNote,
  SourceError,
  wasRemoved,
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
import {nativeModule, type Card, type FoundFile} from '../host/native';
import type {NoteHost} from '../host/NoteHost';
import {cards, isOut} from './cards';
import {Downloads, NEEDS_INTERNET} from './Downloads';
import {importFiles, importMessage, pickedMessage, readPuzzleFile, type NewFiles, type Which} from './importer';
import {Letters} from './letters';
import {cardOf, COPY, folderOf, INBOX, isIn, notesIn, REPORT, rootOf, shown, type Place} from './paths';
import {lookIn, type Shelf} from './picker';
import {Preferences} from './Preferences';
import {freeNote, Printer, SmallSquares} from './printer';
import {SAMPLES} from './samples';
import {Store} from './store';
import {Updates} from './Updates';

export type OpenResult =
  /** The note is open and the plugin's view is closed. */
  | {kind: 'opened'}
  /** `out` when its note is on an SD card that is not in the tablet. */
  | {kind: 'lost-note'; out?: true}
  | {kind: 'small-squares'; squareMm: number}
  | {kind: 'trouble'; lines: string[]};

export interface OpenChoices {
  /** Print it again although its note is gone. */
  again?: boolean;
  smallIsFine?: boolean;
}

/** `n` of something, in words. */
const some = (n: number, one: string) => (n === 1 ? `1 ${one}` : `${n} ${one}s`);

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
  /** Files with puzzles that the owner deleted, from the last time that files were added. For `addDeleted`. */
  deletedFiles: FoundFile[] = [];
  /** Where the last `addPuzzles` found more than it adds without asking. */
  newFiles: NewFiles[] = [];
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
  /** Of many new files it adds none, and leaves the choice in `newFiles`. */
  addPuzzles = (progress: (done: number, total: number) => void = () => undefined, which: Which = {}): Promise<string[]> => this.inTurn(() => this.addNow(progress, which));
  /** The owner wants the puzzles in `deletedFiles` after all. */
  addDeleted = (progress: (done: number, total: number) => void = () => undefined): Promise<string[]> => this.inTurn(() => this.addNow(progress, {these: this.deletedFiles, deletedToo: true}));
  /** What is in a folder or a .zip, for choosing. Without a path: where the owner chose the last time. No shelf when files may not be read. */
  look = (path?: string): Promise<{lines: string[]; shelf?: Shelf}> => this.inTurn(() => this.lookNow(path));
  /** Files that the owner picked there. `deletedToo` when they picked this very one. */
  addPicked = (these: readonly FoundFile[], deletedToo: boolean, progress: (done: number, total: number) => void = () => undefined): Promise<string[]> =>
    this.inTurn(() => this.addPickedNow(these, deletedToo, progress));
  addSamples = (): Promise<string[]> => this.inTurn(() => this.addSamplesNow());
  /** Opens the puzzle's note, printing it first if there is none. */
  open = (id: string, choices: OpenChoices = {}): Promise<OpenResult> => this.inTurn(() => this.openNow(id, choices));
  openSheet = (): Promise<OpenResult> => this.inTurn(() => this.openSheetNow());
  forgetLetters = (): Promise<string[]> => this.inTurn(() => this.forgetLettersNow());
  /** After a check, when nobody is waiting. */
  backUp = (): Promise<void> => this.inTurn(() => this.backUpNow());
  /** One downloaded puzzle. False if it is here already, or if the owner deleted it and did not ask for this one. Only this waits its turn, so a slow site never holds up Check. */
  keep = (puzzle: Puzzle, asked = false): Promise<boolean> => this.inTurn(() => this.keepNow(puzzle, asked));
  /** Difficulties and the owner's own tags for one puzzle. The copy follows with the next `backUp`. */
  setTags = (id: string, tags: string[]): Promise<void> => this.inTurn(() => this.patch(id, {tags: tidyTags(tags)}));
  /** Out of the list, or back into it. */
  archive = (ids: string[], archived: boolean): Promise<string[]> => this.inTurn(() => this.archiveNow(ids, archived));
  /** Takes puzzles out of InkCross for good. Their notes stay where they are. */
  remove = (ids: string[]): Promise<string[]> => this.inTurn(() => this.removeNow(ids));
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
    this.printer = new Printer(this.host, this.dir, () => prefs.settings);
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
        if (await isOut(sheet.path)) {
          return {kind: 'trouble', lines: ['Your letter sheet is on an SD card that is not in the tablet. Put it back and try again.']};
        }
        const path = await this.findNote(name => name.includes(code), true);
        sheet = path === undefined ? undefined : {...sheet, path};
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
      return back ? [`Brought back ${some(back, 'puzzle')} from the copy in ${shown(COPY)}.`] : [];
    } catch (e) {
      await note(`bringing back the copy failed: ${errorText(e)}`);
      return [];
    }
  }

  private async backUpNow(): Promise<void> {
    if (await this.mayUseFiles()) {
      await this.bringBack();
      await this.copyQuietly();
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

  private async addNow(progress: (done: number, total: number) => void, which: Which): Promise<string[]> {
    this.newFiles = [];
    const {store} = this.parts();
    if (!(await this.host.askToUseFiles())) {
      return [NEEDS_FILES];
    }
    const back = await this.bringBack();
    const result = await importFiles(this.library, store, this.now, progress, which);
    this.library = result.library;
    this.deletedFiles = Object.values(result.deleted);
    this.newFiles = result.choose;
    if (result.added) {
      await this.copyQuietly();
    }
    return [...back, ...(which.these ? pickedMessage : importMessage)(result)];
  }

  private async lookNow(path?: string): Promise<{lines: string[]; shelf?: Shelf}> {
    if (!(await this.host.askToUseFiles())) {
      return {lines: [NEEDS_FILES]};
    }
    if (path !== undefined) {
      return {lines: [], shelf: await lookIn([path])};
    }
    const lines = await this.bringBack();
    return {lines, shelf: await lookIn([this.settings.from, INBOX])};
  }

  private async addPickedNow(these: readonly FoundFile[], deletedToo: boolean, progress: (done: number, total: number) => void): Promise<string[]> {
    const from = these[0] && folderOf(these[0].path);
    if (from && from !== this.settings.from) {
      await this.prefs?.set({from});
    }
    return this.addNow(progress, {these, deletedToo});
  }

  private async keepNow(puzzle: Puzzle, asked: boolean): Promise<boolean> {
    const here = findEntry(this.library, puzzle.id);
    if (here?.archived && asked) {
      await this.patch(puzzle.id, {archived: undefined});
      return true;
    }
    if (here || (!asked && wasRemoved(this.library, puzzle.id))) {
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

  /** Tells the list how it went, and brings the copy up to date. */
  private async archiveNow(ids: string[], archived: boolean): Promise<string[]> {
    const which = this.library.entries.filter(e => ids.includes(e.id));
    this.library = ids.reduce((library, id) => patchEntry(library, id, {archived: archived || undefined}), this.library);
    await this.parts().store.save(this.library);
    await this.backUpNow();
    const what = which.length === 1 ? `“${which[0]!.title}”` : some(which.length, 'puzzle');
    return archived
      ? [`Archived ${what}. To see ${which.length === 1 ? 'it' : 'them'} again, tap Filter and then Archived.`]
      : [`${what} ${which.length === 1 ? 'is' : 'are'} back in the list.`];
  }

  private async removeNow(ids: string[]): Promise<string[]> {
    const {store} = this.parts();
    const which = this.library.entries.filter(e => ids.includes(e.id));
    // Before anything else, so that the copy cannot bring one back.
    this.library = ids.reduce(removeEntry, this.library);
    await store.save(this.library);
    await this.backUpNow();
    for (const {id} of which) {
      await store.forget(id).catch(e => note(`a deleted puzzle still takes up room: ${errorText(e)}`));
    }
    const left: string[] = [];
    for (const {note: ref} of which) {
      if (ref && (await nativeModule().exists(ref.path).catch(() => false))) {
        left.push(ref.path);
      }
    }
    const lines = [which.length === 1 ? `Deleted “${which[0]!.title}”.` : `Deleted ${some(which.length, 'puzzle')}.`];
    if (left.length === 1) {
      lines.push('Its note is still there, with everything you wrote. If you do not need it, delete it in the tablet’s own file list:', shown(left[0]!));
    } else if (left.length) {
      lines.push(`${left.length} of them have a note, and those are still there. If you do not need them, delete them in the tablet’s own file list.`);
    }
    return lines;
  }

  /**
   * Notes can be moved and renamed. The code in the name still gives them away. A card can hold thousands of
   * files, so `cardsToo` is only for a note that was there once.
   */
  private async findNote(fits: (name: string) => boolean, cardsToo: boolean): Promise<string | undefined> {
    const places = [undefined, ...(cardsToo ? (await cards()).map(c => c.id) : [])];
    for (const card of places) {
      const files = await step('look for the note', 30000, () => nativeModule().listFiles(rootOf(card), 10, ['.note'], 50000));
      const [newest] = files.filter(f => fits(f.name)).sort((a, b) => b.modified - a.modified);
      if (newest) {
        return newest.path;
      }
    }
    return undefined;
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
        const path = await this.findNote(name => codeInName(name) === code, !!entry.note || !!this.settings.card);
        if (path) {
          ref = entry.note ? {...entry.note, path} : {path, printedAt: now, openedAt: now};
        } else if (entry.note && !choices.again) {
          return (await isOut(entry.note.path)) ? {kind: 'lost-note', out: true} : {kind: 'lost-note'};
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
      return [`Copied ${some(n, 'puzzle')} to ${shown(COPY)}.`];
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
      const {entries, removed} = this.library;
      const started = entries.filter(e => e.note).length;
      const archived = entries.filter(e => e.archived).length;
      // How many, and neither their names nor their numbers.
      const onCards = {inTablet: (await cards()).length, used: !!this.settings.card, notes: entries.filter(e => e.note && cardOf(e.note.path)).length};
      // Which sources are on and how they did. An address of the owner's own stays out.
      const sources = this.downloads.views.map(({id, on, status}) => ({id, on, ok: status?.ok}));
      const head = {version: this.version, at: this.now().toISOString(), puzzles: entries.length, started, archived, deleted: removed.length, onCards, sources, device};
      await nativeModule().writeText(REPORT, `${JSON.stringify(head, null, 2)}\n\n${await readLog()}`);
      return ['Saved the report. Send back this file:', shown(REPORT)];
    } catch (e) {
      return ['The report could not be saved.', errorText(e)];
    }
  }

  /** The SD cards and USB drives that notes can go to. */
  cards = (): Promise<Card[]> => cards();

  /** The folders in a folder, or what stopped us from looking. */
  folders = async (place: Place): Promise<{names: string[]} | {problem: string}> => {
    if (!(await this.host.askToUseFiles())) {
      return {problem: NEEDS_FILES};
    }
    try {
      if (await isOut(notesIn(place))) {
        return {problem: 'This SD card is not in the tablet.'};
      }
      return {names: await step('look for folders', 10000, () => nativeModule().listFolders(notesIn(place), 500))};
    } catch (e) {
      return {problem: errorText(e)};
    }
  };

  private get notePaths(): string[] {
    return [...this.library.entries.map(e => e.note?.path), this.letters.sheet?.path].flatMap(p => p ?? []);
  }
  /** How many of our notes `moveNotes` could bring to where new ones go, as far as we know. */
  get strays(): number {
    return this.notePaths.filter(p => cardOf(p) === this.settings.card && !isIn(p, this.settings)).length;
  }
  /** How many are on the tablet while new ones go to a card, or the other way round. Those stay where they are. */
  get apart(): number {
    return this.notePaths.filter(p => cardOf(p) !== this.settings.card).length;
  }

  private async moveNotesNow(): Promise<string[]> {
    if (!(await this.host.askToUseFiles())) {
      return [NEEDS_FILES];
    }
    const place = this.settings;
    if (await isOut(notesIn(place))) {
      return ['The SD card for your notes is not in the tablet, so InkCross moved nothing.'];
    }
    let open: string | null;
    let files: FoundFile[];
    try {
      open = await this.host.noteOpenNow();
      files = await step('look for the notes', 30000, () => nativeModule().listFiles(rootOf(place.card), 10, ['.note'], 50000));
    } catch (e) {
      return ['InkCross could not tell which note is open, so it moved nothing.', errorText(e)];
    }
    const count = {moved: 0, open: 0, failed: 0};
    const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

    /** Returns where the note is afterwards. */
    const bring = async (known: string, code: string): Promise<string> => {
      const here = files.find(f => f.path === known) ?? files.filter(f => f.name.includes(code)).sort((a, b) => b.modified - a.modified)[0];
      if (!here && cardOf(known) !== place.card) {
        // A file cannot be renamed from the tablet to a card or back, and InkCross never deletes a note.
        return known;
      }
      if (!here) {
        // Gone from the tablet. Opening the puzzle asks what to do about that.
        return `${notesIn(place)}/${nameOf(known)}`;
      }
      if (isIn(here.path, place)) {
        return here.path;
      }
      if (open && (open === here.path || nameOf(open) === here.name)) {
        // The tablet may still save it, and that would go to the old place.
        count.open++;
        return here.path;
      }
      try {
        const to = await freeNote(place, here.name.replace(/\.note$/i, ''));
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
    const lines = count.moved ? [`Moved ${some(count.moved, 'note')} to ${shown(notesIn(place))}.`] : [];
    if (count.open) {
      lines.push('The note that is open right now stayed where it was. Open another note, then tap InkCross, More and Move notes.');
    }
    if (count.failed) {
      lines.push(`${some(count.failed, 'note')} could not be moved. Nothing in ${count.failed === 1 ? 'it' : 'them'} has changed.`);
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

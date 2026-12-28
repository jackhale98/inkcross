import {
  charactersOf,
  FACES,
  layoutLetterSheet,
  layoutPuzzle,
  tableMeasurer,
  type FaceName,
  type LayoutOptions,
  type NoteRef,
  type PageDrawing,
  type Puzzle,
  type WidthTable,
} from '@inkcross/core';

import {errorText, HostError} from '../host/errors';
import {findFonts} from '../host/fonts';
import type {LetterSheet} from './letters';
import {note, step, stoppedDuring} from '../host/log';
import {nativeModule, type FontPaths} from '../host/native';
import type {NoteHost} from '../host/NoteHost';
import {isOut} from './cards';
import {notesIn, SHARED_PAGES, type Place} from './paths';

/** Characters are measured once at this size, and scaled. */
const MEASURED_AT = 200;
const ASCII = Array.from({length: 95}, (_, i) => String.fromCharCode(32 + i));

/** The squares would be smaller than the owner has said is fine. Ask before going on. */
export class SmallSquares extends Error {
  constructor(readonly squareMm: number) {
    super(`The squares would be ${squareMm.toFixed(1)} mm.`);
    this.name = 'SmallSquares';
  }
}

/** A path for a note with this name in this place. Never the path of a note that is there already. */
export async function freeNote(place: Place, name: string): Promise<string> {
  for (let n = 1; ; n++) {
    const path = `${notesIn(place)}/${n === 1 ? name : `${name} ${n}`}.note`;
    if (!(await nativeModule().exists(path))) {
      return path;
    }
  }
}

/** Where notes can take page pictures from. Found out by the first print, and remembered. */
type Pages = 'private' | 'shared';

export class Printer {
  private fonts: FontPaths | null = null;
  private readonly widths = {} as WidthTable;

  /** `place` is where new notes go. */
  constructor(private readonly host: NoteHost, private readonly dir: string, private readonly place: () => Place) {}

  private async measurer(characters: string[]): Promise<LayoutOptions['measure']> {
    const fonts = (this.fonts ??= await findFonts(this.dir));
    for (const face of FACES as FaceName[]) {
      const known = (this.widths[face] ??= {});
      const fresh = characters.filter(c => known[c] === undefined);
      if (fresh.length) {
        const found = await step('measure letters', 15000, () =>
          nativeModule().measureText(fresh, MEASURED_AT, face.startsWith('bold'), /italic/i.test(face), JSON.stringify(fonts)),
        );
        fresh.forEach((c, i) => (known[c] = found[i]! / MEASURED_AT));
      }
    }
    return tableMeasurer(this.widths);
  }

  private get factFile() {
    return `${this.dir}/print-from.txt`;
  }

  private get unfinishedFile() {
    return `${this.dir}/printing.json`;
  }

  /**
   * If the tablet stopped us halfway through printing, the note lacks pages but its name has the
   * puzzle's code, so it would pass for the real one. Call this before looking for notes by code.
   */
  async settle(): Promise<void> {
    const native = nativeModule();
    const text = await native.readText(this.unfinishedFile).catch(() => null);
    if (!text) {
      return;
    }
    const {path, pages} = JSON.parse(text) as {path: string; pages: number};
    if (await isOut(path)) {
      return;
    }
    if ((await native.exists(path)) && (await this.host.pageCount(path)) !== pages) {
      await this.host.setAside(path);
    }
    await native.writeText(this.unfinishedFile, '');
  }

  /** Makes a note with the puzzle printed in it, and returns where it is. */
  async print(puzzle: Puzzle, name: string, code: string, smallIsFine: boolean): Promise<Pick<NoteRef, 'path' | 'print'>> {
    const size = await this.host.pageSize();
    const measure = await this.measurer(charactersOf(puzzle));
    const layout = layoutPuzzle(puzzle, {...size, measure});
    if (layout.warnings.includes('small-squares') && !smallIsFine) {
      throw new SmallSquares(layout.squareMm);
    }
    const path = await this.make(layout.pages, name, code);
    return {path, print: {pages: layout.pages.length, ...size, style: layout.style, grid: layout.grid}};
  }

  async printSheet(code: string): Promise<LetterSheet> {
    const size = await this.host.pageSize();
    const measure = await this.measurer(ASCII);
    const {page, grid} = layoutLetterSheet({...size, measure});
    return {code, path: await this.make([page], `InkCross letter sheet [${code}]`, code), ...size, grid};
  }

  /** For a note whose record was lost: lays the puzzle out again, and only believes it if the note looks the same. */
  async findGrid(puzzle: Puzzle, path: string): Promise<NoteRef['print']> {
    const size = await this.host.pageSize();
    const measure = await this.measurer(charactersOf(puzzle));
    const layout = layoutPuzzle(puzzle, {...size, measure});
    const png = `${this.dir}/print/find-${Date.now()}.png`;
    await step('draw a page', 30000, () => nativeModule().renderPng(JSON.stringify(layout.pages[0]), JSON.stringify(this.fonts), png));
    const same = await this.host.pageShows(path, 0, png, `${this.dir}/print/seen.png`).catch(() => false);
    return same ? {pages: layout.pages.length, ...size, style: layout.style, grid: layout.grid} : undefined;
  }

  /** Draws the pages, makes a note of them, and returns where it is. */
  private async make(drawings: PageDrawing[], name: string, code: string): Promise<string> {
    const native = nativeModule();
    if (await isOut(notesIn(this.place()))) {
      throw new Error('New notes go to an SD card that is not in the tablet. Put it back, or tap More and choose another folder.');
    }
    // Pictures from the last print. Its note has its own copy by now.
    await native.clearPrints(`${this.dir}/print`).catch(() => 0);

    const known = (await native.readText(this.factFile).catch(() => null)) as Pages | null;
    const places: Pages[] = known === 'shared' ? ['shared', 'private'] : ['private', 'shared'];
    let trouble: unknown;
    for (const place of places) {
      // Every try gets its own note and file names, so nothing that went wrong can be mistaken for it.
      const path = await freeNote(this.place(), place === places[0] ? name : `InkCross [${code}]`);
      const folder = place === 'private' ? `${this.dir}/print` : SHARED_PAGES;
      // The tablet may remember pictures by name, so ours are new each time. Shared ones would pile up.
      const tag = place === 'private' ? `${code}-${Date.now()}` : code;
      const pngs: string[] = [];
      for (const [i, page] of drawings.entries()) {
        const png = `${folder}/${tag}-${i + 1}.png`;
        const drawn = await step('draw a page', 30000, () => native.renderPng(JSON.stringify(page), JSON.stringify(this.fonts), png));
        if (drawn.fontProblems) {
          await note(`fonts: ${drawn.fontProblems}`);
        }
        pngs.push(png);
      }
      await native.writeText(this.unfinishedFile, JSON.stringify({path, pages: pngs.length}));
      try {
        await this.host.createNote(path, pngs);
        if (!known && !(await this.looksRight(path, pngs[0]!))) {
          throw new Error('the page did not show the puzzle');
        }
      } catch (e) {
        trouble = e;
        await note(`printing from the ${place} folder failed: ${errorText(e)}`);
        if (!(e instanceof HostError && e.code === 'exists') && (await native.exists(path).catch(() => false))) {
          await this.host.setAside(path).catch(() => undefined);
        }
        continue;
      }
      await native.writeText(this.unfinishedFile, '').catch(() => 0);
      if (!known) {
        await native.writeText(this.factFile, place).catch(() => 0);
      }
      return path;
    }
    throw trouble;
  }

  /** Only a clear "no" counts. If the tablet cannot say, the note itself will show. */
  private async looksRight(path: string, png: string): Promise<boolean> {
    if (stoppedDuring().includes('check the printed page')) {
      return true;
    }
    return this.host.pageShows(path, 0, png, `${this.dir}/print/seen.png`).catch(() => true);
  }
}

import {
  addLetters,
  emptyHandwriting,
  lettersKnown,
  readHandwriting,
  withoutSource,
  type GridGeometry,
  type Handwriting,
  type StoredSample,
} from '@inkcross/core';

import {errorText} from '../host/errors';
import {note} from '../host/log';
import {nativeModule} from '../host/native';

/** The page on which somebody writes the alphabet. One at a time. */
export interface LetterSheet {
  code: string;
  path: string;
  width: number;
  height: number;
  grid: GridGeometry;
}

interface About {
  sheet?: LetterSheet;
  /** The owner said "Not now" to the letter sheet. */
  later?: boolean;
}

const SHEET_CODE = /abc-[0-9a-z]+/;
/** With this many letters known, there is no need to offer the sheet any more. */
const ENOUGH = 20;

/** The owner's own letters: in the plugin's folder, with a second copy next to the copy of the library. */
export class Letters {
  known: Handwriting = emptyHandwriting();
  private about: About = {};
  private merged = false;

  constructor(private readonly dir: string, private readonly copyDir: string) {}

  private read = (folder: string, file: string) =>
    nativeModule()
      .readText(`${folder}/${file}`)
      .catch(() => null);

  async load(): Promise<void> {
    this.known = readHandwriting((await this.read(this.dir, 'letters.json')) ?? '') ?? emptyHandwriting();
    try {
      this.about = JSON.parse((await this.read(this.dir, 'sheet.json')) || '{}') as About;
    } catch {
      this.about = {};
    }
  }

  /** Once files may be read: takes in what an earlier install left behind. */
  async merge(): Promise<void> {
    if (this.merged) {
      return;
    }
    this.merged = true;
    const copy = readHandwriting((await this.read(this.copyDir, 'letters.json')) ?? '');
    const all = copy && addLetters(this.known, copy.samples);
    if (all && all.samples.length !== this.known.samples.length) {
      this.known = all;
      await nativeModule().writeText(`${this.dir}/letters.json`, JSON.stringify(all));
    }
  }

  get count(): number {
    return lettersKnown(this.known).size;
  }
  get offerSheet(): boolean {
    return !this.about.later && this.count < ENOUGH;
  }
  get sheet(): LetterSheet | undefined {
    return this.about.sheet;
  }
  /** The sheet, if this is its note, wherever the note was moved to. */
  sheetAt(path: string): LetterSheet | undefined {
    const {sheet} = this.about;
    return sheet && (sheet.path === path || SHEET_CODE.exec(path.slice(path.lastIndexOf('/') + 1))?.[0] === sheet.code) ? sheet : undefined;
  }

  private saveAbout(change: About): Promise<number> {
    this.about = {...this.about, ...change};
    return nativeModule().writeText(`${this.dir}/sheet.json`, JSON.stringify(this.about));
  }
  setSheet = (sheet: LetterSheet) => this.saveAbout({sheet});
  notNow = () => this.saveAbout({later: true});

  private async keep(known: Handwriting): Promise<void> {
    this.known = known;
    await nativeModule().writeText(`${this.dir}/letters.json`, JSON.stringify(known));
  }

  /** The copy may only be written after `merge`, or it could lose letters. */
  async writeCopy(): Promise<void> {
    if (this.merged) {
      await nativeModule().writeText(`${this.copyDir}/letters.json`, JSON.stringify(this.known));
    }
  }

  /** What a sheet said before is replaced by what it says now. */
  async learn(samples: StoredSample[], sheet?: string): Promise<void> {
    await this.merge();
    await this.keep(addLetters(sheet ? withoutSource(this.known, sheet) : this.known, samples));
    await this.writeCopy().catch(e => note(`the copy of the letters could not be written: ${errorText(e)}`));
  }

  /** For somebody else's hand. The old sheet's note stays where it is. */
  async forget(): Promise<void> {
    this.merged = true;
    await this.keep(emptyHandwriting());
    // Must succeed, because the letters would come back from the copy.
    await this.writeCopy();
    await this.saveAbout({sheet: undefined, later: false});
  }
}

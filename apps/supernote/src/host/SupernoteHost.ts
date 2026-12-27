import {FileUtils, PluginCommAPI, PluginFileAPI, PluginManager, PluginNoteAPI} from 'sn-plugin-lib';

import {HostError, unwrap} from './errors';
import {step} from './log';
import {nativeModule} from './native';
import type {NoteHost, PageSize} from './NoteHost';

type Permission = readonly [name: string, why: string];
const FILES: readonly Permission[] = [
  ['plugin.permission.FILE:READ', 'To find the puzzle files you copied to the tablet.'],
  ['plugin.permission.FILE:WRITE', 'To print puzzles into notes, in the folder you choose.'],
];
const INTERNET: Permission = ['plugin.permission.INTERNET', 'To get puzzles from the sites you choose, when you ask for them.'];

/** Used only when no note is open to measure. Device type 5 is the Manta. */
const NOMAD: PageSize = {width: 1404, height: 1872};
const MANTA: PageSize = {width: 1920, height: 2560};

const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/'));

export class SupernoteHost implements NoteHost {
  async privateDir(): Promise<string> {
    const dir = await PluginManager.getPluginDirPath();
    if (!dir) {
      throw new HostError('no-dir', 'The tablet did not say where InkCross may keep its files.');
    }
    return dir;
  }

  async mayUseFiles(): Promise<boolean> {
    for (const [name] of FILES) {
      if (!((await PluginManager.hasPermission(name)) > 0)) {
        return false;
      }
    }
    return true;
  }

  askToUseFiles = () => this.ask(FILES);
  askToUseInternet = () => this.ask([INTERNET]);

  private async ask(permissions: readonly Permission[]): Promise<boolean> {
    for (const [name, why] of permissions) {
      if ((await PluginManager.hasPermission(name)) > 0) {
        continue;
      }
      // The owner needs time to read, so this wait is long.
      const answer = await step(`permission ${name}`, 180000, () => PluginManager.requestPermission(name, why)).catch(() => 0);
      if (!(answer > 0)) {
        return false;
      }
    }
    return true;
  }

  async noteOpenNow(): Promise<string | null> {
    return unwrap<string>(await step('which note is open', 5000, () => PluginCommAPI.getCurrentFilePath())) || null;
  }

  private async currentFile(): Promise<string | null> {
    try {
      return await this.noteOpenNow();
    } catch {
      return null;
    }
  }

  async pageSize(): Promise<PageSize> {
    try {
      const path = await this.currentFile();
      if (path?.endsWith('.note')) {
        const size = unwrap<PageSize>(await step('page size', 5000, () => PluginFileAPI.getPageSize(path, 0)));
        if (size.width > 0 && size.height > 0) {
          // Our pages are upright, even if the note that is open is not.
          return {width: Math.min(size.width, size.height), height: Math.max(size.width, size.height)};
        }
      }
    } catch {
      // The kind of tablet says enough.
    }
    return (await PluginManager.getDeviceType().catch(() => 4)) === 5 ? MANTA : NOMAD;
  }

  async createNote(path: string, pagePngs: string[]): Promise<void> {
    if (await nativeModule().exists(path)) {
      throw new HostError('exists', 'There is already a note with this name.');
    }
    await step('make the note folder', 5000, () => FileUtils.makeDir(folderOf(path)));
    const made = await step('create the note', 30000, async () =>
      unwrap<boolean>(await PluginFileAPI.createNote({notePath: path, template: pagePngs[0]!, mode: 0, isPortrait: true})),
    );
    if (made !== true || !(await nativeModule().exists(path))) {
      throw new HostError('not-made', 'The tablet did not make the note.');
    }
    for (let page = 1; page < pagePngs.length; page++) {
      await step('add a page', 30000, async () => {
        if (unwrap<boolean>(await PluginFileAPI.insertNotePage({notePath: path, page, template: pagePngs[page]!})) !== true) {
          throw new HostError('no-page', 'The tablet did not add the page.');
        }
      });
    }
    const pages = await this.pageCount(path);
    if (pages !== pagePngs.length) {
      throw new HostError('pages', `The note has ${pages} pages and not ${pagePngs.length}.`);
    }
  }

  async pageCount(path: string): Promise<number | null> {
    return step('count the pages', 5000, async () => unwrap<number>(await PluginFileAPI.getNoteTotalPageNum(path))).catch(() => null);
  }

  async pageShows(path: string, page: number, png: string, scratch: string): Promise<boolean> {
    return step('check the printed page', 20000, async () => {
      if (unwrap<boolean>(await PluginFileAPI.generateNoteTemplatePng(path, page, scratch)) !== true) {
        throw new HostError('no-picture', 'The tablet did not hand over the page.');
      }
      const match = await nativeModule().compareImages(png, scratch);
      return match.sameSize && (match.fractionOver64 ?? 1) < 0.0005;
    });
  }

  async setAside(path: string): Promise<void> {
    const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
    await step('set a note aside', 5000, () => FileUtils.renameToFile(path, `${folderOf(path)}/InkCross unfinished ${stamp}.note`));
  }

  async moveNote(from: string, to: string): Promise<void> {
    const {exists} = nativeModule();
    // A rename would replace whatever has that name.
    if (await exists(to)) {
      throw new HostError('exists', 'There is already a note with this name.');
    }
    await step('make the note folder', 5000, () => FileUtils.makeDir(folderOf(to)));
    const moved = await step('move a note', 10000, () => FileUtils.renameToFile(from, to));
    if (moved !== true || !(await exists(to))) {
      throw new HostError('not-moved', 'The tablet did not move the note.');
    }
  }

  async openNote(path: string, page: number, justMade: boolean): Promise<void> {
    const current = await this.currentFile();
    if (justMade || current !== path) {
      if (current?.endsWith('.note') && current !== path) {
        // Whatever the owner just wrote must not depend on how the tablet switches notes.
        await step('save the open note', 15000, async () => unwrap(await PluginNoteAPI.saveCurrentNote())).catch(() => undefined);
      }
      await step('open the note', 15000, async () => {
        if (unwrap<boolean>(await PluginFileAPI.openFile(path, page)) !== true) {
          throw new HostError('not-opened', 'The tablet did not open the note.');
        }
      });
    }
    await this.close();
  }

  async close(): Promise<void> {
    await PluginManager.closePluginView().catch(() => false);
  }
}

/**
 * A pretend tablet: files in memory, and just enough of sn-plugin-lib and our Kotlin module to run the
 * whole app off the device. It says nothing about how a real one behaves.
 */
import type {FoundFile} from '../src/host/native';

export const PRIVATE = '/data/user/0/com.ratta.supernote.pluginhost/files/plugins/inkcross';
export const STORAGE = '/storage/emulated/0';

export interface FakeNote {
  /** What each page shows, as the text of the picture it was made from. */
  pages: string[];
  ink: string[];
}

export interface Behaviour {
  refusePermission?: boolean;
  /** createNote says no to pictures from the plugin's own folder. */
  refusePrivatePictures?: boolean;
  /** createNote says yes to them, and leaves the page blank. */
  blankPrivatePictures?: boolean;
  /** This SDK call never answers, as when the tablet closes the plugin. */
  hangs?: string;
  refuseOpen?: boolean;
}

const ok = (result: unknown) => Promise.resolve({success: true, result});
const no = (code: number, message: string) => Promise.resolve({success: false, error: {code, message}});

export class FakeTablet {
  files = new Map<string, {text: string; modified: number}>();
  notes = new Map<string, FakeNote>();
  granted = false;
  asked = 0;
  current: string | null = `${STORAGE}/Note/Shopping.note`;
  opened: string[] = [];
  savedNotes: (string | null)[] = [];
  viewsClosed = 0;
  /** Every path that was written, renamed or deleted, by us or for us. */
  touched: string[] = [];
  private clock = 1;
  private waiting = new Set<() => void>();

  constructor(public how: Behaviour = {}) {
    ['regular', 'bold', 'italic', 'bolditalic'].forEach(f => this.put(`${PRIVATE}/raw/assets_fonts_archivonarrow${f}.ttf`, 'font'));
    this.notes.set(this.current!, {pages: ['style_white'], ink: ['milk']});
  }

  put(path: string, text: string, modified = this.clock++) {
    this.files.set(path, {text, modified});
  }
  putPuzzle(path: string, bytes: Uint8Array) {
    this.put(path, Buffer.from(bytes).toString('base64'));
  }
  text(path: string) {
    return this.files.get(path)?.text;
  }
  under(folder: string) {
    return [...this.files.keys(), ...this.notes.keys()].filter(p => p.startsWith(`${folder}/`)).sort();
  }
  rename(from: string, to: string) {
    const n = this.notes.get(from)!;
    this.notes.delete(from);
    this.notes.set(to, n);
  }

  private exists = (path: string) => this.files.has(path) || this.notes.has(path) || this.under(path).length > 0;
  private write(path: string, text: string) {
    if (path.startsWith(STORAGE) && !this.granted) {
      throw new Error('EACCES');
    }
    this.touched.push(path);
    this.put(path, text);
  }

  native = {
    API: 2,
    exists: async (path: string) => this.exists(path),
    readText: async (path: string) => {
      if (path.startsWith(STORAGE) && !this.granted) {
        throw new Error('EACCES');
      }
      return this.text(path) ?? null;
    },
    readFile: async (path: string, max: number) => {
      const text = this.text(path);
      if (text === undefined || text.length * 0.75 > max) {
        throw new Error('cannot read');
      }
      return text;
    },
    writeText: async (path: string, text: string) => {
      this.write(path, text);
      return text.length;
    },
    appendText: async (path: string, text: string) => {
      this.put(path, (this.text(path) ?? '') + text);
      return text.length;
    },
    listFiles: async (root: string, depth: number, endings: string[], limit: number): Promise<FoundFile[]> => {
      if (root.startsWith(STORAGE) && !this.granted) {
        return [];
      }
      return this.under(root)
        .filter(p => p.slice(root.length + 1).split('/').length <= depth + 1 && endings.some(e => p.toLowerCase().endsWith(e)))
        .slice(0, limit)
        .map(path => {
          const f = this.files.get(path);
          return {path, name: path.slice(path.lastIndexOf('/') + 1), size: f ? Math.floor(f.text.length * 0.75) : 1, modified: f?.modified ?? 1};
        });
    },
    clearPrints: async (dir: string) => {
      const old = this.under(dir).filter(p => p.endsWith('.png'));
      old.forEach(p => this.files.delete(p));
      return old.length;
    },
    renderPng: async (page: string, fonts: string, path: string) => {
      this.write(path, `png:${JSON.parse(page).items.length}:${path}`);
      return {fontProblems: Object.values(JSON.parse(fonts)).includes('') ? 'missing' : ''};
    },
    measureText: async (texts: string[], size: number) => texts.map(t => t.length * size * 0.4),
    compareImages: async (a: string, b: string) => ({sameSize: true, fractionOver64: this.text(a) === this.text(b) ? 0 : 0.2}),
    deviceInfo: async () => ({model: 'Pretend'}),
    /** Short waits end at once. A time limit only runs out when a test says so. */
    delay: (ms: number) => (ms < 1000 ? Promise.resolve(true) : new Promise<boolean>(resolve => this.waiting.add(() => resolve(true)))),
  };

  runOutOfTime() {
    this.waiting.forEach(f => f());
    this.waiting.clear();
  }

  private call = <T>(name: string, run: () => Promise<T>): Promise<T> => (this.how.hangs === name ? new Promise<T>(() => undefined) : run());

  private picture(path: string): string | null {
    if (path.startsWith(PRIVATE) && this.how.refusePrivatePictures) {
      return null;
    }
    return path.startsWith(PRIVATE) && this.how.blankPrivatePictures ? 'blank' : this.text(path) ?? null;
  }

  sdk = {
    PluginManager: {
      init: () => undefined,
      registerButton: async () => true,
      registerPluginLifeListener: () => undefined,
      getPluginDirPath: async () => PRIVATE,
      getDeviceType: async () => 4,
      hasPermission: async () => (this.granted ? 2 : 0),
      requestPermission: async () => {
        this.asked++;
        this.granted = !this.how.refusePermission;
        return this.granted ? 2 : 0;
      },
      closePluginView: async () => {
        this.viewsClosed++;
        return true;
      },
    },
    PluginCommAPI: {getCurrentFilePath: () => ok(this.current)},
    PluginNoteAPI: {
      saveCurrentNote: () => {
        this.savedNotes.push(this.current);
        return ok(true);
      },
    },
    FileUtils: {
      makeDir: async () => true,
      renameToFile: async (from: string, to: string) => {
        this.touched.push(from, to);
        this.rename(from, to);
        return true;
      },
    },
    PluginFileAPI: {
      getPageSize: () => ok({width: 1404, height: 1872}),
      createNote: (p: {notePath: string; template: string}) =>
        this.call('createNote', async () => {
          const shows = this.picture(p.template);
          if (shows === null) {
            return no(106, 'template refused');
          }
          this.touched.push(p.notePath);
          this.notes.set(p.notePath, {pages: [shows], ink: []});
          return ok(true);
        }),
      insertNotePage: (p: {notePath: string; page: number; template: string}) =>
        this.call('insertNotePage', async () => {
          this.notes.get(p.notePath)!.pages.splice(p.page, 0, this.picture(p.template)!);
          return ok(true);
        }),
      getNoteTotalPageNum: (path: string) => ok(this.notes.get(path)!.pages.length),
      generateNoteTemplatePng: (path: string, page: number, png: string) => {
        this.put(png, this.notes.get(path)!.pages[page]!);
        return ok(true);
      },
      openFile: async (path: string) => {
        if (this.how.refuseOpen || !this.notes.has(path)) {
          return no(1, 'cannot open');
        }
        this.opened.push(path);
        this.current = path;
        return ok(true);
      },
    },
  };
}

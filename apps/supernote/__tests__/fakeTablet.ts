/**
 * A pretend tablet: files in memory, and just enough of sn-plugin-lib and our Kotlin module to run the
 * whole app off the device. It says nothing about how a real one behaves.
 */
import {createHash} from 'crypto';

import {LetterNet, type InkStroke} from '@inkcross/core';

import type {FoundFile} from '../src/host/native';

export const PRIVATE = '/data/user/0/com.ratta.supernote.pluginhost/files/plugins/inkcross';
export const STORAGE = '/storage/emulated/0';

/** The tests write the same letters over and over. */
const nets: Record<string, LetterNet> = {};
const readings = new Map<string, number[] | null>();

export interface FakeElement {
  uuid: string;
  type: number;
  pageNum: number;
  layerNum: number;
  userData?: string;
  stroke?: {penType: number; points: {size(): Promise<number>; getRange(from: number, count: number): Promise<{x: number; y: number}[]>}};
  geometry?: {points: {x: number; y: number}[]; penWidth: number};
  /** For the tests: what the stroke is made of. */
  path?: {x: number; y: number}[];
}

export interface FakeNote {
  /** What each page shows, as the text of the picture it was made from. */
  pages: string[];
  ink: string[];
  /** As saved. What is on the screen is in `FakeTablet.screen`. */
  saved: FakeElement[];
  layers: {layerId: number; name: string}[];
}

const emptyNote = (pages: string[], ink: string[] = []): FakeNote => ({
  pages,
  ink,
  saved: [],
  layers: [
    {layerId: 0, name: 'Main Layer'},
    {layerId: -1, name: 'Background Layer'},
  ],
});

export interface Behaviour {
  refusePermission?: boolean;
  refuseInternet?: boolean;
  /** createNote says no to pictures from the plugin's own folder. */
  refusePrivatePictures?: boolean;
  /** createNote says yes to them, and leaves the page blank. */
  blankPrivatePictures?: boolean;
  /** This SDK call never answers, as when the tablet closes the plugin. */
  hangs?: string;
  refuseOpen?: boolean;
  refuseRename?: boolean;
  /** This SDK call answers with an error. */
  fails?: string;
}

const ok = (result: unknown) => Promise.resolve({success: true, result});
const no = (code: number, message: string) => Promise.resolve({success: false, error: {code, message}});

export class FakeTablet {
  files = new Map<string, {text: string; modified: number}>();
  notes = new Map<string, FakeNote>();
  granted = false;
  online = false;
  asked = 0;
  /** What each address answers: a file, a status, or a full answer. Anything else on the web is a 404. */
  web = new Map<string, string | Uint8Array | number | {status: number; headers?: Record<string, string>; body?: string}>();
  wifi = true;
  /** The Wi-Fi goes off after this many downloads. */
  wifiLasts = Infinity;
  /** Every address that was asked for, with the headers. */
  requests: {url: string; headers: Record<string, string>}[] = [];
  /** The plugin is killed after this many files: nothing it does afterwards ever answers. */
  livesFor = Infinity;
  /** The SD cards that are in the tablet. Whatever is on another one cannot be seen. */
  cards: {id: string; name: string}[] = [];
  current: string | null = `${STORAGE}/Note/Shopping.note`;
  opened: string[] = [];
  savedNotes: (string | null)[] = [];
  viewsClosed = 0;
  viewsOpened = 0;
  page = 0;
  /** The note on the screen, with what was written since it was saved. */
  screen: FakeElement[] = [];
  lasso: {left: number; top: number; right: number; bottom: number} | null = null;
  said: string[] = [];
  boxes: string[] = [];
  /** How the next message boxes are answered. */
  answers: boolean[] = [];
  /** Every SDK call about the page, in order. */
  calls: string[] = [];
  /** Runs just before a call, as when somebody writes at that moment. */
  during: ((call: string) => void) | null = null;
  penUp: ((elements: unknown) => void) | null = null;
  private serial = 0;
  /** Every path that was written, renamed or deleted, by us or for us. */
  touched: string[] = [];
  private clock = 1;
  private waiting = new Set<() => void>();

  constructor(public how: Behaviour = {}) {
    ['regular', 'bold', 'italic', 'bolditalic'].forEach(f => this.put(`${PRIVATE}/raw/assets_fonts_archivonarrow${f}.ttf`, 'font'));
    this.notes.set(this.current!, emptyNote(['style_white'], ['milk']));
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
    return [...this.files.keys(), ...this.notes.keys()].filter(p => p.startsWith(`${folder}/`) && this.isIn(p)).sort();
  }
  private card = (path: string) => /^\/storage\/(?!emulated)([^/]+)/.exec(path)?.[1];
  /** False for anything on a card that is not in the tablet. */
  private isIn = (path: string) => !this.card(path) || this.cards.some(c => c.id === this.card(path));
  /** Somebody writes on the open note. */
  write(strokes: InkStroke[], {layer = 0, penType = 10} = {}) {
    for (const {points} of strokes) {
      const path = points.map(p => ({x: p.x, y: p.y}));
      this.screen.push({
        uuid: `u${++this.serial}`,
        type: 0,
        pageNum: this.page,
        layerNum: layer,
        path,
        stroke: {penType, points: {size: async () => path.length, getRange: async (from, count) => path.slice(from, from + count)}},
      });
    }
    this.penUp?.([]);
  }
  erase(which: (e: FakeElement) => boolean) {
    this.screen = this.screen.filter(e => !which(e));
  }
  /** Everything the owner wrote on the open note, as text to compare. */
  handwriting(from: FakeElement[] = this.screen) {
    return from.filter(e => e.type === 0).map(e => `${e.pageNum}|${e.layerNum}|${JSON.stringify(e.path)}`);
  }
  marks() {
    return this.screen.filter(e => e.type === 700);
  }
  /** One call about the page. What the owner does in the meantime happens first. */
  private touch = async (name: string, run: () => unknown): Promise<unknown> => {
    this.calls.push(name);
    this.during?.(name);
    if (this.how.hangs === name) {
      return new Promise(() => undefined);
    }
    return this.how.fails === name ? no(900, `${name} failed`) : ok(await run());
  };
  private onScreen(path: string) {
    if (path !== this.current) {
      throw new Error('another note is open');
    }
    return this.notes.get(path)!;
  }

  rename(from: string, to: string) {
    const n = this.notes.get(from)!;
    this.notes.delete(from);
    this.notes.set(to, n);
  }

  private exists = (path: string) => this.isIn(path) && (this.files.has(path) || this.notes.has(path) || this.under(path).length > 0 || this.under(`${path}!`).length > 0);
  private writeFile(path: string, text: string) {
    if (path.startsWith(STORAGE) && !this.granted) {
      throw new Error('EACCES');
    }
    this.touched.push(path);
    this.put(path, text);
  }

  /** As HttpURLConnection does it: the name of the exception is the code. */
  private noAnswer = (code: string) => Promise.reject(Object.assign(new Error('no answer'), {code}));

  native = {
    API: 7,
    listCards: async () => this.cards,
    download: async (url: string, headers: Record<string, string>, _timeoutMs: number, maxBytes: number) => {
      if (!this.online) {
        return this.noAnswer('SecurityException');
      }
      this.requests.push({url, headers});
      await new Promise(r => setImmediate(r));
      if (!this.wifi || this.wifiLasts-- <= 0) {
        return this.noAnswer('UnknownHostException');
      }
      const found = this.web.get(url) ?? 404;
      const answer = typeof found === 'number' ? {status: found} : typeof found === 'object' && 'status' in found ? found : {status: 200, body: found};
      const body = Buffer.from((answer as {body?: string | Uint8Array}).body ?? '');
      if (body.length > maxBytes) {
        return this.noAnswer('IllegalArgumentException');
      }
      return {status: answer.status, finalUrl: url, headers: ('headers' in answer && answer.headers) || {}, sha256: '', size: body.length, base64: body.toString('base64')};
    },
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
      if (this.livesFor-- <= 0) {
        return new Promise<number>(() => undefined);
      }
      this.writeFile(path, text);
      return text.length;
    },
    appendText: async (path: string, text: string) => {
      this.put(path, (this.text(path) ?? '') + text);
      return text.length;
    },
    listFiles: async (root: string, depth: number, endings: string[], limit: number): Promise<FoundFile[]> => {
      if (root.startsWith('/storage') && !this.granted) {
        return [];
      }
      return this.under(root)
        .filter(p => p.slice(root.length + 1).replace(/\.zip!\/.*$/i, '.zip').split('/').length <= depth + 1 && endings.some(e => p.toLowerCase().endsWith(e)))
        .slice(0, limit)
        .map(path => {
          const f = this.files.get(path);
          return {path, name: path.slice(path.lastIndexOf('/') + 1), size: f ? Math.floor(f.text.length * 0.75) : 1, modified: f?.modified ?? 1};
        });
    },
    listFolders: async (root: string, limit: number): Promise<string[]> => {
      if (root.startsWith('/storage') && !this.granted) {
        return [];
      }
      const inside = this.under(root).map(p => p.slice(root.length + 1).split('/'));
      return [...new Set(inside.filter(p => p.length > 1).map(p => p[0]!))].filter(n => !n.startsWith('.') && !/\.zip!$/i.test(n)).sort().slice(0, limit);
    },
    downloadTo: async (url: string, headers: Record<string, string>, timeoutMs: number, maxBytes: number, sha256: string, path: string) => {
      const {status, base64} = await this.native.download(url, headers, timeoutMs, maxBytes);
      const bytes = Buffer.from(base64, 'base64');
      if (status !== 200 || createHash('sha256').update(bytes).digest('hex') !== sha256) {
        return Promise.reject(Object.assign(new Error('not what was promised'), {code: 'IllegalStateException'}));
      }
      this.writeFile(path, base64);
      return bytes.length;
    },
    clearPrints: async (dir: string) => {
      const old = this.under(dir).filter(p => p.endsWith('.png'));
      old.forEach(p => this.files.delete(p));
      return old.length;
    },
    renderPng: async (page: string, fonts: string, path: string) => {
      this.writeFile(path, `png:${JSON.parse(page).items.length}:${path}`);
      return {fontProblems: Object.values(JSON.parse(fonts)).includes('') ? 'missing' : ''};
    },
    measureText: async (texts: string[], size: number) => texts.map(t => t.length * size * 0.4),
    compareImages: async (a: string, b: string) => ({sameSize: true, fractionOver64: this.text(a) === this.text(b) ? 0 : 0.2}),
    readLetters: async (net: string, letters: number[][][]) => {
      const run = (nets[net] ??= new LetterNet(net));
      return letters.map(strokes => {
        const key = JSON.stringify(strokes);
        if (!readings.has(key)) {
          const read = run.read(strokes.map((xy, i) => ({id: `${i}`, points: xy.flatMap((x, k) => (k % 2 ? [] : [{x, y: xy[k + 1]!}]))})));
          readings.set(key, read && [...read.scores, ...read.feature]);
        }
        return readings.get(key) ?? null;
      });
    },
    toast: async (message: string) => {
      this.said.push(message);
      return true;
    },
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
      registerButtonListener: () => undefined,
      registerEventListener: () => undefined,
      registerPluginLifeListener: () => undefined,
      showPluginView: async () => {
        this.viewsOpened++;
        return true;
      },
      getPluginDirPath: async () => PRIVATE,
      getDeviceType: async () => 4,
      hasPermission: async (name: string) => ((name.endsWith('INTERNET') ? this.online : this.granted) ? 2 : 0),
      requestPermission: async (name: string) => {
        this.asked++;
        if (name.endsWith('INTERNET')) {
          this.online = !this.how.refuseInternet;
          return this.online ? 2 : 0;
        }
        this.granted = !this.how.refusePermission;
        return this.granted ? 2 : 0;
      },
      closePluginView: async () => {
        this.viewsClosed++;
        return true;
      },
    },
    NativeUIUtils: {
      showRattaDialog: async (message: string) => {
        this.boxes.push(message);
        return this.answers.shift() ?? false;
      },
    },
    PluginCommAPI: {
      getCurrentFilePath: () => (this.how.fails === 'getCurrentFilePath' ? no(900, 'no answer') : ok(this.current)),
      getCurrentPageNum: () => ok(this.page),
      createElement: (type: number) => ok({uuid: `m${++this.serial}`, type}),
      /** Goes on the screen, and into the file only when the note is saved. */
      insertPageElements: (elements: FakeElement[], page: number, layer: number) =>
        this.touch('insertPageElements', () => {
          if (!this.notes.get(this.current!)!.layers.some(l => l.layerId === layer)) {
            throw new Error('no such layer');
          }
          this.screen.push(...elements.map(e => ({...e, pageNum: page, layerNum: layer})));
          return true;
        }),
      /** Whatever was not saved is lost, as on the real one. */
      reloadFile: () =>
        this.touch('reloadFile', () => {
          this.screen = [...this.notes.get(this.current!)!.saved];
          return true;
        }),
      getLassoRect: () => this.touch('getLassoRect', () => this.lasso),
      setLassoBoxState: () => this.touch('setLassoBoxState', () => true),
      clearElementCache: () => undefined,
    },
    PluginNoteAPI: {
      saveCurrentNote: () =>
        this.touch('saveCurrentNote', () => {
          this.savedNotes.push(this.current);
          this.notes.get(this.current!)!.saved = [...this.screen];
          return true;
        }),
    },
    FileUtils: {
      makeDir: async () => true,
      renameToFile: async (from: string, to: string) => {
        this.touched.push(from, to);
        // Nor can a file be renamed from one storage to another.
        if (this.how.refuseRename || !this.notes.has(from) || this.card(from) !== this.card(to)) {
          return false;
        }
        // As on Linux: whatever has that name is replaced.
        this.rename(from, to);
        return true;
      },
    },
    PluginFileAPI: {
      getElements: (page: number, path: string) => this.touch('getElements', () => this.onScreen(path).saved.filter(e => e.pageNum === page)),
      getLayers: (path: string) => this.touch('getLayers', () => this.onScreen(path).layers),
      insertLayer: (path: string, _page: number, layer: {layerId: number; name: string}) =>
        this.touch('insertLayer', () => {
          const {layers} = this.onScreen(path);
          if (layers.some(l => l.layerId === layer.layerId)) {
            throw new Error('[805] this layer exists');
          }
          layers.push(layer);
          return true;
        }),
      /** Changes the file and not the screen. Saving before reloading would bring everything back. */
      clearLayerElements: (path: string, page: number, layer: number) =>
        this.touch('clearLayerElements', () => {
          const n = this.onScreen(path);
          n.saved = n.saved.filter(e => e.pageNum !== page || e.layerNum !== layer);
          return true;
        }),
      getPageSize: () => ok({width: 1404, height: 1872}),
      createNote: (p: {notePath: string; template: string}) =>
        this.call('createNote', async () => {
          const shows = this.picture(p.template);
          if (shows === null) {
            return no(106, 'template refused');
          }
          if (!this.isIn(p.notePath)) {
            return no(107, 'no such folder');
          }
          this.touched.push(p.notePath);
          this.notes.set(p.notePath, emptyNote([shows]));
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
        if (this.how.refuseOpen || !this.notes.has(path) || !this.isIn(path)) {
          return no(1, 'cannot open');
        }
        this.opened.push(path);
        this.current = path;
        this.page = 0;
        this.screen = [...this.notes.get(path)!.saved];
        return ok(true);
      },
    },
  };
}

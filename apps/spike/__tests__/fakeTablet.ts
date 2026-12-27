/**
 * A pretend tablet: just enough of sn-plugin-lib and our Kotlin module to walk the whole test off the
 * device. It says nothing about how a real one behaves.
 */
import {sha256Hex} from '@inkcross/core';

interface FakeElement {
  uuid: string;
  type: number;
  layerNum: number;
  numInPage: number;
  [key: string]: unknown;
}

export interface Behaviour {
  refusePermission?: boolean;
  refuseCustomTemplate?: boolean;
  refuseInsertPage?: boolean;
  refuseLayers?: boolean;
  recogniserHangs?: boolean;
  sharedWriteFails?: boolean;
  offline?: boolean;
  /** Names of calls that make the tablet close the plugin, as an uncaught native exception does. */
  closesPlugin?: (call: string, args: any[]) => boolean;
}

const ok = (result: unknown) => Promise.resolve({success: true, result, error: null});
const no = (code: number, message: string) => Promise.resolve({success: false, result: null, error: {code, message}});
const accessor = <T>(items: T[]) => ({
  size: () => Promise.resolve(items.length),
  getRange: (from: number, count: number) => Promise.resolve(items.slice(from, from + count)),
});

export class FakeTablet {
  files = new Map<string, string>();
  pages = 0;
  notePath = '';
  openPath = '/storage/emulated/0/Note/Private diary.note';
  openPage = 0;
  elements: FakeElement[] = [];
  layers = [{layerId: 0, name: 'Main', isCurrentLayer: true, isVisible: true}];
  messages: string[] = [];
  viewShown = 0;
  touched: string[] = [];
  closed = false;
  private next = 1;

  constructor(readonly how: Behaviour = {}) {}

  /** Once the plugin is closed nothing answers any more, until it is loaded again. */
  mortal<T extends Record<string, any>>(calls: T): T {
    return Object.fromEntries(
      Object.entries(calls).map(([name, call]) => [
        name,
        (...args: any[]) => {
          this.closed ||= this.how.closesPlugin?.(name, args) ?? false;
          return this.closed ? new Promise(() => undefined) : call(...args);
        },
      ]),
    ) as T;
  }

  write(points: {x: number; y: number}[], penType = 10): FakeElement {
    const uuid = `u${this.next++}`;
    const e: FakeElement = {
      uuid,
      type: 0,
      layerNum: 0,
      numInPage: this.elements.length + 1,
      status: 0,
      thickness: 200,
      userData: '',
      stroke: {
        penType,
        penColor: 0,
        points: accessor(points),
        pressures: accessor(points.map(() => 1000)),
        recognPoints: accessor(points.map((p, i) => ({X: p.x, Y: p.y, Flag: 1, timestamp: i}))),
        flagDraw: accessor(points.map(() => true)),
        eraseLineTrailNums: accessor<number>([]),
      },
    };
    this.elements.push(e);
    return e;
  }

  native = {
    deviceInfo: () => Promise.resolve({model: 'fake'}),
    lastExits: () => Promise.resolve([]),
    appendText: (path: string, text: string) => {
      this.files.set(path, (this.files.get(path) ?? '') + text);
      return Promise.resolve(text.length);
    },
    readText: (path: string) => Promise.resolve(this.files.get(path) ?? null),
    readBase64: (path: string) => Promise.resolve(this.files.get(path) ?? null),
    writeText: (path: string, text: string) => {
      if (this.how.sharedWriteFails && path.startsWith('/storage/')) {
        return Promise.reject(new Error('EACCES'));
      }
      this.files.set(path, text);
      return Promise.resolve(text.length);
    },
    renderPng: (page: string, _fonts: string, path: string) => {
      this.files.set(path, `png:${sha256Hex(Uint8Array.from(page.slice(0, 500), c => c.charCodeAt(0)))}`);
      return Promise.resolve({bytes: 1});
    },
    measureText: (texts: string[], size: number) => Promise.resolve(texts.map(t => t.length * size * 0.4)),
    compareImages: () => Promise.resolve({widthA: 1404, heightA: 1872, widthB: 1404, heightB: 1872, sameSize: true, fractionOver64: 0}),
    download: () =>
      this.how.offline
        ? Promise.reject(new Error('UnknownHostException'))
        : Promise.resolve({status: 200, finalUrl: '', size: 3, sha256: 'other', base64: ''}),
    delay: (ms: number) => new Promise(resolve => setTimeout(() => resolve(true), ms)),
    toast: (m: string) => {
      this.messages.push(m);
      return Promise.resolve(true);
    },
  };

  sdk = {
    PluginManager: {
      getPluginDirPath: () => Promise.resolve('/data/plugin'),
      hasPermission: () => Promise.resolve(0),
      requestPermission: () => Promise.resolve(this.how.refusePermission ? 0 : 2),
      getDeviceType: () => Promise.resolve(4),
      closePluginView: () => Promise.resolve(true),
      showPluginView: () => {
        this.viewShown++;
        return Promise.resolve(true);
      },
    },
    NativeUIUtils: {
      showRattaDialog: (m: string) => {
        this.messages.push(m);
        return Promise.resolve(true);
      },
    },
    FileUtils: {
      exists: (p: string) => Promise.resolve(this.files.has(p) || p === this.notePath || p.startsWith('/data/plugin/raw/')),
      makeDir: () => Promise.resolve(true),
      renameToFile: (a: string, b: string) => {
        this.files.set(b, this.files.get(a) ?? '');
        this.files.delete(a);
        return Promise.resolve(true);
      },
      copyFile: (a: string, b: string) => {
        this.files.set(b, this.files.get(a) ?? '');
        return Promise.resolve(true);
      },
    },
    PluginNoteAPI: {saveCurrentNote: () => ok(true)},
    PluginFileAPI: {
      getPageSize: () => ok({width: 1404, height: 1872}),
      createNote: (p: {notePath: string; template: string}) => {
        if (this.how.refuseCustomTemplate && p.template.includes('/')) {
          return no(100, 'template not found');
        }
        this.notePath = p.notePath;
        this.pages = 1;
        return ok(true);
      },
      insertNotePage: () => {
        if (this.how.refuseInsertPage) {
          return no(100, 'template not found');
        }
        this.pages++;
        return ok(true);
      },
      insertElements: () => ok(true),
      getNoteTotalPageNum: () => ok(this.pages),
      generateNoteTemplatePng: () => ok(true),
      generateNotePng: (p: {pngPath: string}) => {
        this.files.set(p.pngPath, 'AAAA');
        return ok(true);
      },
      openFile: (path: string) => {
        this.openPath = path;
        this.openPage = 0;
        return ok(true);
      },
      getElements: (_page: number, path: string) => {
        this.touched.push(path);
        return ok([...this.elements]);
      },
      getElementCounts: () => ok(this.elements.length),
      getLayers: () => ok([...this.layers]),
      insertLayer: (path: string, _page: number, layer: any) => {
        this.touched.push(path);
        if (this.how.refuseLayers) {
          return no(106, 'layers refused');
        }
        if (this.layers.some(l => l.layerId === layer.layerId)) {
          return no(805, 'Layer already exists and cannot be inserted!');
        }
        this.layers.push(layer);
        return ok(true);
      },
      clearLayerElements: (path: string, _page: number, layer: number) => {
        this.touched.push(path);
        this.elements = this.elements.filter(e => e.layerNum !== layer);
        return ok(true);
      },
    },
    PluginCommAPI: {
      getCurrentFilePath: () => ok(this.openPath),
      getCurrentPageNum: () => ok(this.openPage),
      getNoteSystemTemplates: () => ok([{name: 'style_white'}]),
      createElement: (type: number) => ok({uuid: `u${this.next++}`, type, numInPage: 1, layerNum: 0, userData: ''}),
      insertPageElements: (elements: FakeElement[], _page: number, layer: number) => {
        this.touched.push(this.openPath);
        for (const e of elements) {
          this.elements.push({...e, layerNum: layer, numInPage: this.elements.length + 1});
        }
        return ok(true);
      },
      deletePageElements: (nums: number[]) => {
        this.touched.push(this.openPath);
        this.elements = this.elements.filter(e => !nums.includes(e.numInPage));
        return ok(true);
      },
      recognizeElements: () => (this.how.recogniserHangs ? new Promise(() => undefined) : ok('A')),
      reloadFile: () => ok(true),
      clearElementCache: () => undefined,
    },
  };
}

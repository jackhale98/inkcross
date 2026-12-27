import {isWriting, type Box, type MarkPoint} from '@inkcross/core';
import {NativeUIUtils, PluginCommAPI, PluginFileAPI, PluginManager, PluginNoteAPI, type Element} from 'sn-plugin-lib';

import {HostError, unwrap, withTimeout} from './errors';
import {note, step} from './log';
import {nativeModule} from './native';
import type {PageHost, PageRead, PageStroke} from './PageHost';

const OUR_LAYER = 'InkCross';
const MARK_TAG = 'inkcross:mark';
/** Also a sign that a line is ours, should the tablet ever drop the tag. */
const MARK_WIDTH = 207;
/** Strokes read at once. Proven at Gate 1: 142 strokes in about half a second. */
const AT_ONCE = 12;

interface Layer {
  layerId: number;
  name: string;
}

let pens = 0;
/** Called from index.js for every `event_pen_up`. */
export const penUp = (): void => {
  pens++;
};

const isMark = (e: Element): boolean => e.userData === MARK_TAG || (e.geometry as {penWidth?: number} | null)?.penWidth === MARK_WIDTH;

const save = () => step('save the note', 20000, async () => unwrap(await PluginNoteAPI.saveCurrentNote()));
const reload = () => step('show the note again', 20000, async () => unwrap(await PluginCommAPI.reloadFile()));
const elementsOf = (path: string, page: number) =>
  step('list the ink', 30000, async () => unwrap<Element[] | null>(await PluginFileAPI.getElements(page, path)) ?? []);

/** Only a layer that somebody can have made for us: named by us, and never the main one. */
async function ourLayer(path: string, page: number): Promise<{id: number | null; taken: number[]}> {
  const layers = await step('list the layers', 10000, async () => unwrap<Layer[] | null>(await PluginFileAPI.getLayers(path, page)) ?? []);
  return {id: layers.find(l => l.layerId > 0 && l.name === OUR_LAYER)?.layerId ?? null, taken: layers.map(l => l.layerId)};
}

async function strokeOf(e: Element): Promise<PageStroke> {
  const {points, penType} = e.stroke!;
  const count = await points.size();
  const list = count > 0 ? await points.getRange(0, count) : [];
  return {id: e.uuid, layer: e.layerNum, penType, points: list.map((p: MarkPoint) => ({x: p.x, y: p.y}))};
}

async function markElement(points: MarkPoint[], page: number, layer: number): Promise<object> {
  const e = unwrap<Record<string, unknown>>(await PluginCommAPI.createElement(700));
  return Object.assign(e, {
    pageNum: page,
    layerNum: layer,
    userData: MARK_TAG,
    thickness: MARK_WIDTH,
    geometry: {
      penColor: 0,
      penType: 10,
      penWidth: MARK_WIDTH,
      type: 'GEO_polygon',
      points,
      ellipseCenterPoint: null,
      ellipseMajorAxisRadius: 0,
      ellipseMinorAxisRadius: 0,
      ellipseAngle: 0,
      showLassoAfterInsert: false,
    },
  });
}

export class SupernotePage implements PageHost {
  async openPage(): Promise<{path: string; page: number} | null> {
    try {
      return await step('which page is open', 5000, async () => {
        const path = unwrap<string | null>(await PluginCommAPI.getCurrentFilePath());
        return path ? {path, page: unwrap<number>(await PluginCommAPI.getCurrentPageNum())} : null;
      });
    } catch {
      return null;
    }
  }

  penCount = () => pens;

  async save(): Promise<void> {
    await save();
  }

  async read(path: string, page: number): Promise<PageRead> {
    const elements = await elementsOf(path, page);
    const {id} = await ourLayer(path, page);
    const written = elements.filter(e => e.type === 0 && e.stroke && isWriting({penType: e.stroke.penType, layer: e.layerNum}));
    const strokes = await step('read the ink', 60000, async () => {
      const out: PageStroke[] = [];
      for (let i = 0; i < written.length; i += AT_ONCE) {
        out.push(...(await Promise.all(written.slice(i, i + AT_ONCE).map(strokeOf))));
      }
      return out;
    });
    await note(`${elements.length} elements, ${strokes.length} strokes`);
    return {strokes, inTheWay: id !== null && elements.some(e => e.layerNum === id && !isMark(e))};
  }

  async showMarks(path: string, page: number, marks: MarkPoint[][], since: number): Promise<boolean> {
    const found = await ourLayer(path, page);
    let {id} = found;
    if (id === null && !marks.length) {
      return pens === since;
    }
    // Looked at again, right before the only call that removes anything: it may only ever hit our own marks.
    const there = id === null ? [] : (await elementsOf(path, page)).filter(e => e.layerNum === id);
    if (there.some(e => !isMark(e))) {
      throw new HostError('in-the-way', `There is writing on the layer called ${OUR_LAYER}.`);
    }
    if (pens !== since) {
      return false;
    }
    // Showing the note again drops whatever is not saved. So each time a save comes right before.
    if (id !== null) {
      const layer = id;
      if (there.length) {
        await save();
        await step('clear the old marks', 15000, async () => unwrap(await PluginFileAPI.clearLayerElements(path, page, layer)));
        await reload();
      }
    } else {
      const free = [1, 2, 3].find(n => !found.taken.includes(n));
      if (free === undefined) {
        throw new HostError('no-layer', 'This page already has three layers of its own. Delete one, so that InkCross can draw on a layer of its own.');
      }
      id = free;
      await save();
      await step('add our layer', 15000, async () =>
        unwrap(await PluginFileAPI.insertLayer(path, page, {layerId: free, name: OUR_LAYER, isCurrentLayer: false, isVisible: true})),
      );
      await reload();
    }
    if (!marks.length) {
      return true;
    }
    const layer = id;
    await step('draw the marks', 60000, async () => {
      const elements = await Promise.all(marks.map(m => markElement(m, page, layer)));
      if (unwrap<boolean>(await PluginCommAPI.insertPageElements(elements, page, layer)) !== true) {
        throw new HostError('not-drawn', 'The tablet did not draw the marks.');
      }
    });
    await save();
    await reload();
    return true;
  }

  async takeSelection(): Promise<Box | null> {
    const box = await step('read the selection', 5000, async () => unwrap<Box>(await PluginCommAPI.getLassoRect())).catch(() => null);
    // The page cannot be saved and shown again while something hangs in the lasso.
    await step('put the lasso away', 5000, async () => unwrap(await PluginCommAPI.setLassoBoxState(2))).catch(() => undefined);
    return box;
  }

  async say(message: string): Promise<void> {
    await withTimeout('message', 3000, () => nativeModule().toast(message)).catch(() => undefined);
  }

  async ask(message: string, no: string, yes: string): Promise<boolean> {
    try {
      return (await NativeUIUtils.showRattaDialog(message, no, yes, true)) === true;
    } catch {
      await this.say(message);
      return false;
    }
  }

  async showView(): Promise<void> {
    await step('open our view', 10000, () => PluginManager.showPluginView());
  }

  release(): void {
    try {
      PluginCommAPI.clearElementCache();
    } catch {
      // Only a tidy-up.
    }
  }
}

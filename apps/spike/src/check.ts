import type {GridGeometry} from '@inkcross/core';
import {NativeUIUtils, PluginCommAPI, PluginFileAPI, PluginManager, PluginNoteAPI, type Element} from 'sn-plugin-lib';

import {unwrap, withTimeout} from './host';
import {bounds, inkHash, readPage, readStroke, readStrokes, squareOf, strokesOf, type RawStroke} from './ink';
import {isMark, lineElement, questionPath, textElement, trianglePath} from './marks';
import {nativeModule} from './native';
import {tryOwnReader} from './ownReader';
import {findPrivateDir} from './start';
import {note, report, restoreReport, saveReport, step, tellView} from './report';
import {GRID_LETTERS} from './testPage';

let busy = false;
let viewOpen = false;
export const setViewOpen = (open: boolean) => {
  viewOpen = open;
};

/** A short message that needs no answer. */
async function say(message: string): Promise<void> {
  try {
    await withTimeout('message', 3000, () => nativeModule().toast(message));
  } catch {
    // The next message, or the marks themselves, will have to do.
  }
}

/**
 * A message that stays until it is dismissed, or a passing one if the box cannot be shown. Nothing
 * waits for the answer, so an ignored box never blocks the next Check.
 */
function tell(message: string): void {
  step('S4', 'message box', 120000, () => NativeUIUtils.showRattaDialog(message, 'Close', 'OK', true)).then(shown => {
    if (shown === undefined && report()?.steps.at(-1)?.error?.startsWith('[timeout]') !== true) {
      return say(message);
    }
  });
}

const save = () => step('S4', 'saveCurrentNote', 20000, async () => unwrap<boolean>(await PluginNoteAPI.saveCurrentNote()));
const reload = () => step('S4', 'reloadFile', 20000, async () => unwrap<boolean>(await PluginCommAPI.reloadFile()));

export async function check(from: 'toolbar' | 'view'): Promise<void> {
  if (busy) {
    await say('Still working. Please wait.');
    return;
  }
  busy = true;
  try {
    await findPrivateDir();
    await restoreReport();
    const r = report();
    if (!r?.notePath) {
      tell('Tap InkCross Spike in the toolbar and press Start first.');
      return;
    }
    const where = await step(
      'S4',
      'where are we',
      5000,
      async () => ({
        path: unwrap<string>(await PluginCommAPI.getCurrentFilePath()),
        page: unwrap<number>(await PluginCommAPI.getCurrentPageNum()),
      }),
      v => ({testNote: v.path === r.notePath, page: v.page}),
    );
    // The hard rule: never touch any note but our own.
    if (!where || where.path !== r.notePath) {
      tell('This is not the InkCross test page. Tap InkCross Spike to open it. Nothing was changed.');
      return;
    }
    if (where.page !== 0) {
      tell('Go back to the first page of the test note, then tap Spike Check again.');
      return;
    }
    note('S4', 'check started', {from, viewOpen});
    if (r.marksShown) {
      await secondCheck(r.notePath, from);
    } else {
      await firstCheck(r.notePath);
    }
  } catch (e) {
    note('S4', 'check stopped early', String(e));
    await saveReport();
    tell('The check stopped early. What it found is saved. Please carry on with the next step.');
  } finally {
    busy = false;
    try {
      PluginCommAPI.clearElementCache();
    } catch {
      // Only a tidy-up.
    }
  }
}

/** Do JavaScript timers run now? A native wait is the reference. */
async function probeTimers(): Promise<void> {
  const from = Date.now();
  let fired = -1;
  setTimeout(() => {
    fired = Date.now() - from;
  }, 200);
  await step('S4', 'JavaScript timer of 200 ms', 5000, async () => {
    await nativeModule().delay(1500);
    return {firedAfterMs: fired, nativeWaitMs: Date.now() - from, viewOpen};
  });
}

const summary = (elements: Element[]) => {
  const count: Record<string, number> = {};
  for (const e of elements) {
    const key = `type ${e.type}, layer ${e.layerNum}${e.stroke ? `, pen ${e.stroke.penType}` : ''}`;
    count[key] = (count[key] ?? 0) + 1;
  }
  return {total: elements.length, count};
};

async function firstCheck(path: string): Promise<void> {
  const r = report()!;
  const page = r.page as {width: number; height: number; grids: GridGeometry[]};
  await say('Checking. This takes up to two minutes. Please leave the page alone until a message appears.');
  await probeTimers();

  // S4: the parts of a real Check, one by one.
  await save();
  const elements = (await step('S4', 'getElements', 30000, () => readPage(path, 0), summary)) ?? [];
  await step('S4', 'getElementCounts', 5000, async () => unwrap(await PluginFileAPI.getElementCounts(path, 0)));
  const strokes = strokesOf(elements);
  const some = strokes.slice(0, 12);
  await step('S4', 'read 12 strokes one after another', 20000, () => readStrokes(some, 1, false), v => ({
    strokes: v.length,
    points: v.reduce((n, s) => n + s.xy.length / 2, 0),
  }));
  const fresh = strokes.slice(12, 24);
  await step('S4', 'read 12 more all at once', 20000, () => readStrokes(fresh, 12, false), v => ({
    strokes: v.length,
    points: v.reduce((n, s) => n + s.xy.length / 2, 0),
  }));
  const raw =
    (await step('S4', 'read every stroke in full', 60000, () => readStrokes(strokes, 12, true), v => ({strokes: v.length}))) ??
    (await step('S4', 'read every stroke, points only', 60000, () => readStrokes(strokes, 12, false), v => ({strokes: v.length}))) ??
    [];
  const others = elements.filter(e => !strokes.includes(e)).map(e => ({type: e.type, layer: e.layerNum, num: e.numInPage}));
  r.checks.push({kind: 'ink', at: new Date().toISOString(), hash: inkHash(raw), strokes: raw, others});
  note('S5', 'strokes per grid', perGrid(raw, page.grids));
  await saveReport();

  await step('S6', 'our own reader', 60000, async () => tryOwnReader(raw, page.grids));
  await saveReport();
  await probeRecognition(strokes, raw, page);
  await saveReport();

  await drawMarks(path, page.grids, inkHash(raw));
  await saveReport();
  const count = raw.filter(s => squareOf(s, page.grids)).length;
  tell(
    `Read ${count} strokes. Look for small triangles in A, M and Y of grid 1, and question marks in F and L of grid 2. ` +
      'Then tap Spike Check once more. The marks should go and your writing should stay.',
  );
}

function perGrid(raw: RawStroke[], grids: GridGeometry[]) {
  const count = {grid1: 0, grid2: 0, grid3: 0, elsewhere: 0, outsidePage: 0};
  const names = ['grid1', 'grid2', 'grid3'] as const;
  for (const s of raw) {
    const at = squareOf(s, grids);
    const b = bounds(s.xy);
    if (at) {
      count[names[at.grid]!]++;
    } else {
      count.elsewhere++;
    }
    if (b && (b.right > 3000 || b.bottom > 4000)) {
      count.outsidePage++;
    }
  }
  return count;
}

/** S6: the tablet's own recogniser on letters, rows and words we know the answer to. */
async function probeRecognition(
  strokes: Element[],
  raw: RawStroke[],
  page: {width: number; height: number; grids: GridGeometry[]},
): Promise<void> {
  const inSquare = new Map<string, Element[]>();
  raw.forEach((s, i) => {
    const at = squareOf(s, page.grids);
    if (at) {
      const key = `${at.grid}:${at.cell}`;
      inSquare.set(key, [...(inSquare.get(key) ?? []), strokes[i]!]);
    }
  });
  const size = {width: page.width, height: page.height};
  const until = Date.now() + 60000;
  const ask = async (what: string, grid: number, cells: number[]) => {
    const ink = cells.flatMap(c => inSquare.get(`${grid}:${c}`) ?? []);
    if (!ink.length || Date.now() > until) {
      return;
    }
    const expected = cells.map(c => GRID_LETTERS[grid]![c]).join('');
    await step('S6', what, 15000, async () => unwrap<string>(await PluginCommAPI.recognizeElements(ink, size)), read => ({
      expected,
      read,
      strokes: ink.length,
    }));
  };
  const row = (n: number) => [0, 1, 2, 3, 4].map(c => n * 5 + c);
  await ask('one letter, first call', 0, [0]);
  for (let n = 0; n < 5; n++) {
    await ask('one word', 2, row(n));
  }
  await ask('one row of unrelated letters', 0, row(1));
  await ask('one row of unrelated letters', 1, row(3));
  for (const c of [3, 6, 8, 11, 14, 16, 18, 22]) {
    await ask('one letter', 0, [c]);
  }
  await ask('a whole grid', 2, [...Array(25).keys()]);
}

const TRIANGLES = [0, 12, 24];

/** S7. Marks go on a layer of their own if the tablet allows it, and on the main layer if not. */
async function drawMarks(path: string, grids: GridGeometry[], before: string): Promise<void> {
  const r = report()!;
  const layers = () => PluginFileAPI.getLayers(path, 0).then(v => unwrap(v));
  const found = await step('S7', 'layers before', 5000, layers);
  // Clearing the marks leaves our layer behind, and adding it twice is refused with error 805.
  const ours = Array.isArray(found) && found.some(l => l?.layerId === 1 && l?.name === 'InkCross');
  const added =
    ours ||
    (await step('S7', 'insertLayer', 15000, async () =>
      unwrap<boolean>(await PluginFileAPI.insertLayer(path, 0, {layerId: 1, name: 'InkCross', isCurrentLayer: false, isVisible: true})),
    ));
  if (added && !ours) {
    await reload();
    await step('S7', 'layers after insertLayer', 5000, layers);
  }
  for (const layer of added ? [1, 0] : [0]) {
    const drawn = await step('S7', `draw marks on layer ${layer}`, 30000, async () => {
      const marks = await Promise.all([
        ...TRIANGLES.map(c => lineElement(trianglePath(grids[0]!, c), 0, layer)),
        lineElement(questionPath(grids[1]!, 4), 0, layer),
      ]);
      return unwrap<boolean>(await PluginCommAPI.insertPageElements(marks, 0, layer));
    });
    if (drawn === undefined || drawn === false) {
      continue;
    }
    await step('S7', `draw a text mark on layer ${layer}`, 15000, async () =>
      unwrap<boolean>(await PluginCommAPI.insertPageElements([await textElement('?', grids[1]!, 10, 0, layer)], 0, layer)),
    );
    r.marksShown = true;
    (r.page as Record<string, unknown>).markLayer = layer;
    break;
  }
  await save();
  await reload();
  await step('S7', 'layers after drawing', 5000, layers);
  await compareInk(path, 'after drawing marks', before);
}

/** The one thing a mark must never do is change the owner's ink. */
async function compareInk(path: string, when: string, before: string): Promise<Element[]> {
  const elements = (await step('S7', `read the page ${when}`, 30000, () => readPage(path, 0), summary)) ?? [];
  await step('S7', `ink ${when}`, 60000, async () => {
    const ink = await readStrokes(strokesOf(elements).filter(e => !isMark(e)), 12, false);
    const marks = elements.filter(isMark);
    return {
      unchanged: inkHash(ink) === before,
      strokes: ink.length,
      marks: marks.map(m => ({type: m.type, layer: m.layerNum, num: m.numInPage, userData: m.userData})),
    };
  });
  return elements;
}

async function secondCheck(path: string, from: 'toolbar' | 'view'): Promise<void> {
  const r = report()!;
  const layer = Number((r.page as Record<string, unknown>).markLayer ?? 1);
  await say('Clearing the marks. Please wait.');
  await save();
  const elements = (await step('S7', 'read the page before clearing', 30000, () => readPage(path, 0), summary)) ?? [];
  const ink = await step(
    'S7',
    'ink before clearing',
    60000,
    () => readStrokes(strokesOf(elements).filter(e => !isMark(e)), 12, true),
    v => ({strokes: v.length}),
  );
  const before = inkHash(ink ?? []);
  r.checks.push({kind: 'ink', at: new Date().toISOString(), hash: before, strokes: ink ?? []});

  let cleared: boolean | undefined;
  if (layer > 0) {
    cleared = await step('S7', 'clearLayerElements', 15000, async () =>
      unwrap<boolean>(await PluginFileAPI.clearLayerElements(path, 0, layer)),
    );
  }
  if (!cleared) {
    const nums = elements.filter(isMark).map(e => e.numInPage);
    if (nums.length) {
      cleared = await step('S7', 'deletePageElements by tag', 15000, async () =>
        unwrap<boolean>(await PluginCommAPI.deletePageElements(nums, 0, layer)),
      );
      await save();
    }
  }
  await reload();
  const after = await compareInk(path, 'after clearing marks', before);
  if (cleared && !after.some(isMark)) {
    r.marksShown = false;
  }
  await step('S7', 'layers after clearing', 5000, () => PluginFileAPI.getLayers(path, 0).then(v => unwrap(v)));
  await keepPicture(path);
  r.answers.checksDone = 'both';
  await saveReport();
  tellView();
  if (from === 'view') {
    return;
  }
  await say('Done. One last step: a few short questions.');
  const shown = await step('S4', 'open our view from Check', 10000, () => PluginManager.showPluginView());
  await saveReport();
  if (!shown) {
    tell('Done. Now tap InkCross Spike in the toolbar and answer the short questions.');
  }
}

/** A picture of the finished page helps when the numbers look odd. */
async function keepPicture(path: string): Promise<void> {
  const r = report()!;
  const png = r.reportPath.replace(/\.json$/, '.png');
  await step('S5', 'picture of the finished page', 20000, async () => {
    unwrap(await PluginFileAPI.generateNotePng({notePath: path, page: 0, times: 1, pngPath: png, type: 1}));
    const base64 = await nativeModule().readBase64(png);
    if (base64 && base64.length < 600000) {
      (r.page as Record<string, unknown>).finishedPng = base64;
    }
    return {bytes: base64 ? Math.round(base64.length * 0.75) : 0};
  });
}

/** The host's own account of the view opening and closing. */
export function onViewState(state: unknown): void {
  if (report() && !report()!.answers.checksDone) {
    note('S4', 'view state', state);
  }
  tellView();
}

/** S8: what arrives at pen-up, to compare with what is saved. Only ever for our own test note. */
export async function onPenUp(elements: unknown): Promise<void> {
  const r = report();
  if (!r?.notePath || r.answers.checksDone || busy || r.penLog.length >= 600 || !Array.isArray(elements)) {
    return;
  }
  const at = Date.now();
  try {
    if (unwrap<string>(await PluginCommAPI.getCurrentFilePath()) !== r.notePath) {
      return;
    }
    const strokes = [];
    for (const e of elements as Element[]) {
      if (e?.type === 0 && e.stroke) {
        const raw = await readStroke(e, false);
        strokes.push({num: raw.num, layer: raw.layer, status: raw.status, penType: raw.penType, points: raw.xy.length / 2, box: bounds(raw.xy)});
      } else {
        strokes.push({type: e?.type});
      }
    }
    r.penLog.push({t: at, took: Date.now() - at, strokes});
  } catch (e) {
    r.penLog.push({t: at, error: String(e)});
  }
}

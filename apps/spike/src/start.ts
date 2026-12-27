import {FileUtils, PluginCommAPI, PluginFileAPI, PluginManager} from 'sn-plugin-lib';
import sdk from 'sn-plugin-lib/package.json';

import {probeDownload} from './download';
import {expectedFontPath, type Face} from './fonts';
import {HostError, unwrap, withTimeout} from './host';
import {openJournal} from './journal';
import {nativeModule, type FontPaths, type ImageMatch, type InkCrossNative} from './native';
import {beginReport, note, report, saveReport, stamp, step, setPrivateDir} from './report';
import {buildTestPage} from './testPage';
import {samplePages} from './samplePages';
import config from '../PluginConfig.json';

export const STORAGE = '/storage/emulated/0';

const VERSION = `${config.versionName}-${config.versionCode}`;

const PERMISSIONS = [
  ['plugin.permission.FILE:READ', 'To read the test note you write in.'],
  ['plugin.permission.FILE:WRITE', 'To create the test note and save the results.'],
  ['plugin.permission.INTERNET', 'To test downloading one small file.'],
] as const;

export interface StartResult {
  ok: boolean;
  /** One plain sentence for the screen. */
  message: string;
}

export async function findPrivateDir(): Promise<string> {
  const dir = await withTimeout('plugin folder', 5000, () => PluginManager.getPluginDirPath());
  if (!dir) {
    throw new HostError('no-dir', 'The plugin folder is unknown.');
  }
  setPrivateDir(dir);
  await openJournal(dir, VERSION);
  return dir;
}

async function askPermissions(): Promise<string[]> {
  const refused: string[] = [];
  for (const [name, why] of PERMISSIONS) {
    // The owner needs time to read, so this wait is long.
    const answer = await step('files', `permission ${name}`, 180000, async () => {
      const before = await PluginManager.hasPermission(name);
      const after = before > 0 ? before : await PluginManager.requestPermission(name, why);
      return {before, after};
    });
    if (!answer || answer.after <= 0) {
      refused.push(name);
    }
  }
  return refused;
}

/** Bundled files land in the plugin folder. Where exactly is one of the things being tested. */
async function findFonts(dir: string): Promise<FontPaths> {
  const find = async (face: Face): Promise<string> => {
    const flat = `assets_fonts_liberationsans${face.toLowerCase()}.ttf`;
    const options = [
      expectedFontPath(face),
      `${dir}/raw/${flat}`,
      `${dir}/assets/fonts/LiberationSans-${face}.ttf`,
      `${dir}/drawable-mdpi/${flat}`,
      `${dir}/${flat}`,
    ];
    for (const path of options) {
      if (path.startsWith('/') && (await FileUtils.exists(path))) {
        return path;
      }
    }
    return '';
  };
  const [regular, bold, italic, boldItalic] = await Promise.all((['Regular', 'Bold', 'Italic', 'BoldItalic'] as const).map(find));
  return {regular: regular!, bold: bold!, italic: italic!, boldItalic: boldItalic!};
}

const matches = (m: ImageMatch | undefined) => !!m && m.sameSize && (m.fractionOver64 ?? 1) < 0.0005;

async function pageSize(path: string, page: number) {
  const s = unwrap<{width: number; height: number}>(await PluginFileAPI.getPageSize(path, page));
  if (!(s?.width > 0 && s?.height > 0)) {
    throw new HostError('no-size', `The page size came back as ${JSON.stringify(s)}.`);
  }
  return s;
}

/** Does the note's own copy of its background match what we drew, pixel for pixel? */
async function compareBackground(probe: string, notePath: string, page: number, png: string, dir: string) {
  const seen = `${dir}/seen-background-${page}.png`;
  await step(probe, `export background of page ${page + 1}`, 20000, async () =>
    unwrap(await PluginFileAPI.generateNoteTemplatePng(notePath, page, seen)),
  );
  const template = await step(probe, `background of page ${page + 1} matches`, 20000, () =>
    nativeModule().compareImages(png, seen),
  );
  const full = `${dir}/seen-page-${page}.png`;
  await step(probe, `export page ${page + 1}`, 20000, async () =>
    unwrap(await PluginFileAPI.generateNotePng({notePath, page, times: 1, pngPath: full, type: 1})),
  );
  const whole = await step(probe, `page ${page + 1} matches`, 20000, () => nativeModule().compareImages(png, full));
  return matches(template) || matches(whole);
}

/** Puts a picture on a page as an ordinary element, for when a page background is refused. */
async function insertPicture(notePath: string, page: number, png: string, width: number, height: number) {
  const element = unwrap<any>(await PluginCommAPI.createElement(200));
  element.pageNum = page;
  element.layerNum = 0;
  element.userData = 'inkcross:page';
  element.picture = {picturePath: png, rect: {left: 0, top: 0, right: width, bottom: height}};
  return unwrap(await PluginFileAPI.insertElements(notePath, page, [element]));
}

export async function startTest(): Promise<StartResult> {
  let dir: string;
  let native: InkCrossNative;
  try {
    native = nativeModule();
    dir = await findPrivateDir();
  } catch (e) {
    return {ok: false, message: `${(e as Error).message} Please send a photo of this screen.`};
  }
  beginReport(STORAGE, `${config.versionName} (${config.versionCode})`);

  const refused = await askPermissions();
  if (refused.some(p => p.includes('FILE'))) {
    await saveReport();
    return {ok: false, message: 'The test needs file permission. Tap Start and choose Always allow.'};
  }

  // S1
  note('S1', 'sn-plugin-lib', sdk.version);
  await step('S1', 'device', 5000, () => native.deviceInfo());
  await step('S1', 'why the plugin host last stopped', 5000, () => native.lastExits());
  await step('S1', 'device type', 5000, () => PluginManager.getDeviceType());
  const here = await step(
    'S1',
    'current note',
    5000,
    async () => ({
      path: unwrap<string>(await PluginCommAPI.getCurrentFilePath()),
      page: unwrap<number>(await PluginCommAPI.getCurrentPageNum()),
    }),
    // The owner's note names are none of our business.
    v => ({type: v.path.slice(v.path.lastIndexOf('.')), inNoteFolder: v.path.startsWith(`${STORAGE}/Note/`)}),
  );
  const size = here && (await step('S1', 'page size of the open note', 5000, () => pageSize(here.path, here.page)));
  const templates = await step(
    'S1',
    'system templates',
    5000,
    async () => unwrap<{name: string}[]>(await PluginCommAPI.getNoteSystemTemplates()),
    v => v.map(t => t?.name).slice(0, 40),
  );
  const width = size?.width ?? 1404;
  const height = size?.height ?? 1872;

  // From here on something is in Document, whatever happens next.
  await saveReport();

  // S2
  const fonts = (await step('S2', 'fonts', 5000, () => findFonts(dir))) ?? {regular: '', bold: '', italic: '', boldItalic: ''};
  const page = buildTestPage(width, height);
  report()!.page = {width, height, grids: page.grids, crosses: page.crosses, undoBox: page.undoBox};
  const name = stamp(new Date());
  const folders = [`${STORAGE}/Document/Crosswords/Debug`, `${STORAGE}/MyStyle`, dir];
  const pngs: string[] = [];
  const notePath = `${STORAGE}/Note/Crosswords/InkCross test ${name}.note`;
  await step('S2', 'make note folder', 5000, () => FileUtils.makeDir(`${STORAGE}/Note/Crosswords`));

  let made = false;
  for (const folder of folders) {
    const png = `${folder}/inkcross-test-${name}-1.png`;
    const drawn = await step('S2', `draw page 1 into ${folder.replace(dir, 'plugin folder')}`, 30000, () =>
      native.renderPng(JSON.stringify(page.drawing), JSON.stringify(fonts), png),
    );
    if (!drawn) {
      continue;
    }
    pngs[0] = png;
    const created = await step('S2', 'createNote with our picture', 30000, async () =>
      unwrap<boolean>(await PluginFileAPI.createNote({notePath, template: png, mode: 0, isPortrait: true})),
    );
    made = created === true && (await FileUtils.exists(notePath).catch(() => false));
    if (made) {
      break;
    }
  }

  let exact = false;
  if (made) {
    await step('S2', 'page size of the new note', 5000, () => pageSize(notePath, 0));
    exact = await compareBackground('S2', notePath, 0, pngs[0]!, dir);
  }
  note('S2', 'background is ours, 1:1', exact);
  if (!exact && pngs[0]) {
    // The page size is known to be right, so a picture element with an exact rectangle is next.
    if (!made) {
      const plain = templates?.find(t => /blank|white/i.test(t?.name ?? ''))?.name ?? templates?.[0]?.name ?? 'style_white';
      const created = await step('S2', `createNote with ${plain}`, 30000, async () =>
        unwrap<boolean>(await PluginFileAPI.createNote({notePath, template: plain, mode: 0, isPortrait: true})),
      );
      made = created === true;
    }
    if (made) {
      const placed = await step('S2', 'picture element', 30000, () => insertPicture(notePath, 0, pngs[0]!, width, height));
      if (placed !== undefined) {
        exact = await compareBackground('S2', notePath, 0, pngs[0], dir);
        note('S2', 'picture element is 1:1', exact);
      }
    }
  }
  if (!made) {
    await probeDownload();
    await saveReport();
    return {ok: false, message: 'The tablet would not create the test note. The results so far are saved.'};
  }
  report()!.notePath = notePath;
  report()!.marksShown = false;
  await saveReport();

  // S3
  const folder = pngs[0]!.slice(0, pngs[0]!.lastIndexOf('/'));
  const more = (await step('S3', 'lay out the sample crossword', 60000, () => samplePages(width, height, fonts), v => v.facts))?.pages ?? [];
  for (let i = 0; i < more.length; i++) {
    const n = i + 1;
    const png = `${folder}/inkcross-test-${name}-${n + 1}.png`;
    const drawn = await step('S3', `draw page ${n + 1}`, 30000, () =>
      native.renderPng(JSON.stringify(more[i]), JSON.stringify(fonts), png),
    );
    const added =
      drawn &&
      (await step('S3', `insertNotePage ${n + 1} with our picture`, 30000, async () =>
        unwrap<boolean>(await PluginFileAPI.insertNotePage({notePath, page: n, template: png})),
      ));
    const count = await step('S3', 'pages in the note', 5000, async () =>
      unwrap<number>(await PluginFileAPI.getNoteTotalPageNum(notePath)),
    );
    if (!added || (count ?? 0) <= n) {
      break;
    }
    note('S3', `page ${n + 1} is ours, 1:1`, await compareBackground('S3', notePath, n, png, dir));
  }

  // Phase 3 must know whether the note keeps its own copy of the picture.
  await step('S2', 'background survives without the picture file', 40000, async () => {
    const png = pngs[0]!;
    const aside = png.replace('.png', '-aside.png');
    const seen = `${dir}/seen-without-file.png`;
    await FileUtils.renameToFile(png, aside);
    try {
      const made2 = unwrap(await PluginFileAPI.generateNoteTemplatePng(notePath, 0, seen));
      return {made: made2, match: await native.compareImages(aside, seen)};
    } finally {
      await FileUtils.renameToFile(aside, png);
    }
  });

  // One thing at a time, so that the journal always knows which step was running.
  await probeDownload();
  const saved = await saveReport();
  return saved
    ? {ok: true, message: 'The test page is ready.'}
    : {ok: true, message: 'The test page is ready, but results could not be saved to Document yet.'};
}

export async function openTestNote(): Promise<boolean> {
  const path = report()?.notePath;
  if (!path) {
    return false;
  }
  const opened = await step('S2', 'openFile', 15000, async () => unwrap<boolean>(await PluginFileAPI.openFile(path, 0)));
  if (opened) {
    await PluginManager.closePluginView().catch(() => false);
  }
  await saveReport();
  return !!opened;
}

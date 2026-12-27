import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

import {cellBox, type GridGeometry} from '@inkcross/core';

import {unfinished} from '../src/journal';
import {FakeTablet, type Behaviour} from './fakeTablet';

type Modules = {
  start: typeof import('../src/start');
  check: typeof import('../src/check');
  report: typeof import('../src/report');
};

function boot(tablet: FakeTablet): Modules {
  jest.resetModules();
  tablet.closed = false;
  const sdk = Object.fromEntries(Object.entries(tablet.sdk).map(([name, part]) => [name, tablet.mortal(part)]));
  jest.doMock('sn-plugin-lib', () => sdk);
  jest.doMock('../src/fonts', () => ({expectedFontPath: () => ''}));
  jest.doMock('react-native', () => ({NativeModules: {InkCrossNative: tablet.mortal(tablet.native)}}));
  return {start: require('../src/start'), check: require('../src/check'), report: require('../src/report')};
}

/** Runs to the end while time passes at once, whatever the code waits for. */
async function run<T>(work: Promise<T>): Promise<T> {
  let done = false;
  const finished = work.finally(() => {
    done = true;
  });
  finished.catch(() => undefined);
  while (!done) {
    await jest.advanceTimersByTimeAsync(500);
  }
  return finished;
}

function writeInGrids(tablet: FakeTablet, grids: GridGeometry[]) {
  for (const g of grids) {
    for (let i = 0; i < g.rows * g.cols; i++) {
      const b = cellBox(g, i);
      tablet.write([
        {x: b.left + 15, y: b.top + 15},
        {x: b.right - 15, y: b.bottom - 15},
      ]);
    }
  }
}

const reportFile = (tablet: FakeTablet) => {
  // The newest one: its name holds the minute, and a full minute can pass during a test.
  const path = [...tablet.files.keys()].filter(p => /Document\/Crosswords\/Debug\/spike-.*\.json$/.test(p)).pop();
  return path ? JSON.parse(tablet.files.get(path)!) : null;
};
const find = (r: any, name: string) => r.steps.find((s: any) => s.name.includes(name));

beforeEach(() => {
  jest.useFakeTimers();
  (globalThis as any).XMLHttpRequest = class {
    onerror = () => undefined;
    open() {}
    setRequestHeader() {}
    send() {
      setTimeout(() => this.onerror(), 10);
    }
  };
});
afterEach(() => jest.useRealTimers());

async function wholeTest(how: Behaviour) {
  const tablet = new FakeTablet(how);
  const m = boot(tablet);
  const started = await run(m.start.startTest());
  expect(started.ok).toBe(true);
  expect(await run(m.start.openTestNote())).toBe(true);
  writeInGrids(tablet, (m.report.report()!.page as any).grids);
  const ink = tablet.elements.map(e => e.uuid);
  await run(m.check.check('toolbar'));
  const marked = tablet.elements.length;
  await run(m.check.check('toolbar'));
  expect(tablet.elements.map(e => e.uuid)).toEqual(ink);
  return {tablet, m, marked, ink, result: reportFile(tablet)};
}

test('a whole test on a tablet where everything works', async () => {
  const {tablet, marked, ink, result} = await wholeTest({});
  expect(marked).toBe(ink.length + 5);
  expect(result.checks).toHaveLength(2);
  expect(result.checks[0].strokes).toHaveLength(75);
  expect(result.checks[0].hash).toBe(result.checks[1].hash);
  expect(find(result, 'ink after drawing marks').value).toMatchObject({unchanged: true, strokes: 75});
  expect(find(result, 'ink after clearing marks').value).toMatchObject({unchanged: true, marks: []});
  expect(find(result, 'one word').value).toMatchObject({expected: 'QUICK', strokes: 5});
  expect(find(result, 'strokes per grid').value).toMatchObject({grid1: 25, grid2: 25, grid3: 25, elsewhere: 0});
  expect(tablet.viewShown).toBe(1);
  // Only the test note is ever read or changed, and no other note is named in what is sent back.
  expect(new Set(tablet.touched)).toEqual(new Set([tablet.notePath]));
  expect(JSON.stringify(result)).not.toContain('Private diary');
});

test('no custom page background, no extra pages, no layers and no Wi-Fi', async () => {
  const {result, marked, ink} = await wholeTest({
    refuseCustomTemplate: true,
    refuseInsertPage: true,
    refuseLayers: true,
    offline: true,
  });
  expect(marked).toBe(ink.length + 5);
  expect(find(result, 'picture element').ok).toBe(true);
  expect(find(result, 'insertNotePage')).toMatchObject({ok: false, error: '[100] template not found'});
  expect(find(result, 'deletePageElements by tag').ok).toBe(true);
  expect(find(result, 'download with Kotlin').ok).toBe(false);
});

test('a recogniser that never answers does not stop the test', async () => {
  const {result} = await wholeTest({recogniserHangs: true});
  expect(find(result, 'one letter').error).toMatch(/did not finish/);
  expect(find(result, 'draw marks on layer 1').ok).toBe(true);
});

test('results still reach Document when our own code may not write there', async () => {
  const {result} = await wholeTest({sharedWriteFails: true});
  expect(result.checks).toHaveLength(2);
  expect(find(result, 'direct write to Document').ok).toBe(false);
});

test('without file permission nothing is made and the owner is told what to do', async () => {
  const tablet = new FakeTablet({refusePermission: true});
  const m = boot(tablet);
  const started = await run(m.start.startTest());
  expect(started).toMatchObject({ok: false, message: expect.stringContaining('Always allow')});
  expect(tablet.notePath).toBe('');
});

test('Check refuses any other note and changes nothing', async () => {
  const tablet = new FakeTablet();
  const m = boot(tablet);
  await run(m.check.check('toolbar'));
  expect(tablet.messages.at(-1)).toContain('press Start first');
  await run(m.start.startTest());
  tablet.touched = [];
  tablet.openPath = '/storage/emulated/0/Note/Private diary.note';
  await run(m.check.check('toolbar'));
  expect(tablet.messages.at(-1)).toContain('not the InkCross test page');
  expect(tablet.touched).toEqual([]);
});

test('Check finds its test again after the plugin has been restarted', async () => {
  const tablet = new FakeTablet();
  let m = boot(tablet);
  await run(m.start.startTest());
  await run(m.start.openTestNote());
  writeInGrids(tablet, (m.report.report()!.page as any).grids);
  m = boot(tablet);
  await run(m.check.check('toolbar'));
  expect(reportFile(tablet).checks).toHaveLength(1);
});

test('pen strokes are logged in the test note and nowhere else', async () => {
  const tablet = new FakeTablet();
  const m = boot(tablet);
  await run(m.start.startTest());
  const stroke = tablet.write([{x: 1, y: 2}]);
  await run(m.check.onPenUp([stroke]));
  expect(m.report.report()!.penLog).toHaveLength(0);
  await run(m.start.openTestNote());
  await run(m.check.onPenUp([stroke, stroke]));
  expect(m.report.report()!.penLog).toHaveLength(1);
  expect(m.report.report()!.penLog[0]).toMatchObject({strokes: [{points: 1}, {points: 1}]});
});

test('without the native module the owner is told, not left waiting', async () => {
  const tablet = new FakeTablet();
  jest.resetModules();
  jest.doMock('sn-plugin-lib', () => tablet.sdk);
  jest.doMock('../src/fonts', () => ({expectedFontPath: () => ''}));
  jest.doMock('react-native', () => ({NativeModules: {}}));
  const start: Modules['start'] = require('../src/start');
  const result = await run(start.startTest());
  expect(result.ok).toBe(false);
  expect(result.message).toContain('native part');
});

/** Presses Start, and again after each time the tablet closes the plugin, like a patient owner. */
async function startUntilDone(tablet: FakeTablet) {
  for (let loads = 1; loads <= 6; loads++) {
    const m = boot(tablet);
    let result: Awaited<ReturnType<Modules['start']['startTest']>> | undefined;
    m.start.startTest().then(r => (result = r));
    for (let i = 0; i < 400 && !result && !tablet.closed; i++) {
      await jest.advanceTimersByTimeAsync(500);
    }
    if (result) {
      return {m, result, loads};
    }
  }
  throw new Error('the test never got to its end');
}

const custom = (args: any[]) => String(args[0]?.template).includes('/');
test.each<[string, number, string, NonNullable<Behaviour['closesPlugin']>]>([
  ['the page size', 2, 'S1 page size of the open note', call => call === 'getPageSize'],
  ['the list of templates', 2, 'S1 system templates', call => call === 'getNoteSystemTemplates'],
  ['a note with our picture', 2, 'S2 createNote with our picture', (call, args) => call === 'createNote' && custom(args)],
  ['a page with our picture', 2, 'S3 insertNotePage 2 with our picture', call => call === 'insertNotePage'],
  ['a direct write to Document', 2, 'files direct write to Document', (call, args) => call === 'writeText' && args[0].startsWith('/storage/')],
  ['the download', 2, 'S9 download with Kotlin', call => call === 'download'],
])('if the tablet closes the plugin at %s, the next Start goes on without it', async (_, loads, step, closesPlugin) => {
  const tablet = new FakeTablet({closesPlugin});
  const done = await startUntilDone(tablet);
  expect(done.result.ok).toBe(true);
  // getPageSize is asked in more than one place, and each place has to be found once.
  expect(done.loads).toBeGreaterThanOrEqual(loads);
  const result = reportFile(tablet);
  expect(result.earlier).toContain(`> ${step}\n`);
  expect(result.steps.some((s: any) => step.endsWith(s.name) && /before/.test(s.error ?? ''))).toBe(true);
  expect(await run(done.m.start.openTestNote())).toBe(true);
});

test('if no note can be made at all, the results so far still reach Document', async () => {
  const tablet = new FakeTablet({closesPlugin: call => call === 'createNote'});
  const {result, loads} = await startUntilDone(tablet);
  expect(loads).toBe(3);
  expect(result).toMatchObject({ok: false, message: expect.stringContaining('would not create')});
  expect(find(reportFile(tablet), 'device').ok).toBe(true);
});

test('the journal blames only a step that never ended, in this version, and never a question', async () => {
  const text = '= 1-2 x\n> S1 a\n= 1-3 x\n> S1 b\n< S1 b\n> S2 c\n= 1-3 y\n> S2 d\n< S2 d\n';
  expect(unfinished(text, '1-3')).toEqual(['S2 c']);
  expect(unfinished('', '1-3')).toEqual([]);
  const tablet: FakeTablet = new FakeTablet({closesPlugin: (call, args) => call === 'requestPermission' && args[0].includes('INTERNET') && !tablet.files.has('asked')});
  const first = boot(tablet);
  first.start.startTest();
  await jest.advanceTimersByTimeAsync(5000);
  expect(tablet.closed).toBe(true);
  tablet.files.set('asked', 'yes');
  const again = await run(boot(tablet).start.startTest());
  expect(again.ok).toBe(true);
  expect(find(reportFile(tablet), 'plugin.permission.INTERNET').ok).toBe(true);
});

test('no SDK call that throws where nothing can catch it when there is no activity', () => {
  const java = readFileSync(
    join(__dirname, '../node_modules/sn-plugin-lib/android/src/main/java/com/ratta/supernote/pluginlib/modules/RTNFileModule.java'),
    'utf8',
  );
  const unsafe = java
    .split(/@Override/)
    .filter(m => m.includes('getCurrentActivity()'))
    .map(m => /public void (\w+)\(/.exec(m)![1]!);
  expect(unsafe).toContain('getExternalDirPath');
  const src = join(__dirname, '../src');
  const ours = readdirSync(src).map(f => readFileSync(join(src, f), 'utf8')).join('\n');
  expect(unsafe.filter(name => ours.includes(`.${name}(`))).toEqual([]);
});

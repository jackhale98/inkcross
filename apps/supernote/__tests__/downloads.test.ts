import {readFileSync} from 'fs';
import {join} from 'path';

import {FakeTablet, PRIVATE, STORAGE, type Behaviour} from './fakeTablet';

const fixture = (name: string) => new Uint8Array(readFileSync(join(__dirname, '../../../packages/core/test/fixtures', name)));
const BACKUP = `${STORAGE}/Document/Crosswords/Backup`;
const QUIGLEY = 'https://brendanemmettquigley.com';
const PIT = 'https://thepuzzlepit.com';
const KEGLER = 'https://kegler.gitlab.io/Block_style/';

/** The app as it is after the tablet loads the plugin. The tablet keeps its files between loads. */
async function load(tablet: FakeTablet, day = 27) {
  jest.resetModules();
  jest.doMock('react-native', () => ({NativeModules: {InkCrossNative: tablet.native}, Image: {resolveAssetSource: () => ({uri: ''})}}));
  jest.doMock('sn-plugin-lib', () => tablet.sdk);
  const {LibraryApp}: typeof import('../src/library/LibraryApp') = require('../src/library/LibraryApp');
  const {SupernoteHost}: typeof import('../src/host/SupernoteHost') = require('../src/host/SupernoteHost');
  const clock = {minutes: 0};
  const app = new LibraryApp(new SupernoteHost(), '0.1.0-4', () => new Date(2026, 11, day, 10, clock.minutes));
  await app.start();
  return Object.assign(app, {clock});
}
type App = Awaited<ReturnType<typeof load>>;

const item = (file: string, date: string) => `<item><title>Puzzle ${file}</title><pubDate>${date}</pubDate><description><![CDATA[<a href="${file}">PUZ</a>]]></description></item>`;
function web(tablet: FakeTablet) {
  tablet.web.set(`${QUIGLEY}/feed/`, `<rss>${item('/files/2.puz', 'Thu, 24 Dec 2026 13:00:44 +0000')}${item('/files/1.puz', 'Mon, 21 Dec 2026 13:20:35 +0000')}${item('/files/0.puz', 'Thu, 17 Dec 2026 13:20:35 +0000')}</rss>`);
  tablet.web.set(`${QUIGLEY}/files/2.puz`, fixture('fifteen.puz'));
  tablet.web.set(`${QUIGLEY}/files/1.puz`, fixture('nine.puz'));
  tablet.web.set(`${PIT}/feed/`, `<rss>${item('/83.puz', 'Mon, 21 Dec 2026 06:00:00 +0000')}</rss>`);
  tablet.web.set(`${PIT}/83.puz`, fixture('five.puz'));
}
async function ready(how: Behaviour = {}, ...on: string[]) {
  const tablet = new FakeTablet(how);
  web(tablet);
  const app = await load(tablet);
  for (const id of on) {
    await app.downloads.turn(id, true);
  }
  return {tablet, app};
}
async function today(app: App): Promise<string[]> {
  const t = await app.downloads.today();
  if (t.kind !== 'done') {
    throw new Error(`asked about ${t.count}`);
  }
  return t.lines;
}
const titles = (app: App) => app.library.entries.map(e => e.title).sort();
const ALL = ['First Page', 'Lunch Break', 'Tiny One'];

test('nothing goes online before the owner asks, and then only where they said', async () => {
  const {tablet, app} = await ready();
  expect(app.downloads.anyOn).toBe(false);
  expect(tablet.requests).toEqual([]);
  await app.downloads.turn('quigley', true);
  expect(tablet.requests).toEqual([]);
  expect(await today(app)).toEqual(['Got 2 puzzles.']);
  expect(tablet.requests.map(r => r.url)).toEqual([`${QUIGLEY}/feed/`, `${QUIGLEY}/files/2.puz`, `${QUIGLEY}/files/1.puz`]);
  expect(tablet.requests.every(r => r.headers['User-Agent'] === 'InkCross/0.1 (personal crossword app)')).toBe(true);
  expect(titles(app)).toEqual(['First Page', 'Lunch Break']);
  expect(app.library.entries[0]).toMatchObject({sourceId: 'quigley', date: '2026-12-24'});
  // Files were never needed, so the tablet did not ask about them.
  expect(tablet.asked).toBe(1);
});

test('a deleted puzzle stays away, unless the owner types its very address', async () => {
  const {tablet, app} = await ready({}, 'quigley');
  tablet.granted = true;
  await today(app);
  const {id} = app.library.entries.find(e => e.title === 'Lunch Break')!;
  await app.remove([id]);
  expect(await today(app)).toEqual(['No new puzzles today.']);
  // Even if InkCross no longer knows that it had this one.
  app.downloads.memory.had = {};
  expect(await today(app)).toEqual(['2 puzzles came that you already had, or had deleted.']);
  expect(titles(app)).toEqual(['First Page']);
  expect(await app.downloads.add(`${QUIGLEY}/files/1.puz`)).toMatchObject({ok: true});
  expect(titles(app)).toEqual(['First Page', 'Lunch Break']);
  // An archived one leaves the archive.
  await app.archive([id], true);
  app.downloads.memory.had = {};
  await today(app);
  expect(app.library.entries.find(e => e.id === id)!.archived).toBe(true);
  await app.downloads.add(`${QUIGLEY}/files/1.puz`);
  expect(app.library.entries.find(e => e.id === id)!.archived).toBeUndefined();
});

test('a puzzle is downloaded once, also after a restart and a new install', async () => {
  const {tablet, app} = await ready({}, 'quigley', 'puzzle-pit');
  tablet.granted = true;
  expect(await today(app)).toEqual(['Got 3 puzzles.']);
  tablet.requests = [];
  expect(await today(app)).toEqual(['No new puzzles today.']);
  const again = await load(tablet, 28);
  expect(await today(again)).toEqual(['No new puzzles today.']);
  // The plugin's own folder is gone, and the copy is left.
  tablet.under(`${PRIVATE}/library`).forEach(p => tablet.files.delete(p));
  const fresh = await load(tablet, 28);
  expect(titles(fresh)).toEqual(ALL);
  expect(fresh.downloads.anyOn).toBe(true);
  expect(await today(fresh)).toEqual(['No new puzzles today.']);
  expect(new Set(tablet.requests.map(r => r.url))).toEqual(new Set([`${QUIGLEY}/feed/`, `${PIT}/feed/`]));
});

test('losing Wi-Fi at any moment keeps what came, and the next tap brings the rest', async () => {
  for (let lasts = 0; lasts <= 5; lasts++) {
    const {tablet, app} = await ready({}, 'quigley', 'puzzle-pit');
    tablet.wifiLasts = lasts;
    const said = await today(app);
    const came = titles(app);
    expect(said.at(-1)).toBe(lasts === 5 ? 'Got 3 puzzles.' : 'No connection. Check that Wi-Fi is on, then try again.');
    expect(said).toHaveLength(lasts === 5 || came.length === 0 ? 1 : 2);
    // Everything in the list can be opened after a restart.
    const again = await load(tablet);
    expect(titles(again)).toEqual(came);
    for (const e of again.library.entries) {
      expect((await again.puzzle(e.id))?.title).toBe(e.title);
    }
    tablet.wifiLasts = Infinity;
    await today(again);
    expect(titles(again)).toEqual(ALL);
  }
});

test('the plugin being closed at any moment breaks nothing', async () => {
  let killed = 0;
  for (let lives = 0; lives < 14; lives++) {
    const {tablet, app} = await ready({}, 'quigley', 'puzzle-pit');
    tablet.livesFor = lives;
    const done = await Promise.race([today(app).then(() => true), new Promise<boolean>(r => setTimeout(() => r(false), 30))]);
    killed += done ? 0 : 1;
    tablet.livesFor = Infinity;
    const again = await load(tablet);
    for (const e of again.library.entries) {
      expect((await again.puzzle(e.id))?.title).toBe(e.title);
    }
    await today(again);
    expect(titles(again)).toEqual(ALL);
  }
  expect(killed).toBeGreaterThan(5);
});

test('one site in trouble does not hold up the other, and each says why', async () => {
  const {tablet, app} = await ready({}, 'quigley', 'puzzle-pit');
  tablet.web.set(`${QUIGLEY}/feed/`, 403);
  expect(await today(app)).toEqual(['Got 1 puzzle.', 'Brendan Emmett Quigley: The site does not let apps download this. Get the file with a browser and copy it to the tablet.']);
  const status = (id: string) => app.downloads.views.find(v => v.id === id)!.status;
  expect(status('puzzle-pit')).toMatchObject({ok: true, text: 'Got 1 puzzle'});
  expect(status('quigley')).toMatchObject({ok: false, text: expect.stringMatching(/does not let apps/)});
});

test('a site that asks for time gets it, also after a restart', async () => {
  const {tablet, app} = await ready({}, 'quigley');
  tablet.web.set(`${QUIGLEY}/feed/`, {status: 429, headers: {'retry-after': '1800'}});
  expect(await today(app)).toEqual(['Brendan Emmett Quigley: The site asks apps to wait. Try again later.']);
  web(tablet);
  const again = await load(tablet);
  again.clock.minutes = 10;
  expect(await today(again)).toEqual(['Brendan Emmett Quigley: The site asks apps to wait until 10:30.']);
  again.clock.minutes = 20;
  // Asking again does not make the wait longer.
  expect(await today(again)).toEqual(['Brendan Emmett Quigley: The site asks apps to wait until 10:30.']);
  expect(tablet.requests).toHaveLength(1);
  again.clock.minutes = 31;
  expect(await today(again)).toEqual(['Got 2 puzzles.']);
});

test('without permission nothing is asked of any site', async () => {
  const {tablet, app} = await ready({refuseInternet: true}, 'quigley');
  expect((await today(app))[0]).toMatch(/needs to use the internet.*Always allow/);
  expect(tablet.requests).toEqual([]);
});

test('more than three puzzles come only after a yes', async () => {
  const {tablet, app} = await ready({}, 'quigley', 'puzzle-pit');
  tablet.web.set(`${PIT}/feed/`, `<rss>${item('/83.puz', '23 Dec 2026')}${item('/82.puz', '22 Dec 2026')}</rss>`);
  const t = await app.downloads.today();
  expect(t).toMatchObject({kind: 'many', count: 4, sure: true});
  expect(tablet.requests).toHaveLength(2);
  expect(app.library.entries).toEqual([]);
  if (t.kind === 'many') {
    expect(await t.get(true, () => undefined)).toEqual(['Got 2 puzzles.']);
  }
  expect(titles(app)).toEqual(['First Page', 'Tiny One']);
});

test('a second tap while it runs does nothing', async () => {
  const {tablet, app} = await ready({}, 'quigley');
  const first = today(app);
  expect((await today(app))[0]).toMatch(/still busy/);
  expect(await first).toEqual(['Got 2 puzzles.']);
  expect(tablet.requests).toHaveLength(3);
});

test('a collection hands out a few at a time until it is empty', async () => {
  const {tablet, app} = await ready();
  const files = ['fifteen.puz', 'nine.puz', 'five.puz', 'rebus.ipuz'];
  tablet.web.set(KEGLER, files.map(f => `<a href="${f}">.puz</a>`).join(''));
  files.forEach(f => tablet.web.set(KEGLER + f, fixture(f)));
  expect(await app.downloads.more('kegler', 3)).toEqual(['Got 3 puzzles.']);
  expect(await app.downloads.more('kegler', 3)).toEqual(['Got 1 puzzle.']);
  expect(await app.downloads.more('kegler', 3)).toEqual(['You already have every puzzle from this site.']);
  expect(app.library.entries).toHaveLength(4);
});

test('older puzzles come from the pages behind the feed, also after a new install, and never twice', async () => {
  const {tablet, app} = await ready();
  tablet.granted = true;
  const old = (n: number) => `<item><title>#${n}</title><pubDate>Mon, 0${n} Jul 2017 08:00:00 +0000</pubDate><content:encoded><![CDATA[<a href="http://beq.crosswordnexus.com/files/${n}.puz">PUZ</a>]]></content:encoded></item>`;
  tablet.web.set(`${QUIGLEY}/feed/`, `<rss>${old(6)}${old(5)}</rss>`);
  tablet.web.set(`${QUIGLEY}/feed/?paged=2`, `<rss>${old(4)}${old(3)}</rss>`);
  tablet.web.set(`${QUIGLEY}/feed/?paged=3`, `<rss>${old(2)}${old(1)}</rss>`);
  // The fifth is gone, and the fourth is something else.
  [[6, 'nine.puz'], [3, 'five.puz'], [2, 'fifteen.puz'], [1, 'rebus.puz']].forEach(([n, f]) => tablet.web.set(`https://beq.crosswordnexus.com/files/${n}.puz`, fixture(f as string)));
  tablet.web.set('https://beq.crosswordnexus.com/files/4.puz', fixture('broken-cut-grid.puz'));
  expect(app.downloads.views.find(v => v.id === 'quigley')).toMatchObject({older: true, on: false});
  expect(await app.downloads.more('quigley', 3)).toEqual(['Got 1 puzzle.', '2 puzzles are no longer there, or of a kind that InkCross cannot read. It will not try them again.']);
  expect(app.library.entries[0]).toMatchObject({title: 'Lunch Break', date: '2017-07-06', sourceId: 'quigley'});
  await app.backUp();
  tablet.under(`${PRIVATE}/library`).forEach(p => tablet.files.delete(p));
  const fresh = await load(tablet, 27);
  tablet.requests = [];
  expect(await fresh.downloads.more('quigley', 2)).toEqual(['Got 2 puzzles.']);
  expect(tablet.requests.map(q => q.url.replace(/^https:\/\/[^/]+/, ''))).toEqual(['/feed/?paged=3', '/files/3.puz', '/files/2.puz']);
  expect(await fresh.downloads.more('quigley', 9)).toEqual(['Got 1 puzzle.']);
  expect(await fresh.downloads.more('quigley', 9)).toEqual(['You already have every puzzle from this site.']);
});

test('a site that asks to wait is left alone, also for older puzzles', async () => {
  const {tablet, app} = await ready();
  tablet.web.set(KEGLER, {status: 429, headers: {'retry-after': '600'}});
  expect((await app.downloads.more('kegler', 5))[0]).toMatch(/^Kegler’s Kryptics: /);
  tablet.requests = [];
  expect((await app.downloads.more('kegler', 5))[0]).toMatch(/asks apps to wait until/);
  expect(tablet.requests).toEqual([]);
});

describe('an address of the owner’s own', () => {
  const DATED = 'https://example.com/{yyyy}{MM}{dd}.puz';
  const at = (day: number) => `https://example.com/202612${day}.puz`;

  test('is kept only when a puzzle comes from it, and days without one are not asked for twice', async () => {
    const {tablet, app} = await ready();
    expect(await app.downloads.add(DATED)).toEqual({ok: false, lines: ['There was no puzzle at this address on any of the last seven days.']});
    expect(app.downloads.anyOn).toBe(false);
    tablet.web.set(at(25), fixture('nine.puz'));
    tablet.web.set(at(22), fixture('five.puz'));
    expect(await app.downloads.add(DATED)).toEqual({ok: true, lines: ['It works. Added “Lunch Break”, and example.com is now one of your sites.']});
    expect(await app.downloads.add(DATED)).toMatchObject({ok: false, lines: [expect.stringMatching(/already/)]});
    const t = await app.downloads.today();
    expect(t).toMatchObject({kind: 'many', sure: false, count: 6});
    if (t.kind === 'many') {
      expect(await t.get(false, () => undefined)).toEqual(['Got 1 puzzle.']);
    }
    tablet.requests = [];
    expect(await today(app)).toEqual(['Today’s puzzle is not there yet. Try again later.']);
    expect(tablet.requests.map(r => r.url)).toEqual([at(27), at(26)]);
    tablet.web.set(at(27), fixture('fifteen.puz'));
    expect(await today(app)).toEqual(['Got 1 puzzle.']);
  });

  test('can be a page, which is asked for politely the second time', async () => {
    const {tablet, app} = await ready();
    const PAGE = 'https://example.com/puzzles';
    tablet.web.set(PAGE, '<a href="/about">About</a>');
    expect(await app.downloads.add(PAGE)).toEqual({ok: false, lines: ['There are no links to puzzle files on this page.']});
    tablet.web.set(PAGE, {status: 200, headers: {etag: '"7"'}, body: '<a href="new.puz">New</a>'});
    tablet.web.set('https://example.com/new.puz', fixture('nine.puz'));
    expect((await app.downloads.add(PAGE)).ok).toBe(true);
    tablet.web.set(PAGE, 304);
    expect(await today(app)).toEqual(['No new puzzles today.']);
    expect(tablet.requests.at(-1)!.headers['If-None-Match']).toBe('"7"');
  });

  test('can be one puzzle, which adds no site', async () => {
    const {tablet, app} = await ready();
    tablet.web.set('https://example.com/one.puz', fixture('nine.puz'));
    expect(await app.downloads.add('https://example.com/one.puz')).toEqual({ok: true, lines: ['Added “Lunch Break”.']});
    expect(app.downloads.views.some(v => v.own)).toBe(false);
    expect((await app.downloads.add('http://example.com/one.puz')).lines[0]).toMatch(/https:/);
    tablet.wifi = false;
    expect((await app.downloads.add('https://example.com/two.puz')).lines[0]).toMatch(/No connection/);
  });

  test('can be removed, also from the copy, and its puzzles stay', async () => {
    const {tablet, app} = await ready();
    tablet.granted = true;
    tablet.web.set(at(27), fixture('nine.puz'));
    await app.downloads.add(DATED);
    expect(tablet.text(`${BACKUP}/sources.json`)).toContain('{yyyy}');
    await app.downloads.remove(app.downloads.views.find(v => v.own)!.id);
    expect(tablet.text(`${BACKUP}/sources.json`)).not.toContain('{yyyy}');
    expect(titles(app)).toEqual(['Lunch Break']);
  });

  test('of a page has an archive too, which is forgotten with it', async () => {
    const {tablet, app} = await ready();
    tablet.granted = true;
    tablet.web.set('https://example.com/p', '<a href="nine.puz">x</a><a href="five.puz">x</a>');
    tablet.web.set('https://example.com/nine.puz', fixture('nine.puz'));
    tablet.web.set('https://example.com/five.puz', fixture('five.puz'));
    await app.downloads.add('https://example.com/p');
    const {id} = app.downloads.views.find(v => v.own)!;
    await app.downloads.more(id, 5);
    expect(app.library.entries).toHaveLength(2);
    expect(tablet.text(`${BACKUP}/sources.json`)).toContain(`${id}#older`);
    await app.downloads.remove(id);
    expect(tablet.text(`${BACKUP}/sources.json`)).not.toContain(id);
  });
});

test('a damaged memory starts afresh, and the report holds no address and no title', async () => {
  const {tablet, app} = await ready({}, 'quigley');
  tablet.web.set('https://secret.example.com/p', '<a href="nine.puz">x</a>');
  tablet.web.set('https://secret.example.com/nine.puz', fixture('nine.puz'));
  await app.downloads.add('https://secret.example.com/p');
  await today(app);
  await app.writeReport();
  const report = tablet.text(`${STORAGE}/Document/Crosswords/InkCross report.txt`)!;
  expect(report).toContain('"quigley"');
  expect(report).toContain('download 1');
  expect(report).not.toMatch(/secret|Lunch|First Page|\.puz/);
  tablet.put(`${PRIVATE}/library/sources.json`, '{"schema":1,');
  tablet.under(BACKUP).forEach(p => tablet.files.delete(p));
  const again = await load(tablet);
  expect(again.downloads.anyOn).toBe(false);
  expect(titles(again)).toEqual(ALL.slice(0, 2));
});

import { deflateRawSync } from 'zlib';
import {
  addDays, emptyMemory, fetchAll, fetchOne, fillDate, listAll, listOlder, localDay, lookAt, mergeMemory, mustBeFine, ownSource, pageLinkSource,
  parseAddress, parsePuzzle, readMemory, retryAfter, SourceError, SOURCES, type HttpClient, type HttpResponse, type Listing, type Puzzle,
  type PuzzleRef, type PuzzleSource, type SourceErrorCode, type SourceInfo,
} from '../src';
import { inflate } from '../src/util/unzip';
import { fixture, fixtureNames } from './files';
import { random } from './helpers';

/** A pretend web. The pages have the shape of the real ones, and invented puzzles in them. */
type Answer = { status?: number; body?: string | Uint8Array; headers?: Record<string, string>; finalUrl?: string } | SourceErrorCode;
function web(pages: Record<string, Answer | ((headers: Record<string, string>) => Answer)>) {
  const asked: string[] = [];
  let open = 0;
  let most = 0;
  const http: HttpClient = {
    async get({ url, headers = {} }): Promise<HttpResponse> {
      asked.push(url);
      most = Math.max(most, ++open);
      await new Promise(r => setImmediate(r));
      open--;
      const page = pages[url];
      const a = typeof page === 'function' ? page(headers) : page ?? { status: 404 };
      if (typeof a === 'string') throw new SourceError(a);
      const body = a.body ?? '';
      return { status: a.status ?? 200, finalUrl: a.finalUrl ?? url, headers: a.headers ?? {}, bytes: typeof body === 'string' ? new TextEncoder().encode(body) : body };
    },
  };
  return { http, asked, pages, most: () => most };
}
const source = (id: string) => SOURCES.find(s => s.info.id === id)!;
const FEED = 'https://brendanemmettquigley.com/feed/';
const item = (title: string, date: string, body: string) =>
  `<item><title>${title}</title><link>https://example.com/post</link><pubDate>${date}</pubDate><description><![CDATA[<p>Hello</p>]]></description><content:encoded><![CDATA[${body}]]></content:encoded></item>`;
const feed = (...items: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:content="x"><channel><title>Site</title><link>https://brendanemmettquigley.com</link>${items.join('\n')}</channel></rss>`;
const quigleyItem = (n: number, name: string, date: string) =>
  item(`CROSSWORD #${n}: &#8216;${name}&#8217;`, date, `<a href="/files/${n}.puz"><span> PUZ</span></a> <a href="/files/${n}.pdf">PDF</a> <a href="/solve/?file=/files/${n}.puz">FULLSCREEN</a>`);

async function gather(sources: readonly PuzzleSource[], http: HttpClient, today: string, listings: Record<string, Listing> = {}) {
  const got: Puzzle[] = [];
  const errors: string[] = [];
  const hooks = {
    onImported: (p: Puzzle) => void got.push(p),
    onError: (s: PuzzleSource, e: SourceError) => void errors.push(`${s.info.id}: ${e.code}`),
  };
  const offers = await listAll(sources, { today, http, listings }, hooks);
  await fetchAll(offers, http, () => new Date('2026-12-27T10:00:00Z'), hooks);
  return { offers, got, errors, listings };
}

describe('the sources InkCross comes with', () => {
  test('none is on by default unless a person has read its terms', () => {
    for (const { info } of SOURCES) {
      expect(info.enabledByDefault && !info.termsReviewed).toBe(false);
      expect(parseAddress(info.homepage)).not.toBeNull();
    }
    expect(new Set(SOURCES.map(s => s.info.id)).size).toBe(SOURCES.length);
  });

  test('a feed gives the last week, with titles and dates, and never the same file twice', async () => {
    const { http, asked } = web({
      [FEED]: { body: feed(quigleyItem(1951, 'Tis Us', 'Thu, 24 Dec 2026 13:00:44 +0000'), quigleyItem(1950, 'Freestyle', 'Mon, 21 Dec 2026 13:20:35 +0000'), quigleyItem(1949, 'Old', 'Thu, 17 Dec 2026 14:33:12 +0000')) },
      'https://brendanemmettquigley.com/files/1951.puz': { body: fixture('fifteen.puz') },
      'https://brendanemmettquigley.com/files/1950.puz': { body: fixture('nine.puz') },
    });
    const { offers, got, errors } = await gather([source('quigley')], http, '2026-12-27');
    expect(offers[0]!.refs).toEqual([
      { sourceId: 'quigley', key: '/files/1951.puz', title: 'CROSSWORD #1951: ‘Tis Us’', date: '2026-12-24', url: 'https://brendanemmettquigley.com/files/1951.puz' },
      { sourceId: 'quigley', key: '/files/1950.puz', title: 'CROSSWORD #1950: ‘Freestyle’', date: '2026-12-21', url: 'https://brendanemmettquigley.com/files/1950.puz' },
    ]);
    expect(errors).toEqual([]);
    expect(asked).toHaveLength(3);
    expect(got[0]!.origin).toEqual({ sourceId: 'quigley', url: offers[0]!.refs[0]!.url, fetchedAt: '2026-12-27T10:00:00.000Z' });
    expect(got.map(p => p.date)).toEqual(['2026-12-24', '2026-12-21']);
  });

  test('a zipped puzzle is unpacked, and a page is only sent again when it changed', async () => {
    const page = { body: feed(item('Metal Monday #83', 'Mon, 21 Dec 2026 06:01:00 +0000', '<a href="https://thepuzzlepit.com/wp-content/uploads/2026/12/m83.zip">puz (ZIP)</a><a href="https://elsewhere.example/x.zip">x</a>')), headers: { etag: '"a1"' } };
    const pit = web({
      'https://thepuzzlepit.com/feed/': h => (h['If-None-Match'] === '"a1"' ? { status: 304 } : page),
      'https://thepuzzlepit.com/wp-content/uploads/2026/12/m83.zip': { body: zip({ 'readme.txt': new Uint8Array([1]), '__MACOSX/._m.puz': new Uint8Array([2]), 'm.puz': fixture('nine.puz') }) },
    });
    const first = await gather([source('puzzle-pit')], pit.http, '2026-12-27');
    expect(first.got).toHaveLength(1);
    const second = await gather([source('puzzle-pit')], pit.http, '2026-12-27', first.listings);
    expect(second.offers).toEqual(first.offers);
    expect(second.errors).toEqual([]);
  });

  test('a collection offers everything it links to, and names it after its file', async () => {
    const rows = ['December_2009', 'Easy-ish_II', 'It%27s_Us'].map(n => `<TR><TD VALIGN=TOP> x</td><TD> <a href="${n}.puz">.puz</a></td><TD><a href=${n}.html>HTML</a></td></TR>`);
    const { http } = web({ 'https://kegler.gitlab.io/Block_style/': { body: `<!DOCTYPE html><html><body>${rows.join('\n')}</body></html>` } });
    const [offer] = await listAll([source('kegler')], { today: '2026-12-27', http, listings: {} }, {});
    expect(offer!.refs.map(r => [r.title, r.url])).toEqual([
      ['December 2009', 'https://kegler.gitlab.io/Block_style/December_2009.puz'],
      ['Easy ish II', 'https://kegler.gitlab.io/Block_style/Easy-ish_II.puz'],
      ["It's Us", 'https://kegler.gitlab.io/Block_style/It%27s_Us.puz'],
    ]);
  });

  test('of a page without dates only the newest puzzle is news, and its player is no puzzle', async () => {
    const rows = [3, 2, 1].map(n => `<tr><td> <a href="puz-player/?file=../X${n}.puz">Play Puzzle ${n} - 2026-12-0${n}</a></a></td></tr><tr><td> <a href="X${n}.puz" download>puz</a></td></tr>`);
    const { http } = web({ 'https://ronammirante.github.io/Canuck_Crosswords/': { body: `<html><a href="rss.xml">RSS feed</a>${rows.join('')}</html>` } });
    const [offer] = await listAll([source('canuck')], { today: '2026-12-27', http, listings: {} }, {});
    expect(offer!.refs.map(r => r.url)).toEqual(['https://ronammirante.github.io/Canuck_Crosswords/X3.puz']);
  });

  test('a site with a page for each year is asked for the right one, also in January', async () => {
    const page = (year: number) => ({ body: `<html><a href="https://pmxwords.com/wp-content/${year}puzzles/Not%20It%20%28open%29.puz">Not It</a> <a href="https://elsewhere.example/x.puz">x</a></html>` });
    const { http, asked } = web({ 'https://pmxwords.com/2026-puzzles/': page(2026), 'https://pmxwords.com/2027-puzzles/': page(2027) });
    for (const today of ['2026-12-28', '2027-01-20', '2027-02-02']) {
      const [offer] = await listAll([source('muller')], { today, http, listings: {} }, {});
      expect(offer!.refs.map(r => r.title)).toEqual(['Not It (open)']);
    }
    expect(asked.map(u => u.slice(21, 25))).toEqual(['2026', '2026', '2027']);
  });
});

describe('going back through an archive', () => {
  const HOME = 'https://brendanemmettquigley.com';
  const page = (n: number) => (n === 1 ? FEED : `${FEED}?paged=${n}`);
  /** Two puzzles on each page, the newest being number `from`. */
  const archive = (from: number, pages: number) =>
    Object.fromEntries(Array.from({ length: pages }, (_, p) => [page(p + 1), { body: feed(...[0, 1].map(i => quigleyItem(from - p * 2 - i, 'x', '24 Dec 2015'))) }]));
  const numbers = (o: { refs: PuzzleRef[] } | null) => o!.refs.map(r => Number(/(\d+)\.puz/.exec(r.url)![1]));

  test('takes the newest that did not come yet, and asks for as few pages as it can', async () => {
    const w = web(archive(100, 4));
    const listings: Record<string, Listing> = {};
    const had = new Set<string>();
    const more = async (wanted: number, today = '2026-12-27') => {
      w.asked.length = 0;
      const offer = await listOlder(source('quigley'), wanted, k => !had.has(k), { today, http: w.http, listings }, {});
      offer!.refs.forEach(r => had.add(r.key));
      return [numbers(offer), w.asked.map(u => u.replace(HOME, ''))];
    };
    expect(await more(3)).toEqual([[100, 99, 98], ['/feed/', '/feed/?paged=2']]);
    expect(await more(1)).toEqual([[97], []]);
    // The next day two new ones fill the first page, so the second one shows whether there are more.
    Object.assign(w.pages, archive(102, 5));
    expect(await more(4, '2026-12-28')).toEqual([[102, 101, 96, 95], ['/feed/', '/feed/?paged=2', '/feed/?paged=3', '/feed/?paged=4']]);
    // After the last page two more are tried, once.
    expect(await more(9, '2026-12-28')).toEqual([[94, 93], ['/feed/?paged=5', '/feed/?paged=6', '/feed/?paged=7']]);
    expect(await more(9, '2026-12-28')).toEqual([[], []]);
    expect(readMemory(JSON.stringify({ ...emptyMemory(), listings }))!.listings).toEqual(listings);
    expect(mergeMemory(emptyMemory(), { ...emptyMemory(), listings: { ...listings, quigley: { refs: [] } } }).listings).toEqual(listings);
  });

  test('what came out since the last time is not skipped, however much it is', async () => {
    const w = web(archive(100, 50));
    const listings: Record<string, Listing> = {};
    const had = new Set<string>();
    const more = async (today: string, wanted: number) => {
      w.asked.length = 0;
      const offer = await listOlder(source('quigley'), wanted, k => !had.has(k), { today, http: w.http, listings }, {});
      offer!.refs.forEach(r => had.add(r.key));
      return numbers(offer);
    };
    expect(await more('2026-10-01', 5)).toEqual([100, 99, 98, 97, 96]);
    // Seven more came, and the owner has the newest of them already from the daily button.
    Object.assign(w.pages, archive(107, 53));
    had.add('/files/107.puz').add('/files/106.puz');
    expect(await more('2026-11-01', 8)).toEqual([105, 104, 103, 102, 101, 95, 94, 93]);
    expect(w.asked.slice(0, 4).map(u => u.replace(FEED, ''))).toEqual(['', '?paged=2', '?paged=3', '?paged=4']);
    expect(await more('2026-11-01', 20)).toHaveLength(20);
    // After a very long time it goes on where it got to. Nothing is lost, and nobody is asked 50 times in one go.
    Object.assign(w.pages, archive(147, 73));
    const got: number[] = [];
    for (let i = 0; i < 11; i++) {
      got.push(...(await more('2027-11-01', 10)));
      expect(w.asked.length).toBeLessThanOrEqual(24);
    }
    expect(new Set(got).size).toBe(got.length);
    const all = [...Array(147).keys()].map(i => 147 - i).filter(n => n > 107 || n < 73);
    expect(got.length).toBeGreaterThan(60);
    expect([...got].sort((a, b) => b - a)).toEqual(all.slice(0, got.length));
  });

  test('ends when a site gives the same page for every number, and never asks without end', async () => {
    const same = { body: feed(quigleyItem(1, 'x', '24 Dec 2015')) };
    const w = web(Object.fromEntries([1, 2, 3, 4].map(n => [page(n), same])));
    const listings: Record<string, Listing> = {};
    expect(numbers(await listOlder(source('quigley'), 9, () => true, { today: '2026-12-27', http: w.http, listings }, {}))).toEqual([1]);
    expect(w.asked).toHaveLength(3);
    const long = web(archive(200, 60));
    expect(await listOlder(source('quigley'), 3, () => false, { today: '2026-12-27', http: long.http, listings: {} }, {})).toMatchObject({ refs: [] });
    expect(long.asked.length).toBeLessThan(15);
  });

  test('trouble is reported and loses nothing', async () => {
    const w = web({ ...archive(100, 1), [page(2)]: 'offline' });
    const listings: Record<string, Listing> = {};
    const errors: string[] = [];
    const more = () => listOlder(source('quigley'), 3, () => true, { today: '2026-12-27', http: w.http, listings }, { onError: (_, e) => void errors.push(e.code) });
    expect(await more()).toBeNull();
    expect([errors, listings]).toEqual([['offline'], {}]);
    Object.assign(w.pages, archive(100, 2));
    expect(numbers(await more())).toEqual([100, 99, 98]);
  });

  test('older files may be on the second address of a site, and nowhere else', async () => {
    const old = (host: string, n: number) => item(`#${n}`, 'Mon, 17 Jul 2017 08:44:40 +0000', `<a href="http://${host}/files/${n}.puz">ACROSS LITE</a>`);
    const { http } = web({ [FEED]: { body: feed(old('beq.crosswordnexus.com', 1), old('elsewhere.example', 2)) } });
    const offer = await listOlder(source('quigley'), 1, () => true, { today: '2026-12-27', http, listings: {} }, {});
    expect(offer!.refs).toMatchObject([{ url: 'https://beq.crosswordnexus.com/files/1.puz', date: '2017-07-17' }]);
  });

  test('sites with a page for each year are read back to their first one, over a gap', async () => {
    const link = (path: string) => ({ body: `<html><a href="/files/player.html?file=${path}">web</a> <a href="${path}">.puz</a> <a href="/a.jpz">.jpz</a></html>` });
    const weyer = 'https://communicrossings.com/crosswords-weyer';
    const { http, asked } = web({ [weyer]: link('/files/27.puz'), [`${weyer}-2025`]: link('/files/25.puz'), [`${weyer}-2024`]: link('/files/24.puz'), [`${weyer}-2023`]: link('/files/23.puz'), [`${weyer}-2022`]: link('/files/22.puz') });
    // On New Year's Day the page of last year may not be there yet.
    const offer = await listOlder(source('weyer'), 50, () => true, { today: '2027-01-01', http, listings: {} }, {});
    expect(numbers(offer)).toEqual([27, 25, 24, 23, 22]);
    expect(asked).toHaveLength(6);
    const music = web({ 'https://pmxwords.com/2024-puzzles/': link('/files/24.puz'), 'https://pmxwords.com/2023-puzzles/': link('/files/23.puz') });
    expect(numbers(await listOlder(source('muller'), 50, () => true, { today: '2024-06-01', http: music.http, listings: {} }, {}))).toEqual([24, 23]);
  });

  test('every source on a page can go back, and one with only a date in its address cannot', () => {
    expect(SOURCES.every(s => s.older)).toBe(true);
    expect(ownSource({ id: 'a', address: 'https://example.com/feed' })!.older).toBeDefined();
    expect(ownSource({ id: 'a', address: 'https://example.com/{yyyy}{MM}{dd}.puz' })!.older).toBeUndefined();
  });
});

describe('when something goes wrong', () => {
  test.each<[string, Answer, SourceErrorCode]>([
    ['no Wi-Fi', 'offline', 'offline'],
    ['no answer', 'timeout', 'timeout'],
    ['a page that is gone', { status: 404 }, 'layout-changed'],
    ['a refusal', { status: 403 }, 'blocked'],
    ['too many requests', { status: 429, headers: { 'retry-after': '120' } }, 'rate-limited'],
    ['a pause', { status: 503, headers: { 'retry-after': '120' } }, 'rate-limited'],
    ['trouble at the site', { status: 500 }, 'site-down'],
    ['a move to plain http', { status: 301 }, 'layout-changed'],
    ['a page without puzzles', { body: '<html><a href="/about">About</a></html>' }, 'layout-changed'],
  ])('%s is told apart, and the other source still works', async (_, answer, code) => {
    const { http } = web({
      [FEED]: answer,
      'https://thepuzzlepit.com/feed/': { body: feed(item('M', 'Mon, 21 Dec 2026 06:01:00 +0000', '<a href="/m.puz">puz</a>')) },
      'https://thepuzzlepit.com/m.puz': { body: fixture('nine.puz') },
    });
    const { got, errors } = await gather([source('quigley'), source('puzzle-pit')], http, '2026-12-27');
    expect(errors).toEqual([`quigley: ${code}`]);
    expect(got).toHaveLength(1);
  });

  test('a connection that breaks halfway keeps what came, and stops asking', async () => {
    const { http, asked } = web({
      [FEED]: { body: feed(...[1, 2, 3].map(n => quigleyItem(n, 'x', `2${n} Dec 2026`))) },
      'https://brendanemmettquigley.com/files/1.puz': { body: fixture('nine.puz') },
      'https://brendanemmettquigley.com/files/2.puz': 'offline',
    });
    const { got, errors } = await gather([source('quigley')], http, '2026-12-27');
    expect(got).toHaveLength(1);
    expect(errors).toEqual(['quigley: offline']);
    expect(asked).toHaveLength(3);
  });

  test('one bad file does not hold up the next', async () => {
    const page = (n: number) => `https://brendanemmettquigley.com/files/${n}.puz`;
    const { http } = web({
      [FEED]: { body: feed(...[1, 2, 3, 4].map(n => quigleyItem(n, 'x', `2${n} Dec 2026`))) },
      [page(1)]: { body: fixture('broken-cut-grid.puz') }, [page(2)]: { body: '<!doctype html><html>Not found</html>' }, [page(4)]: { body: fixture('five.puz') },
    });
    const { got, errors } = await gather([source('quigley')], http, '2026-12-27');
    expect(errors).toEqual(['quigley: bad-file', 'quigley: not-published', 'quigley: not-published']);
    expect(got).toHaveLength(1);
  });

  test('never more than two requests at once, and one to each site', async () => {
    const own = [1, 2, 3, 4, 5].map(n => ownSource({ id: `own-${n}`, address: `https://site${n}.example.com/{yyyy}{MM}{dd}.puz` })!);
    const w = web({});
    await gather(own, w.http, '2026-12-27');
    expect(w.asked).toHaveLength(35);
    expect(w.most()).toBe(2);
  });

  test('how long to wait is read from a number or a date, and is never more than a day', () => {
    const now = Date.parse('2026-12-27T10:00:00Z');
    expect(retryAfter('120', now)).toBe(120000);
    expect(retryAfter('Sun, 27 Dec 2026 10:05:00 GMT', now)).toBe(300000);
    expect(retryAfter('Sun, 27 Dec 2020 10:05:00 GMT', now)).toBe(0);
    expect(retryAfter('99999999', now)).toBe(86400000);
    expect(retryAfter('soon', now)).toBeUndefined();
    expect(() => mustBeFine({ status: 429, finalUrl: '', headers: {}, bytes: new Uint8Array() })).toThrow(/asks apps to wait/);
  });
});

describe('addresses', () => {
  test.each([
    'http://example.com/a.puz', 'https://localhost/a.puz', 'https://192.168.1.4/a.puz', 'https://user:pass@example.com/', 'https://example.com:8080/',
    'https://exa mple.com/', 'file:///sdcard/Note/a.note', 'javascript:alert(1)', 'https://', 'https://example.com/<a>', '',
  ])('%s is refused', text => expect(parseAddress(text)).toBeNull());
  test('an endless one is refused', () => expect(parseAddress(`https://example.com/${'a'.repeat(3000)}`)).toBeNull());

  test('links on a page are followed the way a browser would', async () => {
    const hrefs = ['b.puz', './c.puz', '../d.puz', '../../../../e.puz', '/f.puz', '//example.com/g.puz', 'http://example.com/h.puz', '?i.puz', '#j.puz', 'mailto:k.puz', 'javascript:l.puz', 'https://other.example/m.puz', 'n o.puz', 'p.puz?a=1&amp;b=2', 'b.puz'];
    const { http } = web({ 'https://example.com/x/y/': { body: `<html>${hrefs.map(h => `<a class="q" href="${h}">x</a>`).join('')}<a href='q.puz'>x</a>` } });
    const info: SourceInfo = { id: 't', name: 't', homepage: '', about: '', kind: 'collection', hosting: 'user', enabledByDefault: false };
    const { refs } = await pageLinkSource({ info, page: () => 'https://example.com/x/y/' }).list({ from: '', to: '', http });
    expect(refs.map(r => r.url.replace('https://example.com', ''))).toEqual(['/x/y/b.puz', '/x/y/c.puz', '/x/d.puz', '/e.puz', '/f.puz', '/g.puz', '/h.puz', '/x/y/n%20o.puz', '/x/y/p.puz?a=1&b=2', '/x/y/q.puz']);
  });

  test('the owner’s own addresses are understood, or the reason is given', () => {
    const say = (a: string) => { const l = lookAt(a); return 'problem' in l ? l.problem : l.kind; };
    expect(say('https://example.com/puz/{yyyy}{MM}{dd}.puz')).toBe('dated');
    expect(say('https://example.com/{MMMM}-{d}/x?y={yy}')).toBe('dated');
    expect(say('https://example.com/files/one.PUZ')).toBe('puzzle');
    expect(say('https://example.com/feed/')).toBe('page');
    expect(say('https://example.com')).toBe('page');
    expect(say('https://example.com/{yyyy}.puz')).toMatch(/needs at least a month/);
    expect(say('https://example.com/{DD}.puz')).toMatch(/does not know \{DD\}/);
    expect(say('https://example.com/{dd.puz')).toMatch(/does not know/);
    expect(say('http://example.com/a.puz')).toMatch(/has to begin with https/);
    expect(say('https://{dd}{MM}.example.com/a.puz')).toMatch(/not a complete/);
    expect(say('https://exam')).toMatch(/not a complete/);
    expect(fillDate('{yyyy}|{yy}|{MMMM}|{MM}|{M}|{dd}|{d}|{x}', '2026-02-03')).toBe('2026|26|February|02|2|03|3|{x}');
  });

  test('a page without dates gives its first link only, and a single link itself', async () => {
    const { http } = web({
      'https://example.com/p': { body: '<a href="new.puz">1</a><a href="https://cdn.example.org/old.puz">2</a>' },
      'https://example.com/new.puz': { body: fixture('nine.puz') },
    });
    const page = await gather([ownSource({ id: 'own-1', address: 'https://example.com/p' })!], http, '2026-12-27');
    expect(page.offers[0]!.refs.map(r => r.url)).toEqual(['https://example.com/new.puz']);
    const one = await gather([ownSource({ id: 'own-2', address: 'https://example.com/new.puz' })!], http, '2026-12-27');
    expect(one.got).toHaveLength(1);
  });
});

test('days are counted across months, years and clock changes', () => {
  expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(localDay(new Date(2026, 11, 7, 23, 59))).toBe('2026-12-07');
});

describe('hostile answers', () => {
  test('a huge page of half-open tags is walked through once', async () => {
    const { http } = web({ [FEED]: { body: '<a href="'.repeat(150000) }, 'https://thepuzzlepit.com/feed/': { body: `<rss>${'<item><title><a '.repeat(100000)}` } });
    const started = Date.now();
    const { errors } = await gather([source('quigley'), source('puzzle-pit')], http, '2026-12-27');
    expect(errors.sort()).toEqual(['puzzle-pit: layout-changed', 'quigley: layout-changed']);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  test('a zip that unpacks to far too much, or is damaged, is refused', () => {
    const bomb = zip({ 'a.puz': new Uint8Array(20 * 1024 * 1024) });
    expect(bomb.length).toBeLessThan(100000);
    expect(() => parsePuzzle(bomb, { sourceId: 't' })).toThrow(/damaged/);
    const good = zip({ 'a.puz': fixture('nine.puz') });
    const rnd = random(5);
    for (let i = 0; i < 1500; i++) {
      const bad = good.slice(0, rnd() < 0.3 ? Math.floor(rnd() * good.length) : good.length);
      if (bad.length) bad[Math.floor(rnd() * bad.length)] = Math.floor(rnd() * 256);
      try {
        parsePuzzle(bad, { sourceId: 't' });
      } catch (e) {
        expect((e as Error).name).toBe('FormatError');
      }
    }
    expect(() => parsePuzzle(zip({ 'a.xml': new Uint8Array([1, 2]) }), { sourceId: 't' })).toThrow(/\.jpz/);
  });

  test('what zlib packs, we unpack', () => {
    const rnd = random(9);
    for (let i = 0; i < 60; i++) {
      const data = Uint8Array.from({ length: Math.floor(rnd() ** 2 * 30000) }, () => (i % 3 ? 65 + Math.floor(rnd() ** 4 * 60) : Math.floor(rnd() * 256)));
      expect(Buffer.compare(Buffer.from(inflate(new Uint8Array(deflateRawSync(data, { level: i % 10, strategy: i % 5 })), 30000)), Buffer.from(data))).toBe(0);
    }
  });
});

test('what stands above the answers in the notes stays, because it can be how to solve the puzzle', async () => {
  const plain = parsePuzzle(fixture('nine.puz'), { sourceId: 't' }).puzzle;
  const answers = plain.clues.map(c => c.cells.map(i => plain.cells[i]!.solution).join(''));
  const { notesBeforeAnswers } = await import('../src/puzzle/spoilers');
  const how = 'Letters in circles are repeated,\nso 2 ends can be joined.';
  const list = answers.map((a, i) => `${i + 1} ${a} (anag)`);
  for (const start of [['', '[answers below]', ''], ['', 'Across: '], ['The solution:'], [' Solution below.', 'DOWN'], []]) {
    expect(notesBeforeAnswers({ ...plain, notes: [how, ...start, ...list].join('\n') })).toBe(how);
  }
  // No telling where they start, so nothing is safe.
  expect(notesBeforeAnswers({ ...plain, notes: [how, ...answers].join('\n') })).toBe('');
  expect(notesBeforeAnswers({ ...plain, notes: [how, ...answers, 'Across'].join('\n') })).toBe('');
});

test('notes that explain the answers are left out, and ordinary notes stay', async () => {
  const plain = parsePuzzle(fixture('nine.puz'), { sourceId: 't' }).puzzle;
  const answers = plain.clues.map(c => c.cells.map(i => plain.cells[i]!.solution).join(''));
  const { notesGiveAnswers } = await import('../src/puzzle/spoilers');
  const spelled = answers.map((a, i) => `${i} ${a.slice(0, 2)}(${a.slice(2)}) (anag)`).join('\n');
  expect(notesGiveAnswers({ ...plain, notes: spelled })).toBe(true);
  expect(notesGiveAnswers({ ...plain, notes: `The answer ${answers[0]} was a gift from my sister.` })).toBe(false);
  for (const name of fixtureNames.filter(n => !/^(broken|other)/.test(n))) {
    expect([name, notesGiveAnswers(parsePuzzle(fixture(name), { sourceId: 't' }).puzzle)]).toEqual([name, false]);
  }
});

describe('what is remembered', () => {
  const memory = {
    ...emptyMemory(),
    on: { quigley: true },
    later: true,
    own: [{ id: 'own-1', address: 'https://example.com/{yyyy}{MM}{dd}.puz' }],
    had: { quigley: { '/files/1.puz': 'abc' } },
    status: { quigley: { at: '2026-12-27T10:00:00Z', ok: false, text: 'x', waitUntil: '2026-12-27T11:00:00Z' } },
    listings: { quigley: { refs: [{ sourceId: 'quigley', key: 'a', url: 'https://example.com/a.puz', date: '2026-12-24' }], etag: '"1"' } },
  };
  test('comes back as it was, and damage only costs what is damaged', () => {
    expect(readMemory(JSON.stringify(memory))).toEqual(memory);
    expect(readMemory('{')).toBeNull();
    expect(readMemory('{"schema":2}')).toBeNull();
    const bad = { ...memory, on: { quigley: 'yes', kegler: true }, own: [{ id: 'a', address: 'http://x' }, 7, memory.own[0]], had: { quigley: { a: 1, b: 'x' }, z: 3 }, status: { q: 1 }, listings: { q: { refs: [{}] } } };
    expect(readMemory(JSON.stringify(bad))).toEqual({ schema: 1, on: { kegler: true }, later: true, own: memory.own, had: { quigley: { b: 'x' }, z: {} }, status: {}, listings: {} });
  });
  test('two copies are brought together, and the one here wins', () => {
    const here = { ...emptyMemory(), on: { quigley: false }, had: { quigley: { b: 'y' } } };
    expect(mergeMemory(here, memory)).toEqual({ ...emptyMemory(), on: { quigley: false }, later: true, own: memory.own, had: { quigley: { '/files/1.puz': 'abc', b: 'y' } } });
  });
});

test('a puzzle without a title or a date takes them from the source', async () => {
  const { http } = web({ 'https://example.com/a.puz': { body: fixture('nine.puz') } });
  const s = ownSource({ id: 'own-1', address: 'https://example.com/a.puz' })!;
  const p = await fetchOne(s, { sourceId: 'own-1', key: 'a', url: 'https://example.com/a.puz', date: '2026-12-24', title: 'Other' }, http, 'now');
  expect(p.title).toBe('Lunch Break');
  expect(p.date).toBe('2026-12-24');
});

/** A small archive, written here so that no archive of somebody else's is needed. */
function zip(files: Record<string, Uint8Array>): Uint8Array {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, data] of Object.entries(files)) {
    const packed = deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    // As many archivers do: the sizes come after the data, so only the list at the end can be trusted.
    local.writeUInt16LE(8, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 8);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    list.push(entry, Buffer.from(name));
    const here = Buffer.concat([local, Buffer.from(name), packed, Buffer.alloc(16)]);
    parts.push(here);
    at += here.length;
  }
  const directory = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, directory, end]));
}

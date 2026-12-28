import {
  addEntry, browse, cleanFolderName, cleanTag, dateIn, daysWith, defaultSettings, emptyLibrary, fits, isEmptyFilter, monthNear, monthsWith, MOST_TAGS, ownTags,
  readLibrary, readRelease, readSettings, shelf, sortedTags, soundCard, soundFolder, stateOf, toggleTag, weekday, weeksOf,
  type Library, type LibraryEntry,
} from '../src';

const entry = (id: string, more: Partial<LibraryEntry> = {}): LibraryEntry => ({
  id: id.padEnd(16, '0'), title: id, author: '', width: 5, height: 5, blocks: '.'.repeat(25), sourceId: 'file', addedAt: '2026-12-27T10:00:00.000Z', ...more,
});
const of = (...entries: LibraryEntry[]): Library => entries.reduce(addEntry, emptyLibrary());
const note = { path: '/n/a.note', printedAt: '2026-12-27', openedAt: '2026-12-27' };
const done = { at: '2026-12-27', total: 25, filled: 25, wrong: 0, unsure: 0, done: true };

const library = of(
  entry('a', { date: '2026-12-24', tags: ['Hard', 'themed'], sourceId: 'quigley' }),
  entry('b', { date: '2026-12-24', note, progress: done, tags: ['Easy'] }),
  entry('c', { date: '2025-11-30', note, tags: ['themed', 'puns'] }),
  entry('d'),
);
const found = (f: Parameters<typeof browse>[1]) => browse(library, f).map(e => e.title).sort().join('');

test('puzzles are found by state, difficulty, tags, source and day', () => {
  expect(library.entries.map(stateOf)).toEqual(['new', 'solved', 'started', 'new']);
  expect([found({}), found({ state: 'new' }), found({ state: 'started' }), found({ state: 'solved' })]).toEqual(['abcd', 'ad', 'c', 'b']);
  expect([found({ levels: ['Easy', 'Hard'] }), found({ levels: ['Medium'] }), found({ levels: [] })]).toEqual(['ab', '', 'abcd']);
  expect([found({ tags: ['themed'] }), found({ tags: ['themed', 'puns'] })]).toEqual(['ac', 'c']);
  expect([found({ sourceId: 'quigley' }), found({ day: '2026-12-24' }), found({ day: 'none' })]).toEqual(['a', 'ab', 'd']);
  expect(found({ day: '2026-12-24', state: 'solved', levels: ['Hard'] })).toBe('');
  expect([{}, { levels: [], tags: [] }, { day: 'none' }].map(isEmptyFilter)).toEqual([true, true, false]);
  expect(fits(entry('x'), { tags: ['themed'] })).toBe(false);
});

test('a puzzle has one difficulty at most, and as many other tags as fit', () => {
  expect(toggleTag(['Easy', 'puns'], 'Hard')).toEqual(['puns', 'Hard']);
  expect(toggleTag(['puns', 'Hard'], 'Hard')).toEqual(['puns']);
  expect(toggleTag(['Puns'], 'puns')).toEqual([]);
  expect(sortedTags(['puns', 'Hard', 'Asym'])).toEqual(['Hard', 'Asym', 'puns']);
  expect(ownTags(library.entries)).toEqual([{ tag: 'puns', count: 1 }, { tag: 'themed', count: 2 }]);
});

test('archived puzzles are only found when they are asked for', () => {
  const some = of(...library.entries.map(e => (e.title === 'a' || e.title === 'b' ? { ...e, archived: true as const } : e)));
  const names = (f: Parameters<typeof browse>[1]) => browse(some, f).map(e => e.title).sort().join('');
  expect([names({}), names({ archived: true }), names({ archived: true, state: 'solved' }), names({ tags: ['themed'] })]).toEqual(['cd', 'ab', 'b', 'c']);
  expect([isEmptyFilter({ archived: true }), shelf(some).length, shelf(some, true).length]).toEqual([false, 2, 2]);
  expect([...daysWith(some).keys()]).toEqual(['2025-11-30']);
  expect(ownTags(shelf(some, true))).toEqual([{ tag: 'themed', count: 1 }]);
  expect(readLibrary(JSON.stringify(some))).toEqual(some);
  expect(readLibrary(JSON.stringify({ schema: 1, entries: [{ ...entry('a'), archived: 'yes' }] })).entries[0]!.archived).toBeUndefined();
});

test('typed tags are kept short and on one line', () => {
  expect(cleanTag('  two \n words\u202e ')).toBe('two words');
  expect(cleanTag('hard')).toBe('Hard');
  expect(cleanTag('x'.repeat(50))).toHaveLength(20);
  expect(cleanTag(' \t ')).toBe('');
});

test('tags survive saving, and odd ones are mended', () => {
  const back = readLibrary(JSON.stringify(library));
  expect(back).toEqual(library);
  const text = JSON.stringify({ schema: 1, entries: [{ ...entry('a'), tags: ['hard', 'Hard', 7, '', ...Array.from({ length: 20 }, (_, i) => `t${i}`)] }, { ...entry('b'), tags: 'x' }, { ...entry('c'), tags: [] }] });
  const [a, b, c] = readLibrary(text).entries;
  expect(a!.tags).toHaveLength(MOST_TAGS + 1); // The difficulty does not count.
  expect(a!.tags!.slice(0, 2)).toEqual(['Hard', 't0']);
  expect([b!.tags, c!.tags]).toEqual([undefined, []]);
});

test('the calendar shows whole weeks, Monday first', () => {
  const december = weeksOf('2026-12');
  expect(december[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  expect(december).toHaveLength(5);
  expect(december[4]).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null, null]);
  for (const [month, days] of [['2027-02', 28], ['2028-02', 29], ['2026-08', 31], ['2026-06', 30]] as const) {
    const all = weeksOf(month).flat().filter(Boolean);
    expect([all.length, all[0], all[days - 1]]).toEqual([days, `${month}-01`, `${month}-${days}`]);
  }
  expect(['2026-12-28', '2027-01-03'].map(weekday)).toEqual([0, 6]);
});

test('the calendar goes from month to month and skips empty ones', () => {
  const days = daysWith(library);
  expect([...days]).toEqual([['2026-12-24', { count: 2, solved: 1 }], ['2025-11-30', { count: 1, solved: 0 }]]);
  expect(monthsWith(days)).toEqual(['2025-11', '2026-12']);
  const months = ['2009-12', '2024-01', '2025-03', '2025-11', '2026-12'];
  const near = (step: 'month' | 'year', back: boolean) => monthNear(months, '2025-11', step, back);
  expect([near('month', true), near('month', false), near('year', true), near('year', false)]).toEqual(['2025-03', '2026-12', '2024-01', '2026-12']);
  expect(monthNear(months, '2009-12', 'year', true)).toBeUndefined();
  expect(monthNear(months, '2024-01', 'year', true)).toBe('2009-12');
  expect(monthNear(months, '2026-12', 'month', false)).toBeUndefined();
});

test.each([
  ['Themeless 2026-12-24', '2026-12-24'],
  ['daily20261224.puz', '2026-12-24'],
  ['Thursday, December 24, 2026', '2026-12-24'],
  ['24 Dec 2026: Eve', '2026-12-24'],
  ['Sept. 3rd, 2025', '2025-09-03'],
  ['2026_01_02 x', '2026-01-02'],
  ['Marching 12, 2026', undefined],
  ['12/11/10', undefined],
  ['2026-02-31', undefined],
  ['Catalogue 120261224', undefined],
  ['Puzzle 1234', undefined],
  ['', undefined],
])('the date in “%s” is %s', (text, date) => {
  expect(dateIn(text)).toBe(date);
});

test('older libraries get their dates from the titles', () => {
  const text = JSON.stringify({ schema: 1, entries: [entry('a', { title: 'Daily, December 24, 2026' }), entry('b', { title: 'December 24, 2026', date: '2026-12-25' }), entry('c', { date: '2026-02-31' })] });
  expect(readLibrary(text).entries.map(e => e.date)).toEqual(['2026-12-24', '2026-12-25', undefined]);
});

test('settings that make no sense become the usual ones', () => {
  expect(readSettings(JSON.stringify({ text: 'large', folder: 'Puzzles/Daily' }))).toEqual({ text: 'large', folder: 'Puzzles/Daily' });
  expect(readSettings(JSON.stringify({ text: 'small', folder: '' }))).toEqual({ text: 'small', folder: '' });
  for (const bad of ['{}', '{"text":"huge","folder":"../Document"}', '{"text":3,"folder":7}']) expect(readSettings(bad)).toEqual(defaultSettings());
  expect(readSettings(JSON.stringify({ text: 'small', folder: 'Puzzles', card: '1A2B-3C4D' }))).toEqual({ text: 'small', folder: 'Puzzles', card: '1A2B-3C4D' });
  for (const card of ['', '..', 'emulated', 'self', '1A2B/../emulated', 'a b', '.x', 7]) expect(readSettings(JSON.stringify({ ...defaultSettings(), card }))).toEqual(defaultSettings());
  for (const from of ['/storage/emulated/0/INBOX', '/storage/1A2B-3C4D/Old/pack.zip']) expect(readSettings(JSON.stringify({ ...defaultSettings(), from }))).toEqual({ ...defaultSettings(), from });
  for (const from of ['', 'INBOX', '/data/x', '/storage/emulated/0/../x', '/storage/a//b', '/storage/a/.b', '/storage/a\nb', `/storage/${'x'.repeat(1000)}`, 7]) expect(readSettings(JSON.stringify({ ...defaultSettings(), from }))).toEqual(defaultSettings());
  expect(['1A2B-3C4D', 'f00d_1'].every(soundCard)).toBe(true);
  for (const bad of ['', 'null', '[]', '7']) expect(readSettings(bad)).toBeNull();
});

test('a folder never leads out of Note', () => {
  expect(['', 'Crosswords', 'a/b/c', 'Été #1'].every(soundFolder)).toBe(true);
  expect(['..', 'a/../b', '/a', 'a/', 'a//b', '.hidden', 'a/.b', 'a\\b', 'a\nb', 'x'.repeat(301), 'a/b/c/d/e/f/g/h/i'].some(soundFolder)).toBe(false);
  expect([' My: puzzles/2026. ', '../..', '😀', 'x'.repeat(90)].map(cleanFolderName)).toEqual(['My puzzles 2026', '', '', 'x'.repeat(40)]);
});

describe('the newest build on GitHub', () => {
  const url = 'https://github.com/jackhale98/inkcross/releases/download/build-6/InkCross.snplg';
  const asset = { name: 'InkCross.snplg', size: 7400000, digest: `sha256:${'aB'.repeat(32)}`, browser_download_url: url };
  const answer = (change: object = {}, tag = 'build-6') => JSON.stringify({ tag_name: tag, assets: [{ name: 'notes.txt' }, { ...asset, ...change }] });

  test('is read from its release', () => {
    expect(readRelease(answer())).toEqual({ build: 6, url, size: 7400000, sha256: 'ab'.repeat(32) });
  });

  test('counts only when it is ours and can be checked', () => {
    const bad = [
      '', '{', 'null', '{}', '[]', '{"tag_name":"build-6","assets":[null]}', answer({}, 'v6'), answer({}, 'build-7'), answer({ name: 'Other.snplg' }),
      answer({ digest: null }), answer({ digest: 'md5:1' }), answer({ size: 0 }), answer({ size: 1e9 }), answer({ browser_download_url: url.replace('github.com', 'github.com.example.org') }),
    ];
    expect(bad.map(readRelease)).toEqual(bad.map(() => null));
  });
});

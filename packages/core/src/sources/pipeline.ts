/** list → afterList → beforeFetch → fetch → afterFetch → parse → onImported. Used by the tablet, the web app and the tests. */
import { FormatError } from '../formats/errors';
import { parsePuzzle } from '../formats/sniff';
import type { Puzzle } from '../model';
import { addDays } from './days';
import { SourceError, type HttpClient, type Listing, type PipelineHooks, type PuzzleRef, type PuzzleSource } from './types';

/** How far back a regular source is followed. */
export const DAYS_BACK = 6;
const AT_ONCE = 2;

/** At most two sites are asked at once, and each site one thing at a time. */
async function side<T>(items: readonly T[], run: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await run(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, items.length) }, worker));
}

const asSourceError = (e: unknown): SourceError =>
  e instanceof SourceError ? e : new SourceError('layout-changed', e instanceof Error ? e.message : String(e));

export interface Offer {
  source: PuzzleSource;
  /** Newest first. */
  refs: PuzzleRef[];
}

export interface ListOptions {
  /** The day it is for the owner. */
  today: string;
  http: HttpClient;
  /** What each source said last time, by its id. Brought up to date here. */
  listings: Record<string, Listing>;
}

/** What each source has to offer. A source that fails is reported, and never holds up the others. */
export async function listAll(sources: readonly PuzzleSource[], o: ListOptions, hooks: PipelineHooks): Promise<Offer[]> {
  const from = addDays(o.today, -DAYS_BACK);
  const offers = new Map<string, Offer>();
  await side(sources, async source => {
    const { id, kind } = source.info;
    try {
      const listing = await source.list({ from, to: o.today, http: o.http, last: o.listings[id] });
      if (listing.etag || listing.lastModified) o.listings[id] = listing;
      let { refs } = listing;
      if (kind === 'regular') {
        // Feeds count days in their own time zone, which can be a day ahead. Of links without a date only the first is news.
        const latest = addDays(o.today, 1);
        const undated = refs.find(r => !r.date);
        refs = refs.filter(r => (r.date ? r.date >= from && r.date <= latest : r === undated));
      }
      offers.set(id, { source, refs: (await hooks.afterList?.(refs, source)) ?? refs });
    } catch (e) {
      await hooks.onError?.(source, asSourceError(e));
    }
  });
  return sources.flatMap(s => offers.get(s.info.id) ?? []);
}

/** Where `listOlder` keeps its place in the listings, apart from what `listAll` remembers. */
export const olderKey = (id: string) => `${id}#older`;

/**
 * The newest puzzles of one source that did not come yet, however old they are. Goes on where it was the
 * last time, so that a long archive is not read from the start again. Null if something was in the way.
 */
export async function listOlder(source: PuzzleSource, wanted: number, isNew: (key: string) => boolean, o: ListOptions, hooks: PipelineHooks): Promise<Offer | null> {
  const key = olderKey(source.info.id);
  try {
    const listing = await source.older!({ today: o.today, http: o.http, isNew, wanted, last: o.listings[key] });
    o.listings[key] = listing;
    return { source, refs: listing.refs.slice(0, wanted) };
  } catch (e) {
    await hooks.onError?.(source, asSourceError(e));
    return null;
  }
}

/** After one of these there is no point in asking the same site for more. */
const GIVE_UP = ['offline', 'timeout', 'blocked', 'rate-limited', 'site-down'];

export async function fetchOne(source: PuzzleSource, ref: PuzzleRef, http: HttpClient, at: string, hooks: PipelineHooks = {}): Promise<Puzzle> {
  const answer = await source.fetch(ref, http);
  const bytes = (await hooks.afterFetch?.(ref, answer.bytes)) ?? answer.bytes;
  let puzzle: Puzzle;
  try {
    ({ puzzle } = parsePuzzle(bytes, { sourceId: ref.sourceId, url: ref.url, fetchedAt: at }));
  } catch (e) {
    // Many sites answer with a page and "200 OK" when a puzzle is not there.
    if (e instanceof FormatError && e.code === 'not-a-puzzle') throw new SourceError('not-published');
    throw e instanceof FormatError ? new SourceError('bad-file', e.message) : e;
  }
  if (!puzzle.title.trim()) puzzle.title = ref.title ?? ref.date ?? 'Untitled';
  if (!puzzle.date && ref.date) puzzle.date = ref.date;
  return puzzle;
}

export async function fetchAll(offers: readonly Offer[], http: HttpClient, now: () => Date, hooks: PipelineHooks): Promise<void> {
  await side(offers, async ({ source, refs }) => {
    for (const ref of refs) {
      try {
        if ((await hooks.beforeFetch?.(ref, source)) === false) continue;
        const puzzle = await fetchOne(source, ref, http, now().toISOString(), hooks);
        await hooks.onImported?.(puzzle, ref);
      } catch (e) {
        const error = asSourceError(e);
        await hooks.onError?.(source, error, ref);
        if (GIVE_UP.includes(error.code)) return;
      }
    }
  });
}

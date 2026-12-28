import { MAX_FILE_BYTES } from '../formats/errors';
import { latin1Decode, utf8Decode } from '../util/bytes';
import { addDays, fillDate } from './days';
import { puzzleLinks } from './links';
import { SourceError, type HttpClient, type HttpResponse, type Listing, type PuzzleRef, type PuzzleSource, type SourceInfo } from './types';
import { addressText, parseAddress } from './url';

/** Far more than any page with puzzle links. */
const MAX_PAGE = 1024 * 1024;
const DAY_MS = 86400000;

/** "120", or a date. At most a day, so that a mistake there cannot lock a source for good. */
export function retryAfter(header: string | undefined, now: number): number | undefined {
  if (!header) return undefined;
  const ms = /^\d+$/.test(header.trim()) ? Number(header) * 1000 : Date.parse(header) - now;
  return Number.isFinite(ms) ? Math.min(Math.max(ms, 0), DAY_MS) : undefined;
}

/** Turns an answer that is not a page or a file into the reason why. */
export function mustBeFine(r: HttpResponse, now: number = Date.now()): HttpResponse {
  if (r.status >= 200 && r.status < 300) return r;
  const wait = retryAfter(r.headers['retry-after'], now);
  if (r.status === 429 || (r.status === 503 && wait !== undefined)) throw new SourceError('rate-limited', undefined, wait ?? 3600000);
  if (r.status === 404 || r.status === 410) throw new SourceError('not-published');
  if (r.status === 401 || r.status === 402 || r.status === 403 || r.status === 451) throw new SourceError('blocked');
  throw new SourceError(r.status >= 500 ? 'site-down' : 'layout-changed');
}

const getFile = async (ref: PuzzleRef, http: HttpClient) => mustBeFine(await http.get({ url: ref.url, maxBytes: MAX_FILE_BYTES }));

/** For addresses with the date in them, such as `https://example.com/puz/{yyyy}{MM}{dd}.puz`. */
export function datedUrlSource(o: { info: SourceInfo; urlTemplate: string }): PuzzleSource {
  return {
    info: o.info,
    async list({ from, to }) {
      const refs: PuzzleRef[] = [];
      for (let date = to; date >= from; date = addDays(date, -1)) {
        refs.push({ sourceId: o.info.id, key: date, date, url: fillDate(o.urlTemplate, date), guess: true });
      }
      return { refs };
    },
    fetch: getFile,
  };
}

/** Far more than anybody needs at once. Keeps a site that answers oddly from being asked without end. */
const MOST_PAGES = 12;
const isGone = (answer: HttpResponse) => answer.status === 404 || answer.status === 410;

/** For a page or a feed that links to its puzzles. */
export function pageLinkSource(o: {
  info: SourceInfo;
  /**
   * The page with the newest puzzles is number 1. A site with an archive has more, each with older ones.
   * `today` is for sites with a page for each year. Undefined after the last page. If the number of pages
   * is not known, a page that is not there ends it.
   */
  page: (n: number, today: string) => string | undefined;
  /** Looks at the path of each link. */
  match?: RegExp;
  /** Where the files are, besides on the site itself. */
  hosts?: readonly string[] | 'any';
}): PuzzleSource {
  const { info, match = /\.i?puz$/i, hosts = [] } = o;

  const read = (page: HttpResponse, asked: string): PuzzleRef[] => {
    const text = utf8Decode(page.bytes) ?? latin1Decode(page.bytes);
    const base = parseAddress(page.finalUrl) ?? parseAddress(asked)!;
    return puzzleLinks(text, base, match, hosts === 'any' ? 'any' : [base.host, ...hosts]).map(l => ({
      sourceId: info.id,
      // The path and not the whole address: some sites add a code that changes each time.
      key: parseAddress(l.url)!.path,
      ...(l.title ? { title: l.title } : {}),
      ...(l.date ? { date: l.date } : {}),
      url: l.url,
    }));
  };
  /** A first page that is gone, or has no puzzles, means that the site was rebuilt. */
  const first = (answer: HttpResponse, asked: string): PuzzleRef[] => {
    let refs: PuzzleRef[];
    try {
      refs = read(mustBeFine(answer), asked);
    } catch (e) {
      throw e instanceof SourceError && e.code === 'not-published' ? new SourceError('layout-changed') : e;
    }
    if (!refs.length) throw new SourceError('layout-changed');
    return refs;
  };

  return {
    info,
    async list({ to, http, last }): Promise<Listing> {
      const url = o.page(1, to)!;
      const headers: Record<string, string> = {};
      if (last?.etag) headers['If-None-Match'] = last.etag;
      if (last?.lastModified) headers['If-Modified-Since'] = last.lastModified;
      const answer = await http.get({ url, headers, maxBytes: MAX_PAGE });
      if (answer.status === 304 && last) return last;
      const refs = first(answer, url);
      const etag = answer.headers.etag;
      const lastModified = answer.headers['last-modified'];
      return { refs, ...(etag ? { etag } : {}), ...(lastModified ? { lastModified } : {}) };
    },

    async older({ today, http, isNew, wanted, last }): Promise<Listing> {
      const get = (url: string) => http.get({ url, maxBytes: MAX_PAGE });
      let waiting = (last?.refs ?? []).filter(r => isNew(r.key));
      let pages = last?.pages ?? 0;
      let end = last?.end;
      let top = last?.top;
      if (last?.day !== today) {
        // Something may have come since, and it is newer than what waits here. It can fill more than one page.
        const url = o.page(1, today)!;
        const fresh = first(await get(url), url);
        const known = top;
        top = fresh[0]!.key;
        let n = 1;
        while (known !== undefined && !fresh.some(r => r.key === known) && n < MOST_PAGES) {
          const next = o.page(n + 1, today);
          if (!next) break;
          n++;
          const answer = await get(next);
          if (isGone(answer)) continue;
          const refs = read(mustBeFine(answer), next).filter(r => !fresh.some(f => f.key === r.key));
          if (!refs.length) break;
          fresh.push(...refs);
        }
        if (known !== undefined && n === MOST_PAGES) {
          // A very long time. Go on from here, or what lies between would never be offered.
          pages = n;
          end = undefined;
        }
        waiting = [...fresh.filter(r => isNew(r.key)), ...waiting.filter(r => !fresh.some(f => f.key === r.key))];
        pages = Math.max(pages, 1);
      }
      let missing = 0;
      let before = '';
      for (let asked = 0; !end && waiting.length < wanted && asked < MOST_PAGES; asked++) {
        const url = o.page(pages + 1, today);
        if (!url) {
          end = true;
          break;
        }
        const answer = await get(url);
        // One missing page can be a gap, such as a year whose page is not there yet. Two are the end.
        const gone = isGone(answer);
        const refs = gone ? [] : read(mustBeFine(answer), url);
        const same = refs.map(r => r.key).join('\n');
        missing = gone ? missing + 1 : 0;
        if (missing === 2 || (!gone && same === before)) {
          end = true;
          break;
        }
        before = same;
        pages++;
        waiting.push(...refs.filter(r => isNew(r.key) && !waiting.some(w => w.key === r.key)));
      }
      return { refs: waiting, pages, day: today, ...(top !== undefined ? { top } : {}), ...(end ? { end } : {}) };
    },
    fetch: getFile,
  };
}

/** One address that is a puzzle itself. */
export function singleLink(info: SourceInfo, url: string): PuzzleSource {
  const address = parseAddress(url);
  return {
    info,
    list: async () => ({ refs: address ? [{ sourceId: info.id, key: address.path, url: addressText(address) }] : [] }),
    fetch: getFile,
  };
}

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

/** For a page or a feed that links to its puzzles. */
export function pageLinkSource(o: {
  info: SourceInfo;
  /** Or how to work it out from the day it is, for a site with a page for each year. */
  pageUrl: string | ((today: string) => string);
  /** Looks at the path of each link. */
  match?: RegExp;
  /** Only links to the site itself. */
  sameHost?: boolean;
}): PuzzleSource {
  const { info, match = /\.i?puz$/i, sameHost = true } = o;
  return {
    info,
    async list({ to, http, last }): Promise<Listing> {
      const pageUrl = typeof o.pageUrl === 'string' ? o.pageUrl : o.pageUrl(to);
      const headers: Record<string, string> = {};
      if (last?.etag) headers['If-None-Match'] = last.etag;
      if (last?.lastModified) headers['If-Modified-Since'] = last.lastModified;
      const answer = await http.get({ url: pageUrl, headers, maxBytes: MAX_PAGE });
      if (answer.status === 304 && last) return last;
      let page: HttpResponse;
      try {
        page = mustBeFine(answer);
      } catch (e) {
        // A page that is gone is not a puzzle that is not there yet.
        throw e instanceof SourceError && e.code === 'not-published' ? new SourceError('layout-changed') : e;
      }
      const text = utf8Decode(page.bytes) ?? latin1Decode(page.bytes);
      const base = parseAddress(page.finalUrl) ?? parseAddress(pageUrl)!;
      const refs = puzzleLinks(text, base, match, sameHost).map(l => ({
        sourceId: info.id,
        // The path and not the whole address: some sites add a code that changes each time.
        key: parseAddress(l.url)!.path,
        ...(l.title ? { title: l.title } : {}),
        ...(l.date ? { date: l.date } : {}),
        url: l.url,
      }));
      if (!refs.length) throw new SourceError('layout-changed');
      const etag = page.headers.etag;
      const lastModified = page.headers['last-modified'];
      return { refs, ...(etag ? { etag } : {}), ...(lastModified ? { lastModified } : {}) };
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

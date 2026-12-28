/**
 * Where puzzles come from. Everything here is written from what the sites themselves show.
 * The rules a source has to follow are in section 5 of PLAN.md.
 */

export interface HttpRequest {
  /** https only. */
  url: string;
  headers?: Record<string, string>;
  maxBytes?: number;
}
export interface HttpResponse {
  status: number;
  finalUrl: string;
  /** Names in lower case. */
  headers: Record<string, string>;
  bytes: Uint8Array;
}
/** Injected. The tablet, the web app and the tests each bring their own. Rejects with a SourceError when no answer came. */
export interface HttpClient {
  get(req: HttpRequest): Promise<HttpResponse>;
}

/** One puzzle that a source says exists. Cheap to list, not yet downloaded. */
export interface PuzzleRef {
  sourceId: string;
  /** Unique within the source, for example '2026-12-26'. */
  key: string;
  title?: string;
  date?: string;
  url: string;
  /** Worked out from the date. Whether there is a puzzle shows only when it is asked for. */
  guess?: true;
}

/** What a page said the last time, so that it only has to be sent again when it changed. */
export interface Listing {
  /** Newest first. */
  refs: PuzzleRef[];
  etag?: string;
  lastModified?: string;
  /** Going back through an archive: how many of its pages were read, whether that was all, the day the first one was read, and the newest puzzle on it. */
  pages?: number;
  end?: true;
  day?: string;
  top?: string;
}

export interface SourceInfo {
  id: string;
  name: string;
  homepage: string;
  /** For the owner: what there is, and how often. */
  about: string;
  /** 'regular' brings new puzzles now and then. 'collection' has many old ones, handed out a few at a time. */
  kind: 'regular' | 'collection';
  hosting: 'publisher' | 'mirror' | 'user';
  enabledByDefault: boolean;
  /** Set only after a person has read the site's terms. Nothing may be on by default without it. */
  termsReviewed?: { on: string; by: string; note: string };
}

export interface ListQuery {
  /** ISO dates, both included. */
  from: string;
  to: string;
  http: HttpClient;
  last?: Listing;
}

export interface OlderQuery {
  today: string;
  http: HttpClient;
  /** Puzzles that came already are not worth offering again. */
  isNew: (key: string) => boolean;
  /** Pages are read until there are this many. */
  wanted: number;
  /** Where the last time ended. */
  last?: Listing;
}

export interface PuzzleSource {
  readonly info: SourceInfo;
  list(q: ListQuery): Promise<Listing>;
  /** Everything the site has, newest first, a few pages at a time. */
  older?(q: OlderQuery): Promise<Listing>;
  fetch(ref: PuzzleRef, http: HttpClient): Promise<HttpResponse>;
}

export type SourceErrorCode =
  | 'offline'
  | 'timeout'
  | 'not-published'
  | 'blocked'
  | 'rate-limited'
  | 'site-down'
  | 'layout-changed'
  | 'bad-file'
  | 'too-large';

/** What went wrong, and what the owner can do. Shown as it is. */
const SAY: Record<SourceErrorCode, string> = {
  offline: 'No connection. Check that Wi-Fi is on, then try again.',
  timeout: 'The site did not answer in time. Try again later.',
  'not-published': 'This puzzle is not there yet. Try again later.',
  blocked: 'The site does not let apps download this. Get the file with a browser and copy it to the tablet.',
  'rate-limited': 'The site asks apps to wait. Try again later.',
  'site-down': 'The site has a problem of its own. Try again later.',
  'layout-changed': 'This site has changed, so the download no longer works. You can still copy puzzle files to the tablet yourself.',
  'bad-file': 'What the site sent is not a puzzle InkCross can read.',
  'too-large': 'What the site sent is far larger than a puzzle.',
};

export class SourceError extends Error {
  constructor(
    readonly code: SourceErrorCode,
    message: string = SAY[code],
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'SourceError';
  }
}

/** Extension points for whoever runs the downloads. All may be async. */
export interface PipelineHooks {
  /** Drop or reorder what a source offers. */
  afterList?(refs: PuzzleRef[], source: PuzzleSource): PuzzleRef[] | Promise<PuzzleRef[]>;
  /** Return false to skip. */
  beforeFetch?(ref: PuzzleRef, source: PuzzleSource): boolean | Promise<boolean>;
  /** Fix up a known quirk before parsing. */
  afterFetch?(ref: PuzzleRef, bytes: Uint8Array): Uint8Array | Promise<Uint8Array>;
  /** Store it. One puzzle at a time, so that whatever arrived is kept if the connection breaks. */
  onImported?(puzzle: import('../model').Puzzle, ref: PuzzleRef): void | Promise<void>;
  onError?(source: PuzzleSource, error: SourceError, ref?: PuzzleRef): void | Promise<void>;
}

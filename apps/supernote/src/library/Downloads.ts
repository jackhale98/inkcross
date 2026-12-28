import {
  addDays,
  emptyMemory,
  fetchAll,
  DAYS_BACK,
  listAll,
  listOlder,
  localDay,
  lookAt,
  mergeMemory,
  olderKey,
  OWN_LIMIT,
  ownSource,
  parseAddress,
  readMemory,
  SourceError,
  SOURCES,
  type HttpClient,
  type Listing,
  type Offer,
  type PipelineHooks,
  type Puzzle,
  type PuzzleRef,
  type PuzzleSource,
  type SourceMemory,
  type SourceStatus,
} from '@inkcross/core';

import {errorText} from '../host/errors';
import {tabletHttp} from '../host/http';
import {note} from '../host/log';
import {nativeModule} from '../host/native';

/** With more new puzzles than this, the owner is asked first. */
const MANY = 3;
/** How many older puzzles to get at once. */
export const AMOUNTS = [5, 10, 25] as const;

const FILE = 'sources.json';
export const NEEDS_INTERNET = 'InkCross needs to use the internet to do this. Try again, and choose Always allow.';
const BUSY = 'InkCross is still busy with the last download. Try again in a moment.';

/** What the screen shows of a source. */
export interface SourceView {
  id: string;
  name: string;
  about: string;
  site: string;
  /** Has a button that hands out a few, and no switch. */
  collection: boolean;
  own: boolean;
  /** InkCross can also get puzzles from before this week. */
  older: boolean;
  on: boolean;
  status?: SourceStatus;
}

export type Today =
  | {kind: 'done'; lines: string[]}
  /** More than a few. `sure` is false when some may turn out not to exist. */
  | {kind: 'many'; count: number; sure: boolean; get: (newestOnly: boolean, progress: Progress) => Promise<string[]>};

type Progress = (done: number, total: number) => void;

/** What this needs from the library and the tablet. */
export interface Shelf {
  /**
   * Saves one puzzle. False if it was there already, or if the owner deleted it. `asked` means that they
   * want exactly this one, and then it does come back.
   */
  keep(puzzle: Puzzle, asked?: boolean): Promise<boolean>;
  backUp(): Promise<void>;
  askToUseInternet(): Promise<boolean>;
  now(): Date;
}

const puzzles = (n: number) => (n === 1 ? '1 puzzle' : `${n} puzzles`);
const clock = (iso: string) => {
  const d = new Date(iso);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** How one round of downloads went. */
class Round {
  got = new Map<string, number>();
  /** Puzzles that came, and were in the library already or deleted from it. */
  known = 0;
  /** Files of an archive that are gone, or that InkCross cannot read. */
  broken = 0;
  /** Days whose puzzle is not out yet, which is no fault. */
  early = new Set<string>();
  problems = new Map<string, {name: string; error: SourceError}>();

  /** What to tell the owner, one line each. */
  lines(nothing: string): string[] {
    const n = [...this.got.values()].reduce((a, b) => a + b, 0);
    const problems = [...this.problems.values()];
    const known = this.known ? [`${puzzles(this.known)} came that you already had, or had deleted.`] : [];
    if (this.broken) {
      known.push(`${this.broken === 1 ? '1 puzzle is' : `${this.broken} puzzles are`} no longer there, or of a kind that InkCross cannot read. It will not try ${this.broken === 1 ? 'it' : 'them'} again.`);
    }
    const said = n ? [`Got ${puzzles(n)}.`, ...known] : known.length ? known : this.early.size ? ['Today’s puzzle is not there yet. Try again later.'] : problems.length ? [] : [nothing];
    if (problems.length && problems.every(p => p.error.code === 'offline')) {
      return [...said, problems[0]!.error.message];
    }
    return [...said, ...problems.map(p => `${p.name}: ${p.error.message}`)];
  }
}

/**
 * Gets puzzles from the sites that the owner turned on, only when they ask for it. Every puzzle is saved
 * as soon as it is here, so a connection that breaks never costs what already came.
 */
export class Downloads {
  memory: SourceMemory = emptyMemory();
  private merged = false;
  private busy = false;

  constructor(private readonly shelf: Shelf, private readonly dir: string, private readonly copyDir: string, private readonly http: HttpClient = tabletHttp) {}

  // ---------- What is remembered ----------

  private read = async (folder: string): Promise<SourceMemory | null> => {
    const text = await nativeModule()
      .readText(`${folder}/${FILE}`)
      .catch(() => null);
    return text ? readMemory(text) : null;
  };
  private save = () => nativeModule().writeText(`${this.dir}/${FILE}`, JSON.stringify(this.memory));

  async load(): Promise<void> {
    this.memory = (await this.read(this.dir)) ?? emptyMemory();
  }
  /** Once files may be read: takes in what an earlier install left behind. */
  async merge(): Promise<void> {
    if (this.merged) {
      return;
    }
    const copy = await this.read(this.copyDir);
    this.merged = true;
    if (copy) {
      this.memory = mergeMemory(this.memory, copy);
      await this.save();
    }
  }
  /** Only after `merge`, or the copy could lose something. */
  async writeCopy(): Promise<void> {
    if (this.merged) {
      await nativeModule().writeText(`${this.copyDir}/${FILE}`, JSON.stringify(this.memory));
    }
  }

  // ---------- The sources ----------

  private get sources(): PuzzleSource[] {
    return [...SOURCES, ...this.memory.own.flatMap(o => ownSource(o) ?? [])];
  }
  private isOn = ({info}: PuzzleSource) => info.kind === 'regular' && (this.memory.on[info.id] ?? info.enabledByDefault);

  get anyOn(): boolean {
    return this.sources.some(this.isOn);
  }
  get views(): SourceView[] {
    return this.sources.map(s => {
      const {id, name, about, homepage, kind, hosting} = s.info;
      const own = this.memory.own.find(o => o.id === id);
      return {
        id,
        name,
        about: own?.address ?? about,
        site: parseAddress(homepage)?.host.replace(/^www\./, '') ?? '',
        collection: kind === 'collection',
        own: hosting === 'user',
        on: this.isOn(s),
        older: s.older !== undefined,
        ...(this.memory.status[id] ? {status: this.memory.status[id]} : {}),
      };
    });
  }
  async turn(id: string, on: boolean): Promise<void> {
    this.memory.on[id] = on;
    await this.save();
  }
  /** Its puzzles stay in the library. */
  async remove(id: string): Promise<void> {
    const m = this.memory;
    m.own = m.own.filter(o => o.id !== id);
    [m.on, m.had, m.status, m.listings].forEach(part => delete part[id]);
    delete m.listings[olderKey(id)];
    await this.save();
    // The copy would bring it back after an install.
    await this.writeCopy().catch(e => note(`the copy of the sources could not be written: ${errorText(e)}`));
  }

  // ---------- Getting puzzles ----------

  /** One at a time, also when the tablet has made the screens again in the meantime. */
  private async alone<T>(run: () => Promise<T>, busy: (line: string) => T): Promise<T> {
    if (this.busy) {
      return busy(BUSY);
    }
    this.busy = true;
    try {
      return (await this.shelf.askToUseInternet()) ? await run() : busy(NEEDS_INTERNET);
    } finally {
      this.busy = false;
    }
  }

  private get day(): string {
    return localDay(this.shelf.now());
  }

  private hooks(round: Round, progress: Progress = () => undefined, total = 0): PipelineHooks {
    let done = 0;
    return {
      afterList: (refs, {info}) => refs.filter(r => !this.memory.had[info.id]?.[r.key]),
      beforeFetch: () => {
        progress(done++, total);
        return true;
      },
      onImported: async (puzzle, ref) => {
        if (await this.keep(puzzle, ref)) {
          round.got.set(ref.sourceId, (round.got.get(ref.sourceId) ?? 0) + 1);
        } else {
          round.known++;
        }
      },
      onError: async ({info}, error, ref) => {
        await note(`${info.id}: ${error.code}`);
        const old = ref && (info.kind === 'collection' || (!!ref.date && ref.date < addDays(this.day, -DAYS_BACK)));
        if (old && (error.code === 'not-published' || error.code === 'bad-file')) {
          // Or the same few would be in the way each time.
          (this.memory.had[info.id] ??= {})[ref.key] = 'none';
          round.broken++;
          return;
        }
        if (ref?.guess && error.code === 'not-published') {
          if (ref.date! < addDays(this.day, -1)) {
            // There was none that day, so there is no need to ask again.
            (this.memory.had[info.id] ??= {})[ref.key] = 'none';
          } else {
            round.early.add(info.id);
          }
          return;
        }
        round.problems.set(info.id, {name: info.name, error});
      },
    };
  }

  private async keep(puzzle: Puzzle, ref: PuzzleRef, asked = false): Promise<boolean> {
    const kept = await this.shelf.keep(puzzle, asked);
    (this.memory.had[ref.sourceId] ??= {})[ref.key] = puzzle.id;
    await this.save();
    return kept;
  }

  private get asking() {
    return {today: this.day, http: this.http, listings: this.memory.listings};
  }

  /** Without the sites that asked to be left alone for a while. */
  private mayAsk(round: Round, sources: PuzzleSource[]): PuzzleSource[] {
    const now = this.shelf.now().toISOString();
    return sources.filter(({info}) => {
      const until = this.memory.status[info.id]?.waitUntil;
      if (!until || until <= now) {
        return true;
      }
      round.problems.set(info.id, {name: info.name, error: new SourceError('rate-limited', `The site asks apps to wait until ${clock(until)}.`, Date.parse(until) - Date.parse(now))});
      return false;
    });
  }

  private listing = (round: Round, sources: PuzzleSource[], hooks: PipelineHooks): Promise<Offer[]> => listAll(this.mayAsk(round, sources), this.asking, hooks);

  /** Writes down how it went for each source. */
  private async finish(round: Round, sources: PuzzleSource[]): Promise<void> {
    const now = this.shelf.now();
    const at = now.toISOString();
    for (const {info} of sources) {
      const error = round.problems.get(info.id)?.error;
      const got = round.got.get(info.id) ?? 0;
      const wait = error?.retryAfterMs;
      this.memory.status[info.id] = {
        at,
        ok: !error,
        text: error?.message ?? (got ? `Got ${puzzles(got)}` : round.early.has(info.id) ? 'Today’s puzzle is not there yet' : 'Nothing new'),
        ...(wait ? {waitUntil: new Date(now.getTime() + wait).toISOString()} : {}),
      };
    }
    await this.save();
    if (round.got.size) {
      await this.shelf.backUp();
    }
  }

  private async get(round: Round, sources: PuzzleSource[], offers: Offer[], progress: Progress): Promise<void> {
    const total = offers.reduce((n, o) => n + o.refs.length, 0);
    await fetchAll(offers, this.http, () => this.shelf.now(), this.hooks(round, progress, total));
    await this.finish(round, sources);
  }

  /** Everything new from the last week. Comes at once, unless it is a lot. */
  today(progress: Progress = () => undefined): Promise<Today> {
    const nothing = 'No new puzzles today.';
    const done = (...lines: string[]): Today => ({kind: 'done', lines});
    return this.alone<Today>(async () => {
      const round = new Round();
      const sources = this.sources.filter(this.isOn);
      const offers = await this.listing(round, sources, this.hooks(round));
      const refs = offers.flatMap(o => o.refs);
      if (refs.length > MANY) {
        return {
          kind: 'many',
          count: refs.length,
          sure: !refs.some(r => r.guess),
          get: (newestOnly, report) =>
            this.alone(
              async () => {
                await this.get(round, sources, newestOnly ? offers.map(o => ({...o, refs: o.refs.slice(0, 1)})) : offers, report);
                return round.lines(nothing);
              },
              line => [line],
            ),
        };
      }
      await this.get(round, sources, offers, progress);
      return done(...round.lines(nothing));
    }, done);
  }

  /** The newest `count` that the owner does not have, however old they are. */
  more(id: string, count: number, progress: Progress = () => undefined): Promise<string[]> {
    return this.alone(
      async () => {
        const round = new Round();
        const sources = this.mayAsk(round, this.sources.filter(s => s.info.id === id));
        const offers: Offer[] = [];
        for (const s of sources) {
          const offer = await listOlder(s, count, key => !this.memory.had[id]?.[key], this.asking, this.hooks(round));
          offer && offers.push(offer);
        }
        await this.get(round, sources, offers, progress);
        return round.lines(
          this.memory.listings[olderKey(id)]?.end ? 'You already have every puzzle from this site.' : 'Nothing new on the pages that InkCross looked at. Tap again to look further back.',
        );
      },
      line => [line],
    );
  }

  /** Tries an address, and keeps it only if a puzzle really comes from it. */
  async add(address: string): Promise<{ok: boolean; lines: string[]}> {
    const sorry = (...lines: string[]) => ({ok: false, lines});
    const what = lookAt(address);
    if ('problem' in what) {
      return sorry(what.problem);
    }
    const {own} = this.memory;
    const once = what.kind === 'puzzle';
    if (own.some(o => o.address === address)) {
      return sorry('You have this address already.');
    }
    if (!once && own.length >= OWN_LIMIT) {
      return sorry(`You can have ${OWN_LIMIT} addresses of your own. Remove one first.`);
    }
    return this.alone(async () => {
      const mine = {id: once ? 'link' : `own-${this.shelf.now().getTime().toString(36)}`, address};
      const source = ownSource(mine)!;
      let title = '';
      let error: SourceError | null = null;
      let listing: Listing = {refs: []};
      const {onError, ...hooks} = this.hooks(new Round());
      const failed = (s: PuzzleSource, e: SourceError, ref?: PuzzleRef) => {
        error = e;
        return onError?.(s, e, ref);
      };
      try {
        listing = await source.list({from: addDays(this.day, -6), to: this.day, http: this.http});
        await fetchAll([{source, refs: listing.refs.slice(0, 7)}], this.http, () => this.shelf.now(), {
          ...hooks,
          beforeFetch: () => !title,
          onImported: async (puzzle, ref) => {
            await this.keep(puzzle, ref, true);
            title = puzzle.title;
          },
          onError: failed,
        });
      } catch (e) {
        await failed(source, e instanceof SourceError ? e : new SourceError('layout-changed', errorText(e)));
      }
      if (!title) {
        delete this.memory.had[mine.id];
        return sorry(this.whyNot(what.kind, error));
      }
      if (!once) {
        this.memory.own.push(mine);
        this.memory.on[mine.id] = true;
        this.memory.status[mine.id] = {at: this.shelf.now().toISOString(), ok: true, text: 'Got 1 puzzle'};
        if (listing.etag || listing.lastModified) {
          this.memory.listings[mine.id] = listing;
        }
        await this.save();
      }
      await this.shelf.backUp();
      return {ok: true, lines: once ? [`Added “${title}”.`] : [`It works. Added “${title}”, and ${source.info.name} is now one of your sites.`]};
    }, sorry);
  }

  private whyNot(kind: 'puzzle' | 'dated' | 'page', error: SourceError | null): string {
    if (kind === 'page' && (!error || error.code === 'layout-changed')) {
      return 'There are no links to puzzle files on this page.';
    }
    if (error && error.code !== 'not-published') {
      return error.message;
    }
    return kind === 'dated' ? 'There was no puzzle at this address on any of the last seven days.' : 'There is no puzzle at this address.';
  }
}

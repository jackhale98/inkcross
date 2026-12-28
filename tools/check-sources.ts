/**
 * Asks the real sites whether each source still works: `npm run sources:check`. Only ever run by hand,
 * never by a build. Reads robots.txt first, takes one puzzle from each site and keeps nothing.
 */
import { addDays, fetchOne, listOlder, localDay, SourceError, SOURCES, type HttpClient, type Listing, type PuzzleSource } from '../packages/core/src';

const USER_AGENT = 'InkCross/0.1 (personal crossword app)';

const http: HttpClient = {
  async get({ url, headers }) {
    let r: Response;
    try {
      r = await fetch(url, { headers: { 'User-Agent': USER_AGENT, ...headers }, signal: AbortSignal.timeout(20000) });
    } catch (e) {
      throw new SourceError((e as Error).name === 'TimeoutError' ? 'timeout' : 'offline');
    }
    return { status: r.status, finalUrl: r.url, headers: Object.fromEntries(r.headers), bytes: new Uint8Array(await r.arrayBuffer()) };
  },
};

/** The rules for everybody, and those for us if a site ever names InkCross. True if `path` may be fetched. */
function robotsAllow(text: string, path: string): boolean {
  let forUs = false;
  let inRules = true;
  let best = { length: -1, allow: true };
  for (const line of text.split(/\r?\n/)) {
    const [, name, value] = /^\s*([A-Za-z-]+)\s*:\s*([^#]*?)\s*(?:#.*)?$/.exec(line) ?? [];
    const key = name?.toLowerCase();
    if (key === 'user-agent') {
      if (inRules) forUs = false;
      inRules = false;
      forUs ||= value === '*' || /inkcross/i.test(value!);
    } else if (key === 'allow' || key === 'disallow') {
      inRules = true;
      if (!forUs || !value) continue;
      const rule = new RegExp(`^${value.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}`);
      if (rule.test(path) && (value.length > best.length || (value.length === best.length && key === 'allow'))) best = { length: value.length, allow: key === 'allow' };
    }
  }
  return best.allow;
}

async function check(source: PuzzleSource, today: string): Promise<string> {
  const robots = await http.get({ url: `${new URL(source.info.homepage).origin}/robots.txt` });
  const rules = robots.status === 200 ? new TextDecoder().decode(robots.bytes) : '';
  const polite: HttpClient = {
    get: req => {
      if (!robotsAllow(rules, new URL(req.url).pathname)) throw new SourceError('blocked', `robots.txt does not allow ${req.url}`);
      return http.get(req);
    },
  };
  let trouble = '';
  const { refs } = await source.list({ from: addDays(today, -6), to: today, http: polite });
  // One step into the archive. Each source that has more pages is asked for the second one.
  const listings: Record<string, Listing> = {};
  const first = new Set(refs.map(r => r.key));
  const older = source.older ? await listOlder(source, 1, key => !first.has(key), { today, http: polite, listings }, { onError: (_, e) => void (trouble = e.code) }) : null;
  const deep = older?.refs[0];
  const oldest = deep && (await fetchOne(source, deep, polite, new Date().toISOString()));
  const behind = trouble ? `archive: ${trouble}` : oldest ? `archive: ${oldest.width}×${oldest.height}${deep.date ? ` of ${deep.date}` : ''}` : 'archive: one page';
  const newest = refs[0]!;
  const puzzle = await fetchOne(source, newest, polite, new Date().toISOString());
  return `${refs.length} links, newest ${newest.date ?? 'without a date'}: ${puzzle.width}×${puzzle.height}, ${puzzle.clues.length} clues, ${puzzle.cells.some(c => c.solution) ? 'with' : 'without'} answers, notes ${puzzle.notes ? 'yes' : 'no'}; ${behind}`;
}

async function main() {
  let failed = 0;
  for (const source of SOURCES) {
    try {
      console.log(`works  ${source.info.name}: ${await check(source, localDay(new Date()))}`);
    } catch (e) {
      failed++;
      console.log(`FAILS  ${source.info.name}: ${e instanceof SourceError ? `${e.code}. ` : ''}${(e as Error).message}`);
    }
  }
  process.exitCode = failed ? 1 : 0;
}
void main();

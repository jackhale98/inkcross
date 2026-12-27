/**
 * Finds puzzle links on a web page or in a feed. Pages are untrusted and can be large, so this walks
 * forward once and never searches the same text twice.
 */
import { cleanLine } from '../text/clueText';
import { addressText, resolveLink, type Address } from './url';

export interface FoundLink {
  url: string;
  title?: string;
  date?: string;
}

const MOST = 500;
const TAGS = ['a', 'link', 'enclosure'];

/** Every address that a tag points to, in order. */
function hrefs(text: string): string[] {
  const out: string[] = [];
  let at = 0;
  while (out.length < 5000) {
    at = text.indexOf('<', at);
    if (at < 0) break;
    const name = /^[a-z]+(?=\s)/i.exec(text.slice(at + 1, at + 12))?.[0].toLowerCase();
    if (!name || !TAGS.includes(name)) {
      at++;
      continue;
    }
    const end = text.indexOf('>', at);
    if (end < 0) break;
    const m = /\s(?:href|url)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(text.slice(at, Math.min(end, at + 3000)));
    const href = m && (m[1] ?? m[2] ?? m[3]);
    if (href) out.push(cleanLine(href));
    at = end;
  }
  return out;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** The day as the feed writes it, from "Thu, 24 Dec 2026 13:00:44 +0000" or "2026-12-24T13:00:44Z". */
export function feedDate(text: string): string | undefined {
  const iso = /\b(\d{4}-\d\d-\d\d)(?:T|\b)/.exec(text)?.[1];
  const [, d, name, y] = /\b(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})\b/.exec(text) ?? [];
  const month = name ? MONTHS.indexOf(name.toLowerCase()) + 1 : 0;
  const date = month ? `${y}-${String(month).padStart(2, '0')}-${d!.padStart(2, '0')}` : iso;
  return date && isDay(date) ? date : undefined;
}

export function isDay(date: string): boolean {
  const [, m, d] = date.split('-').map(Number);
  return /^\d{4}-\d\d-\d\d$/.test(date) && m! >= 1 && m! <= 12 && d! >= 1 && d! <= 31;
}

/** What stands between the first `<name …>` and its end tag. */
function inside(text: string, name: string): string | undefined {
  const open = new RegExp(`<${name}(?:\\s[^>]{0,500})?>`, 'i').exec(text);
  if (!open) return undefined;
  const from = open.index + open[0].length;
  const to = text.indexOf(`</${name}`, from);
  return to < 0 ? undefined : text.slice(from, Math.min(to, from + 5000)).replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '');
}

const isFeed = (text: string) => /<(rss|feed|rdf:RDF)[\s>]/i.test(text.slice(0, 3000));

/** "December_2009.puz" → "December 2009" */
function nameInPath(path: string): string | undefined {
  let name = path.slice(path.lastIndexOf('/') + 1).replace(/\.\w+$/, '');
  try {
    name = decodeURIComponent(name);
  } catch {
    // Keep it as it is.
  }
  return cleanLine(name.replace(/[_+-]+/g, ' ')) || undefined;
}

/** `match` looks at the path alone, so that "/player?file=x.puz" is not taken for a puzzle. */
export function puzzleLinks(text: string, base: Address, match: RegExp, sameHost: boolean): FoundLink[] {
  const found: FoundLink[] = [];
  const seen = new Set<string>();
  const pick = (part: string, once: boolean, about: (path: string) => Omit<FoundLink, 'url'>) => {
    for (const href of hrefs(part)) {
      const link = resolveLink(base, href);
      if (!link || !match.test(link.path) || (sameHost && link.host !== base.host)) continue;
      const url = addressText(link);
      if (seen.has(url)) continue;
      seen.add(url);
      found.push({ url, ...about(link.path) });
      if (once || found.length >= MOST) return;
    }
  };
  if (!isFeed(text)) {
    pick(text, false, path => ({ title: nameInPath(path) }));
    return found;
  }
  for (const item of text.split(/<(?:item|entry)[\s>]/i).slice(1, MOST + 1)) {
    const title = cleanLine(inside(item, 'title') ?? '') || undefined;
    const date = feedDate(inside(item, 'pubDate') ?? inside(item, 'published') ?? inside(item, 'updated') ?? inside(item, 'dc:date') ?? '');
    // Some feeds carry their page as escaped text.
    const body = /&lt;a\s/i.test(item) ? item.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&') : item;
    pick(body, true, () => ({ ...(title ? { title } : {}), ...(date ? { date } : {}) }));
  }
  return found;
}

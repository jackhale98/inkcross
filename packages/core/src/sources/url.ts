/** Web addresses, without the `URL` class: the tablet's JavaScript has only part of it. */

export interface Address {
  origin: string;
  host: string;
  path: string;
  query: string;
}

/** Only https, only names with a dot, and no user names or odd ports hidden inside. Null for anything else. */
export function parseAddress(text: string): Address | null {
  const m = /^https:\/\/((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,30})(?::443)?(\/[^?#]*)?(\?[^#]*)?(?:#.*)?$/i.exec(text);
  if (!m || text.length > 2000 || /[^\x21-\x7e]|[\\"<>^`|]/.test(text)) return null;
  const host = m[1]!.toLowerCase();
  return { origin: `https://${host}`, host, path: tidyPath(m[2] ?? '/'), query: m[3] ?? '' };
}

export const addressText = (a: Address): string => a.origin + a.path + a.query;

function tidyPath(path: string): string {
  const out: string[] = [];
  const parts = path.split('/').slice(1);
  parts.forEach((p, i) => {
    const last = i === parts.length - 1;
    if (p === '..') out.pop();
    else if (p !== '.') out.push(p);
    if ((p === '.' || p === '..') && last) out.push('');
  });
  return `/${out.join('/')}`;
}

/** What a link on a page points to. `http:` links are tried as https, because plain http is not allowed on the tablet. */
export function resolveLink(base: Address, href: string): Address | null {
  let link = href.trim();
  try {
    link = link.replace(/[^\x21-\x7e]+/g, c => encodeURIComponent(c));
  } catch {
    return null;
  }
  if (/^https?:\/\//i.test(link)) return parseAddress(link.replace(/^https?/i, 'https'));
  if (/^[a-z][a-z0-9+.-]*:/i.test(link) || link.startsWith('#') || link === '') return null;
  if (link.startsWith('//')) return parseAddress(`https:${link}`);
  if (link.startsWith('/')) return parseAddress(base.origin + link);
  if (link.startsWith('?')) return parseAddress(base.origin + base.path + link);
  return parseAddress(base.origin + base.path.slice(0, base.path.lastIndexOf('/') + 1) + link);
}

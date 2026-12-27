/** Days as ISO text, counted without time zones: whoever calls says what today is. */

const at = (date: string): Date => new Date(`${date}T00:00:00Z`);

export const addDays = (date: string, n: number): string => new Date(at(date).getTime() + n * 86400000).toISOString().slice(0, 10);

/** The day it is where the tablet is. */
export function localDay(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** A day that exists, as "2026-12-27". */
export function isDay(date: string): boolean {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return false;
  const day = at(date);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === date;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const DATE_PARTS = ['yyyy', 'yy', 'MMMM', 'MM', 'M', 'dd', 'd'] as const;

/** Fills in "{yyyy}", "{MM}" and so on. */
export function fillDate(pattern: string, date: string): string {
  const [y, m, d] = date.split('-') as [string, string, string];
  const parts: Record<string, string> = {
    yyyy: y, yy: y.slice(2), MMMM: MONTHS[Number(m) - 1]!, MM: m, M: String(Number(m)), dd: d, d: String(Number(d)),
  };
  return pattern.replace(/\{(\w+)\}/g, (whole, name: string) => parts[name] ?? whole);
}

export const hasDate = (pattern: string): boolean => /\{(d|dd)\}/.test(pattern) && /\{(M|MM|MMMM)\}/.test(pattern);

/**
 * The day that a title or a file name speaks of: "2026-12-24", "daily20261224.puz", "December 24, 2026" or
 * "24 Dec 2026". Short forms such as 12/11/10 can be read in several ways, so they count as no date.
 */
export function dateIn(text: string): string | undefined {
  const two = (n: string) => n.padStart(2, '0');
  const byName = (name: string, d: string, y: string) => {
    const m = MONTHS.findIndex(long => long.slice(0, 3).toLowerCase() === name.slice(0, 3).toLowerCase() && long.toLowerCase().startsWith(name.toLowerCase().replace(/^sept$/, 'sep')));
    return m < 0 ? '' : `${y}-${two(String(m + 1))}-${two(d)}`;
  };
  const found: string[] = [];
  for (const [, y, , m, d] of text.matchAll(/(?<!\d)((?:19|20)\d\d)([-_. ]?)(\d\d)\2(\d\d)(?!\d)/g)) found.push(`${y}-${m}-${d}`);
  for (const [, m, d, y] of text.matchAll(/(?<![a-z])([a-z]{3,9})\.? {0,2}(\d{1,2})(?:st|nd|rd|th)?,? {1,2}((?:19|20)\d\d)(?!\d)/gi)) found.push(byName(m!, d!, y!));
  for (const [, d, m, y] of text.matchAll(/(?<!\d)(\d{1,2})(?:st|nd|rd|th)? {1,2}([a-z]{3,9})\.?,? {1,2}((?:19|20)\d\d)(?!\d)/gi)) found.push(byName(m!, d!, y!));
  return found.find(isDay);
}

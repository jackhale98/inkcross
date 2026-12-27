/** Days as ISO text, counted without time zones: whoever calls says what today is. */

const at = (date: string): Date => new Date(`${date}T00:00:00Z`);

export const addDays = (date: string, n: number): string => new Date(at(date).getTime() + n * 86400000).toISOString().slice(0, 10);

/** The day it is where the tablet is. */
export function localDay(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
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

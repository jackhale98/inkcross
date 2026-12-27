import {weekday} from '@inkcross/core';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** "2026-12-27…" as "27 Dec", with the year when it is another one. */
export function shortDate(iso: string, year: number): string {
  const [, y, m, d] = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso) ?? [];
  const month = MONTHS[Number(m) - 1]?.slice(0, 3);
  return month ? `${Number(d)} ${month}${Number(y) === year ? '' : ` ${y}`}` : '';
}

/** With the weekday, which says something about how hard a daily puzzle is. */
export const puzzleDate = (day: string, year: number): string => `${WEEKDAYS[weekday(day)]} ${shortDate(day, year)}`;

/** "2026-12" as "December 2026". */
export const monthName = (month: string): string => `${MONTHS[Number(month.slice(5)) - 1]} ${Number(month.slice(0, 4))}`;

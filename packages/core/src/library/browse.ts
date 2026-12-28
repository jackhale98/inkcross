/** Finding puzzles in the library: by day, by how far they are, by tag, and by where they came from. */
import { addDays } from '../sources/days';
import { listed, type Library, type LibraryEntry } from './library';
import { LEVELS, sortedTags } from './tags';

/** The puzzles in the list, or the archived ones. */
export const shelf = (library: Library, archived = false): LibraryEntry[] => library.entries.filter(e => (e.archived === true) === archived);

// ---------- Filters ----------

/** The owner's own tags, with how many of these puzzles have each. Difficulties are left out. */
export function ownTags(entries: readonly LibraryEntry[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const e of entries) for (const t of e.tags ?? []) if (!LEVELS.includes(t)) counts.set(t, (counts.get(t) ?? 0) + 1);
  return sortedTags([...counts.keys()]).map(tag => ({ tag, count: counts.get(tag)! }));
}

export type State = 'new' | 'started' | 'solved';

export const stateOf = (e: LibraryEntry): State => (e.progress?.done ? 'solved' : e.note ? 'started' : 'new');

/** Everything that is set has to fit. Left out means any. */
export interface Filter {
  /** The archived puzzles, and not the others. */
  archived?: true;
  state?: State;
  /** Any one of these. */
  levels?: string[];
  /** All of these. */
  tags?: string[];
  sourceId?: string;
  /** 'none' for puzzles without a date. */
  day?: string;
}

export function fits(e: LibraryEntry, f: Filter): boolean {
  const has = (t: string) => e.tags?.includes(t) === true;
  return (
    (e.archived === true) === (f.archived === true) &&
    (!f.state || stateOf(e) === f.state) &&
    (!f.levels?.length || f.levels.some(has)) &&
    (f.tags ?? []).every(has) &&
    (!f.sourceId || e.sourceId === f.sourceId) &&
    (!f.day || (e.date ?? 'none') === f.day)
  );
}

export const browse = (library: Library, filter: Filter): LibraryEntry[] => listed(library).filter(e => fits(e, filter));

export const isEmptyFilter = (f: Filter): boolean => !f.archived && !f.state && !f.levels?.length && !f.tags?.length && !f.sourceId && !f.day;

// ---------- The calendar ----------

export interface DayCount {
  count: number;
  solved: number;
}

/** The puzzles of each day that has any, without the archived ones. */
export function daysWith(library: Library): Map<string, DayCount> {
  const days = new Map<string, DayCount>();
  for (const e of shelf(library)) {
    if (!e.date) continue;
    const day = days.get(e.date) ?? { count: 0, solved: 0 };
    day.count++;
    if (stateOf(e) === 'solved') day.solved++;
    days.set(e.date, day);
  }
  return days;
}

/** "2026-12", oldest first, without empty months. */
export const monthsWith = (days: Map<string, DayCount>): string[] => [...new Set([...days.keys()].map(d => d.slice(0, 7)))].sort();

/** Weeks from Monday to Sunday, because daily puzzles get harder from Monday on. Null is a day of another month. */
export function weeksOf(month: string): (string | null)[][] {
  const first = `${month}-01`;
  const weeks: (string | null)[][] = [];
  let day = addDays(first, -weekday(first));
  while (day <= first || day.startsWith(month)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)).map(d => (d.startsWith(month) ? d : null)));
    day = addDays(day, 7);
  }
  return weeks;
}

/** 0 is Monday. */
export const weekday = (day: string): number => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;

/** Where the buttons of the calendar lead: to the nearest month with puzzles, a month or a year away. */
export function monthNear(months: readonly string[], from: string, step: 'month' | 'year', back: boolean): string | undefined {
  const rest = months.filter(m => (back ? m < from : m > from));
  if (step === 'month') return back ? rest[rest.length - 1] : rest[0];
  const target = `${Number(from.slice(0, 4)) + (back ? -1 : 1)}${from.slice(4)}`.padStart(7, '0');
  return back ? [...rest].reverse().find(m => m <= target) ?? rest[0] : rest.find(m => m >= target) ?? rest[rest.length - 1];
}

/** What the owner calls their puzzles. */
import { isHidden } from './names';

/** Tags like any other, except that a puzzle has at most one of them. */
export const LEVELS = ['Easy', 'Medium', 'Hard'];
const LONGEST_TAG = 20;
/** For one puzzle besides its difficulty, and for the whole library. More would not fit on the screen. */
export const MOST_TAGS = 6;
export const MOST_TAGS_IN_ALL = 18;

/** As typed, on one line. Empty when there is nothing left of it. */
export function cleanTag(text: string): string {
  const tag = [...text].map(ch => (isHidden(ch) ? ' ' : ch)).join('').replace(/\s+/g, ' ').trim();
  const short = [...tag].slice(0, LONGEST_TAG).join('').trim();
  return LEVELS.find(l => l.toLowerCase() === short.toLowerCase()) ?? short;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** On or off. A new difficulty takes the place of the old one. */
export function toggleTag(tags: readonly string[], tag: string): string[] {
  if (tags.some(t => same(t, tag))) return tags.filter(t => !same(t, tag));
  const rest = LEVELS.includes(tag) ? tags.filter(t => !LEVELS.includes(t)) : [...tags];
  return [...rest, tag];
}

/** No tag twice, one difficulty at most, and no more than fit. */
export function tidyTags(tags: readonly string[]): string[] {
  const once = tags.map(cleanTag).filter((t, i, all) => t && all.findIndex(o => same(o, t)) === i);
  const own = once.filter(t => !LEVELS.includes(t)).slice(0, MOST_TAGS);
  return [...once.filter(t => LEVELS.includes(t)).slice(0, 1), ...own];
}

const place = (tag: string) => (LEVELS.includes(tag) ? LEVELS.indexOf(tag) : LEVELS.length);

/** The difficulty first, then the others by name. */
export const sortedTags = (tags: readonly string[]): string[] =>
  [...tags].sort((a, b) => place(a) - place(b) || (a.toLowerCase() < b.toLowerCase() ? -1 : 1));

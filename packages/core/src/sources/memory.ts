/** What the app remembers about its sources, in one small JSON file. */
import { lookAt, OWN_LIMIT, type OwnSource } from './own';
import { isDay } from './days';
import { olderKey } from './pipeline';
import type { Listing, PuzzleRef } from './types';

export interface SourceStatus {
  at: string;
  ok: boolean;
  text: string;
  /** The site asked to be left alone until then. */
  waitUntil?: string;
}

export interface SourceMemory {
  schema: 1;
  /** What the owner turned on or off, by source. */
  on: Record<string, boolean>;
  /** The owner does not want to choose sources now. */
  later: boolean;
  own: OwnSource[];
  /** By source and then key: the id of the puzzle that came, or 'none' for a day that had none. */
  had: Record<string, Record<string, string>>;
  status: Record<string, SourceStatus>;
  listings: Record<string, Listing>;
}

export const emptyMemory = (): SourceMemory => ({ schema: 1, on: {}, later: false, own: [], had: {}, status: {}, listings: {} });

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string';
const entries = (v: unknown): [string, unknown][] => (isObject(v) ? Object.entries(v).filter(([k]) => k !== '__proto__') : []);
const isRef = (v: unknown): v is PuzzleRef =>
  isObject(v) && [v.sourceId, v.key, v.url].every(isText) && (v.title === undefined || isText(v.title)) && (v.date === undefined || (isText(v.date) && isDay(v.date)));

/** Null if it cannot be used at all. Otherwise only what is damaged is dropped. */
export function readMemory(text: string): SourceMemory | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(v) || v.schema !== 1) return null;
  const m = emptyMemory();
  entries(v.on).forEach(([id, on]) => typeof on === 'boolean' && (m.on[id] = on));
  m.later = v.later === true;
  if (Array.isArray(v.own)) {
    m.own = (v.own as unknown[])
      .filter((o): o is OwnSource & Loose => isObject(o) && isText(o.id) && isText(o.address) && !('problem' in lookAt(o.address)))
      .slice(0, OWN_LIMIT)
      .map(({ id, address }) => ({ id, address }));
  }
  entries(v.had).forEach(([id, keys]) => (m.had[id] = Object.fromEntries(entries(keys).filter((e): e is [string, string] => isText(e[1])))));
  entries(v.status).forEach(([id, s]) => {
    if (isObject(s) && isText(s.at) && isText(s.text)) {
      m.status[id] = { at: s.at, ok: s.ok === true, text: s.text, ...(isText(s.waitUntil) ? { waitUntil: s.waitUntil } : {}) };
    }
  });
  entries(v.listings).forEach(([id, l]) => {
    if (isObject(l) && Array.isArray(l.refs) && l.refs.every(isRef)) {
      m.listings[id] = {
        refs: l.refs,
        ...(isText(l.etag) ? { etag: l.etag } : {}),
        ...(isText(l.lastModified) ? { lastModified: l.lastModified } : {}),
        ...(Number.isInteger(l.pages) && (l.pages as number) > 0 ? { pages: l.pages as number } : {}),
        ...(l.end === true ? { end: true as const } : {}),
        ...(isText(l.day) && isDay(l.day) ? { day: l.day } : {}),
        ...(isText(l.top) ? { top: l.top } : {}),
      };
    }
  });
  return m;
}

/** After a fresh install: the copy fills in whatever is not known here. */
export function mergeMemory(here: SourceMemory, copy: SourceMemory): SourceMemory {
  const own = [...here.own, ...copy.own.filter(c => !here.own.some(o => o.address === c.address || o.id === c.id))].slice(0, OWN_LIMIT);
  const had = { ...copy.had };
  Object.entries(here.had).forEach(([id, keys]) => (had[id] = { ...had[id], ...keys }));
  // The place in each archive, or its pages would all be read again to find something new.
  const places = Object.entries(copy.listings).filter(([id]) => id.endsWith(olderKey('')));
  return { ...here, on: { ...copy.on, ...here.on }, later: here.later || copy.later, own, had, listings: { ...Object.fromEntries(places), ...here.listings } };
}

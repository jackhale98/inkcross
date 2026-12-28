import type {Library} from '@inkcross/core';

import {step} from '../host/log';
import {nativeModule, type FoundFile} from '../host/native';
import {cards} from './cards';
import {ENDINGS} from './importer';
import {folderOf, isZip, puzzlePlaces, shown} from './paths';

/** What one folder can show. A .zip in it counts with every puzzle that it holds. */
const MOST_FILES = 20000;
const MOST_FOLDERS = 5000;

/** A folder, a card, or a .zip, which opens like a folder. */
export interface Inner {
  path: string;
  name: string;
  /** How many puzzle files are in a .zip. Folders are not looked into. */
  files?: number;
}

/** What there is to choose from in one place. */
export interface Shelf {
  /** '' for the list of every place that a plugin may read. */
  path: string;
  /** Where Up leads. */
  up?: string;
  folders: Inner[];
  files: FoundFile[];
  /** There is more than `MOST_FILES`. */
  cut: boolean;
}

const byName = <T>(name: (t: T) => string) => (x: T, y: T) => {
  const [a, b] = [name(x).toLowerCase(), name(y).toLowerCase()];
  return a < b ? -1 : a > b ? 1 : 0;
};

/** The name of a file, with the folder in front of it when a .zip has folders inside. */
export const nameIn = (f: FoundFile) => f.path.slice(folderOf(f.path).length).replace(/^!?\//, '');

/** Opens the first of these places that is there and may be read, or else the list of all places. */
export async function lookIn(wanted: readonly (string | undefined)[]): Promise<Shelf> {
  const native = nativeModule();
  const inTablet = await cards();
  const places = puzzlePlaces(inTablet);
  let path = '';
  for (const p of wanted) {
    if (p && places.some(place => p === place || p.startsWith(`${place}/`)) && (await native.exists(p))) {
      path = p;
      break;
    }
  }
  if (!path) {
    const there = await Promise.all(places.map(p => native.exists(p)));
    const name = (p: string) => inTablet.find(({id}) => p === `/storage/${id}`)?.name || shown(p);
    return {path, folders: places.filter((_, i) => there[i]).map(p => ({path: p, name: name(p)})), files: [], cut: false};
  }
  const up = places.includes(path) ? '' : path.slice(0, path.lastIndexOf('/'));
  const list = (folder: string) => step('look into a folder', 30000, () => native.listFiles(folder, 0, ENDINGS, MOST_FILES));
  if (isZip(path)) {
    const files = await list(up);
    const packed = files.filter(f => folderOf(f.path) === path);
    // A folder can have a name like that too.
    if (packed.length) {
      return {path, up, folders: [], files: packed.sort(byName(nameIn)), cut: files.length >= MOST_FILES};
    }
  }
  const found = await list(path);
  const files: FoundFile[] = [];
  const zips = new Map<string, number>();
  for (const f of found) {
    if (f.path === `${path}/${f.name}`) {
      files.push(f);
    } else {
      zips.set(folderOf(f.path), (zips.get(folderOf(f.path)) ?? 0) + 1);
    }
  }
  const names = await step('look for folders', 10000, () => native.listFolders(path, MOST_FOLDERS));
  const folders: Inner[] = [...names.map(name => ({path: `${path}/${name}`, name})), ...[...zips].map(([zip, n]) => ({path: zip, name: zip.slice(path.length + 1), files: n}))];
  return {path, up, folders: folders.sort(byName(f => f.name)), files: files.sort(byName(nameIn)), cut: found.length >= MOST_FILES};
}

/** `read` was read by a build that did not keep which puzzle is in it. */
export type FileState = 'new' | 'here' | 'archived' | 'deleted' | 'failed' | 'read';

/** What InkCross knows of each file. */
export function statesOf({entries, removed, seen}: Library, files: readonly FoundFile[]): Map<string, FileState> {
  const archived = new Map(entries.map(e => [e.id, !!e.archived]));
  const gone = new Set(removed);
  const state = (f: FoundFile): FileState => {
    const known = seen[f.path];
    if (!known || known.size !== f.size || known.modified !== f.modified) {
      return 'new';
    }
    if (known.failed) {
      return 'failed';
    }
    if (known.id === undefined) {
      return 'read';
    }
    const put = archived.get(known.id);
    return put === undefined ? (gone.has(known.id) ? 'deleted' : 'new') : put ? 'archived' : 'here';
  };
  return new Map(files.map(f => [f.path, state(f)]));
}

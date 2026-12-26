import {cellAt, sha256Hex, utf8Encode, type GridGeometry, type InkStroke} from '@inkcross/core';
import {PluginFileAPI, type Element} from 'sn-plugin-lib';

import {unwrap} from './host';

/** A saved stroke, packed small: x,y pairs, then pressures, then the recogniser's X,Y,Flag,time. */
export interface RawStroke {
  uuid: string;
  num: number;
  layer: number;
  status: number;
  thickness: number;
  penType: number;
  penColor: number;
  userData: string;
  xy: number[];
  pressure?: number[];
  recogn?: number[];
  hiddenPoints?: number;
  erasedBy?: number[];
}

export const MARK_TAG = 'inkcross:mark';

export function readPage(path: string, page: number): Promise<Element[]> {
  return PluginFileAPI.getElements(page, path).then(r => unwrap<Element[] | null>(r) ?? []);
}

export const strokesOf = (elements: Element[]): Element[] => elements.filter(e => e.type === 0 && !!e.stroke);

const round = (n: number) => Math.round(n * 100) / 100;

export async function readStroke(e: Element, withExtras: boolean): Promise<RawStroke> {
  const s = e.stroke!;
  const n = await s.points.size();
  const points = n > 0 ? await s.points.getRange(0, n) : [];
  const xy: number[] = [];
  for (const p of points) {
    xy.push(round(p.x), round(p.y));
  }
  const raw: RawStroke = {
    uuid: e.uuid,
    num: e.numInPage,
    layer: e.layerNum,
    status: e.status,
    thickness: e.thickness,
    penType: s.penType,
    penColor: s.penColor,
    userData: e.userData ?? '',
    xy,
  };
  if (withExtras) {
    const [pressures, recogn, drawn, erased] = await Promise.all([
      all(s.pressures),
      all(s.recognPoints),
      all(s.flagDraw),
      all(s.eraseLineTrailNums),
    ]);
    raw.pressure = pressures;
    raw.recogn = recogn.flatMap(r => [r.X, r.Y, r.Flag, r.timestamp]);
    raw.hiddenPoints = drawn.filter(d => d === false).length;
    raw.erasedBy = erased;
  }
  return raw;
}

interface Accessor<T> {
  size(): Promise<number>;
  getRange(start: number, count: number): Promise<T[]>;
}

async function all<T>(a: Accessor<T> | null | undefined): Promise<T[]> {
  if (!a) {
    return [];
  }
  const n = await a.size();
  return n > 0 ? a.getRange(0, n) : [];
}

/** Reads many strokes, a few at a time. */
export async function readStrokes(elements: Element[], batch: number, withExtras: boolean): Promise<RawStroke[]> {
  const out: RawStroke[] = [];
  for (let i = 0; i < elements.length; i += batch) {
    out.push(...(await Promise.all(elements.slice(i, i + batch).map(e => readStroke(e, withExtras)))));
  }
  return out;
}

/** Same ink, same hash, whatever order the tablet lists it in. */
export function inkHash(strokes: RawStroke[]): string {
  const lines = strokes.map(s => `${s.penType}|${s.xy.join(',')}`).sort();
  return sha256Hex(utf8Encode(lines.join('\n')));
}

export function toInk(s: RawStroke): InkStroke {
  const points = [];
  for (let i = 0; i + 1 < s.xy.length; i += 2) {
    points.push({x: s.xy[i]!, y: s.xy[i + 1]!});
  }
  return {id: s.uuid, points};
}

export function bounds(xy: number[]): {left: number; top: number; right: number; bottom: number} | null {
  if (xy.length < 2) {
    return null;
  }
  const b = {left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity};
  for (let i = 0; i + 1 < xy.length; i += 2) {
    b.left = Math.min(b.left, xy[i]!);
    b.right = Math.max(b.right, xy[i]!);
    b.top = Math.min(b.top, xy[i + 1]!);
    b.bottom = Math.max(b.bottom, xy[i + 1]!);
  }
  return b;
}

/** Which square of which grid a stroke belongs to, by the middle of its box. Enough for a probe. */
export function squareOf(s: RawStroke, grids: GridGeometry[]): {grid: number; cell: number} | null {
  const b = bounds(s.xy);
  if (!b) {
    return null;
  }
  for (let g = 0; g < grids.length; g++) {
    const cell = cellAt(grids[g]!, (b.left + b.right) / 2, (b.top + b.bottom) / 2);
    if (cell >= 0) {
      return {grid: g, cell};
    }
  }
  return null;
}

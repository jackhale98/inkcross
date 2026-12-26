import {cellBox, type GridGeometry} from '@inkcross/core';
import {PluginCommAPI} from 'sn-plugin-lib';

import {unwrap} from './host';
import {MARK_TAG} from './ink';

interface Pt {
  x: number;
  y: number;
}

/** A solid-looking triangle in the top right corner, wound inwards as one line. */
export function trianglePath(g: GridGeometry, cell: number): Pt[] {
  const box = cellBox(g, cell);
  const side = Math.round(g.cell * 0.26);
  const right = box.right - 5;
  const top = box.top + 5;
  const points: Pt[] = [];
  for (let inset = 0; side - inset * 3.4 > 2; inset += 2) {
    points.push(
      {x: Math.round(right - side + inset * 2.4), y: Math.round(top + inset)},
      {x: Math.round(right - inset), y: Math.round(top + inset)},
      {x: Math.round(right - inset), y: Math.round(top + side - inset * 2.4)},
      {x: Math.round(right - side + inset * 2.4), y: Math.round(top + inset)},
    );
  }
  return points;
}

/** A question mark drawn as one line, in the same corner. */
export function questionPath(g: GridGeometry, cell: number): Pt[] {
  const box = cellBox(g, cell);
  const h = Math.round(g.cell * 0.36);
  const left = box.right - 6 - Math.round(h * 0.6);
  const top = box.top + 6;
  const shape = [
    [0, 0.25], [0.08, 0.1], [0.3, 0], [0.5, 0.08], [0.6, 0.25], [0.5, 0.42], [0.3, 0.55], [0.3, 0.75],
  ];
  return shape.map(([x, y]) => ({x: Math.round(left + x! * h), y: Math.round(top + y! * h)}));
}

async function element(type: number, page: number, layer: number): Promise<any> {
  const e = unwrap<any>(await PluginCommAPI.createElement(type));
  e.pageNum = page;
  e.layerNum = layer;
  e.userData = MARK_TAG;
  return e;
}

export async function lineElement(points: Pt[], page: number, layer: number): Promise<any> {
  const e = await element(700, page, layer);
  // Width 207 is also a marker: if the tablet drops userData, our own marks can still be told apart.
  e.thickness = 207;
  e.geometry = {
    penColor: 0,
    penType: 10,
    penWidth: 207,
    type: 'GEO_polygon',
    points,
    ellipseCenterPoint: null,
    ellipseMajorAxisRadius: 0,
    ellipseMinorAxisRadius: 0,
    ellipseAngle: 0,
    showLassoAfterInsert: false,
  };
  return e;
}

export async function textElement(text: string, g: GridGeometry, cell: number, page: number, layer: number): Promise<any> {
  const box = cellBox(g, cell);
  const e = await element(500, page, layer);
  e.textBox = {
    fontSize: 24,
    fontPath: '',
    textContentFull: text,
    textRect: {left: box.right - 26, top: box.top + 2, right: box.right - 2, bottom: box.top + 34},
    textDigestData: '',
    textAlign: 0,
    textBold: 1,
    textItalics: 0,
    textFrameWidthType: 0,
    textFrameStyle: 0,
    textEditable: 0,
  };
  return e;
}

export const isMark = (e: {userData?: string; geometry?: {penWidth?: number} | null}): boolean =>
  e.userData === MARK_TAG || e.geometry?.penWidth === 207;

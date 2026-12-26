// Draws a PageDrawing to PNG on a computer, by the same rules as DrawListRenderer.kt on the tablet.
import { join } from 'node:path';
import { createCanvas, GlobalFonts, type SKRSContext2D } from '@napi-rs/canvas';
import type { FontStyle, PageDrawing } from '../../packages/core/src';

const fonts = join(__dirname, '..', '..', 'apps', 'spike', 'assets', 'fonts');
const FACES = ['Regular', 'Bold', 'Italic', 'BoldItalic'] as const;
for (const face of FACES) {
  if (!GlobalFonts.registerFromPath(join(fonts, `LiberationSans-${face}.ttf`), `ink-${face}`)) throw new Error(`no font ${face}`);
}

const faceOf = (s: FontStyle) => (s.bold && s.italic ? 'BoldItalic' : s.bold ? 'Bold' : s.italic ? 'Italic' : 'Regular');
function setFont(c: SKRSContext2D, size: number, style: FontStyle) {
  c.font = `${size}px ink-${faceOf(style)}`;
  c.fontKerning = 'none';
}

const pen = createCanvas(8, 8).getContext('2d');
export function measureText(text: string, size: number, style: FontStyle = {}): number {
  setFont(pen, size, style);
  return pen.measureText(text).width;
}

export function renderPng(page: PageDrawing): Buffer {
  const canvas = createCanvas(page.width, page.height);
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, page.width, page.height);
  for (const item of page.items) {
    const color = `rgb(${item.gray},${item.gray},${item.gray})`;
    c.fillStyle = color;
    c.strokeStyle = color;
    if (item.kind === 'rect') {
      c.fillRect(item.x, item.y, item.w, item.h);
    } else if (item.kind === 'line') {
      const before = Math.floor(item.width / 2);
      if (item.x1 === item.x2) c.fillRect(item.x1 - before, Math.min(item.y1, item.y2), item.width, Math.abs(item.y2 - item.y1));
      else if (item.y1 === item.y2) c.fillRect(Math.min(item.x1, item.x2), item.y1 - before, Math.abs(item.x2 - item.x1), item.width);
      else {
        c.lineWidth = item.width;
        c.beginPath();
        c.moveTo(item.x1, item.y1);
        c.lineTo(item.x2, item.y2);
        c.stroke();
      }
    } else if (item.kind === 'circle') {
      c.lineWidth = item.width;
      c.beginPath();
      c.arc(item.cx, item.cy, item.r, 0, Math.PI * 2);
      c.stroke();
    } else {
      setFont(c, item.size, item);
      c.fillText(item.text, item.x, item.y);
    }
  }
  return canvas.toBuffer('image/png');
}

// Draws the spike's two toolbar icons: `npm run icons` in tools/.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';

const out = join(__dirname, '..', 'apps', 'spike', 'assets');
const size = 96;

function draw(tick: boolean): Buffer {
  const canvas = createCanvas(size, size);
  const c = canvas.getContext('2d');
  c.strokeStyle = '#000';
  c.fillStyle = '#000';
  c.lineWidth = 6;
  c.strokeRect(9, 9, 78, 78);
  c.lineWidth = 4;
  for (const at of [35, 61]) {
    c.beginPath();
    c.moveTo(at, 9);
    c.lineTo(at, 87);
    c.moveTo(9, at);
    c.lineTo(87, at);
    c.stroke();
  }
  if (tick) {
    c.fillStyle = '#fff';
    c.fillRect(30, 30, 66, 66);
    c.lineWidth = 11;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(40, 66);
    c.lineTo(56, 82);
    c.lineTo(86, 42);
    c.stroke();
  } else {
    c.fillRect(9, 9, 26, 26);
    c.fillRect(61, 61, 26, 26);
  }
  return canvas.toBuffer('image/png');
}

writeFileSync(join(out, 'icon.png'), draw(false));
writeFileSync(join(out, 'check.png'), draw(true));

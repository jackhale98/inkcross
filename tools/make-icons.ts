// Draws the toolbar icons: `npm run icons` in tools/.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';

const apps = join(__dirname, '..', 'apps');
const out = join(apps, 'spike', 'assets');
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

/** The app: a small grid, with a pen lying across the corner. */
function library(): Buffer {
  const canvas = createCanvas(size, size);
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, size, size);
  c.fillStyle = '#000';
  c.fillRect(6, 6, 84, 84);
  c.fillStyle = '#fff';
  for (const [col, row] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1], [1, 2], [2, 2]] as const) c.fillRect(11 + col * 26, 11 + row * 26, 22, 22);
  const pen = (half: number, neck: number, tip: number) => {
    c.beginPath();
    c.moveTo(-6, -half);
    c.lineTo(neck, -half);
    c.lineTo(tip, 0);
    c.lineTo(neck, half);
    c.lineTo(-6, half);
    c.fill();
  };
  c.translate(88, 88);
  c.rotate((-Math.PI * 3) / 4);
  pen(14, 40, 62);
  c.fillStyle = '#000';
  pen(9, 38, 54);
  c.fillStyle = '#fff';
  c.fillRect(33, -9, 3, 18);
  return canvas.toBuffer('image/png');
}
writeFileSync(join(apps, 'supernote', 'assets', 'icon.png'), library());

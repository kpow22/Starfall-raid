import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'icons');

const ART = [
  'BBBBBBBBBBBBBBBB',
  'B..............B',
  'B..YYYY........B',
  'B..Y..Y..RR....B',
  'B..YYYY..RR....B',
  'B..Y..Y........B',
  'B..............B',
  'B......CC.CC...B',
  'B......CCCCC...B',
  'B......CC.CC...B',
  'B..............B',
  'B.RR...........B',
  'B.RR......M....B',
  'B.........M....B',
  'B..............B',
  'BBBBBBBBBBBBBBBB',
];

const COLOR = {
  '.': [0, 0, 0, 255],
  B: [42, 60, 255, 255],
  Y: [255, 225, 74, 255],
  R: [255, 48, 48, 255],
  C: [0, 212, 212, 255],
  M: [208, 0, 208, 255],
};

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function sample(px, py, logical) {
  const x = Math.max(0, Math.min(15, Math.floor(px)));
  const y = Math.max(0, Math.min(15, Math.floor(py)));
  return COLOR[ART[y][x]] || COLOR['.'];
}

function render(size, inset) {
  const rgba = Buffer.alloc(size * size * 4);
  const span = size - inset * 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      let color = [0, 0, 0, 255];
      if (x >= inset && y >= inset && x < size - inset && y < size - inset) {
        const px = ((x - inset) * 16) / span;
        const py = ((y - inset) * 16) / span;
        color = sample(px, py);
      }
      rgba[i] = color[0];
      rgba[i + 1] = color[1];
      rgba[i + 2] = color[2];
      rgba[i + 3] = color[3];
    }
  }
  return png(size, rgba);
}

mkdirSync(outDir, { recursive: true });
const files = [
  ['favicon-32.png', render(32, 0)],
  ['apple-touch-icon.png', render(180, 0)],
  ['icon-192.png', render(192, 0)],
  ['icon-512.png', render(512, 0)],
  ['icon-maskable-512.png', render(512, 64)],
];
for (const [name, data] of files) writeFileSync(join(outDir, name), data);
console.log(`wrote ${files.length} icons to ${outDir}`);

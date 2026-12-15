import { MAP_H, MAP_W, SPRITE_B64 } from './data';
import { bodyCode, type MoonState } from './rules';

const INK = ['#000000', '#0000d7', '#d70000', '#d700d7', '#00d700', '#00d7d7', '#d7d700', '#d7d7d7'];
const BRIGHT = ['#000000', '#0000ff', '#ff0000', '#ff00ff', '#00ff00', '#00ffff', '#ffff00', '#ffffff'];

interface Sprite {
  paper: string;
  ink: string;
  flash: boolean;
  rows: number[];
}

const sprites = new Map<number, Sprite>();

function loadSprites(): void {
  if (sprites.size) return;
  const bin = atob(SPRITE_B64);
  const raw = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
  let i = 0;
  while (i + 34 <= raw.length) {
    const code = raw[i];
    const attr = raw[i + 1];
    const rows: number[] = [];
    for (let y = 0; y < 16; y++) rows.push((raw[i + 2 + y * 2] << 8) | raw[i + 3 + y * 2]);
    const bright = (attr & 64) !== 0;
    const pal = bright ? BRIGHT : INK;
    sprites.set(code, {
      paper: pal[(attr >> 3) & 7],
      ink: pal[attr & 7],
      flash: (attr & 128) !== 0,
      rows,
    });
    i += 34;
  }
}

const cache = new Map<number, HTMLCanvasElement>();

function sheet(code: number, flip: boolean): HTMLCanvasElement | null {
  loadSprites();
  const key = code + (flip ? 1000 : 0);
  const hit = cache.get(key);
  if (hit) return hit;
  const sprite = sprites.get(code);
  if (!sprite) return null;
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const paper = flip ? sprite.ink : sprite.paper;
  const ink = flip ? sprite.paper : sprite.ink;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = ink;
  for (let y = 0; y < 16; y++) {
    const bits = sprite.rows[y];
    for (let x = 0; x < 16; x++) if (bits & (1 << (15 - x))) ctx.fillRect(x, y, 1, 1);
  }
  cache.set(key, canvas);
  return canvas;
}

export interface MoonView {
  x: number;
  y: number;
  tile: number;
  time: number;
  selected: string | null;
  path: Array<{ x: number; y: number }> | null;
  aim: { x: number; y: number } | null;
}

let mapCanvas: HTMLCanvasElement | null = null;
let mapSerial = -1;
let mapFlash = false;

export function touchMap(): void {
  mapSerial = -1;
}

function rebuildMap(state: MoonState, flashOn: boolean): void {
  if (!mapCanvas) {
    mapCanvas = document.createElement('canvas');
    mapCanvas.width = MAP_W * 16;
    mapCanvas.height = MAP_H * 16;
  }
  const ctx = mapCanvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, mapCanvas.width, mapCanvas.height);
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const code = state.map[y * MAP_W + x];
      const sprite = sprites.get(code);
      const flip = flashOn && !!sprite?.flash;
      const image = sheet(code, flip);
      if (image) ctx.drawImage(image, x * 16, y * 16);
    }
  }
  for (const item of state.ground) {
    if (item.pickup) continue;
    const image = sheet(item.code, false);
    if (image) ctx.drawImage(image, item.x * 16, item.y * 16);
  }
}

export function drawMoon(ctx: CanvasRenderingContext2D, viewW: number, viewH: number, state: MoonState, view: MoonView): void {
  loadSprites();
  const flashOn = Math.floor(view.time / 420) % 2 === 0;
  let serial = state.ground.length * 17 + state.turn;
  for (let i = 0; i < state.map.length; i++) serial = (serial + state.map[i] * (i + 1)) | 0;
  if (serial !== mapSerial || flashOn !== mapFlash) {
    rebuildMap(state, flashOn);
    mapSerial = serial;
    mapFlash = flashOn;
  }
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, viewW, viewH);
  const scale = view.tile;
  if (mapCanvas) {
    ctx.save();
    ctx.translate(-view.x * scale, -view.y * scale);
    ctx.scale(scale / 16, scale / 16);
    ctx.drawImage(mapCanvas, 0, 0);
    ctx.restore();
  }
  const corners = (x: number, y: number, color: string) => {
    const px = (x - view.x) * scale;
    const py = (y - view.y) * scale;
    const n = Math.max(3, Math.round(scale * 0.3));
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, py + n);
    ctx.lineTo(px, py);
    ctx.lineTo(px + n, py);
    ctx.moveTo(px + scale - n, py);
    ctx.lineTo(px + scale, py);
    ctx.lineTo(px + scale, py + n);
    ctx.moveTo(px, py + scale - n);
    ctx.lineTo(px, py + scale);
    ctx.lineTo(px + n, py + scale);
    ctx.moveTo(px + scale - n, py + scale);
    ctx.lineTo(px + scale, py + scale);
    ctx.lineTo(px + scale, py + scale - n);
    ctx.stroke();
  };
  if (view.path) for (const cell of view.path) corners(cell.x, cell.y, '#ffff00');
  if (view.aim) corners(view.aim.x, view.aim.y, '#ff0000');
  for (const unit of state.units) {
    if (!unit.alive || unit.waiting) continue;
    const image = sheet(bodyCode(unit), false);
    const px = (unit.x - view.x) * scale;
    const py = (unit.y - view.y) * scale;
    if (image) ctx.drawImage(image, px, py, scale, scale);
    if (unit.id === view.selected) corners(unit.x, unit.y, '#ffffff');
    else if (unit.side === 0) {
      ctx.fillStyle = '#00ff00';
      ctx.fillRect(px, py, Math.max(4, scale * 0.45), 2);
    }
  }
  for (const item of state.ground) {
    if (!item.pickup) continue;
    const image = sheet(item.code, false);
    if (!image) continue;
    ctx.drawImage(image, (item.x - view.x) * scale, (item.y - view.y) * scale, scale, scale);
  }
}

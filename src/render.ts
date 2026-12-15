import type { MemoryCell, Side, SpriteKind, Terrain, WeaponKind } from './types';

export interface Camera {
  x: number;
  y: number;
  tile: number;
}

export interface DrawUnit {
  sprite: SpriteKind;
  side: Side;
  x: number;
  y: number;
  alive: boolean;
  hp: number;
  maxHp: number;
  shaken: boolean;
}

export interface DrawTile {
  terrain: Terrain;
  doorOpen: boolean;
  hp: number;
  maxHp: number;
  item: WeaponKind | null;
}

export interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  born: number;
  life: number;
}

export interface Tracer {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  born: number;
  life: number;
  color: string;
}

export interface BlastFx {
  x: number;
  y: number;
  r: number;
  born: number;
  life: number;
}

export interface DrawModel {
  width: number;
  height: number;
  tiles: DrawTile[];
  memory: MemoryCell[];
  vis: boolean[];
  units: DrawUnit[];
  camera: Camera;
  selected: { x: number; y: number } | null;
  target: { x: number; y: number } | null;
  path: { x: number; y: number }[] | null;
  reachable: Uint8Array | null;
  blast: { x: number; y: number; r: number } | null;
  floats: FloatText[];
  tracers: Tracer[];
  blasts: BlastFx[];
  time: number;
  shake: number;
}

const INK: Record<string, string> = {
  Y: '#ffe14a',
  K: '#140c00',
  W: '#fff4c2',
  C: '#5dfff2',
  R: '#ff3030',
  G: '#d2d2d2',
  D: '#5a5a5a',
  M: '#ff4dff',
  E: '#8d8d8d',
};

const SPRITES: Record<SpriteKind, string[]> = {
  lancer: [
    '................',
    '................',
    '......Y.........',
    '.....YYY........',
    '....YYKYY.......',
    '.....YYY........',
    '....YWWWY.......',
    '...YYWWWYY......',
    '...YYWWWYY......',
    '....YWWWY.......',
    '.....Y.Y........',
    '....YY.YY.......',
    '...YY...YY......',
    '................',
    '................',
    '................',
  ],
  leader: [
    '.....W..........',
    '....WWW.........',
    '.....YYY........',
    '....YYKYY.......',
    '.....YYY........',
    '....YWWWY.......',
    '...WYYWWYY......',
    '...YYWWWYY......',
    '....YWWWY.......',
    '.....Y.Y........',
    '....YY.YY.......',
    '...YY...YY......',
    '................',
    '................',
    '................',
    '................',
  ],
  droid: [
    '................',
    '....CCCCCCCC....',
    '...CCRRRRCC.....',
    '...CCCCCCCC.....',
    '...CC.CC.CC.....',
    '....CCCCCC......',
    '.....CCCC.......',
    '....CC..CC......',
    '...CC....CC.....',
    '..CC......CC....',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  operative: [
    '................',
    '......GGG.......',
    '.....GGGGG......',
    '....GGRRGG......',
    '.....GGGG.......',
    '....GWWWG.......',
    '...GGWWWGG......',
    '...GGWWWGG......',
    '....GWWWG.......',
    '.....G.G........',
    '....GG.GG.......',
    '...GG...GG......',
    '................',
    '................',
    '................',
    '................',
  ],
  sentry: [
    '................',
    '................',
    '.......RRRR.....',
    '......RRRRRR....',
    '.....GGGGGGG....',
    '....GGGGGGGGG...',
    '...GGGGGGGGGGG..',
    '...GGDGGDGGGGG..',
    '....GGGGGGGGG...',
    '.....GG...GG....',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
};

const GLYPH: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  M: ['101', '111', '101', '101', '101'],
  I: ['111', '010', '010', '010', '111'],
  S: ['111', '100', '111', '001', '111'],
  '+': ['000', '010', '111', '010', '000'],
  '-': ['000', '000', '111', '000', '000'],
};

const spriteCanvas = new Map<SpriteKind, HTMLCanvasElement>();

function hash(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (n ^ (n >>> 16)) >>> 0;
}

function bakeSprites(): void {
  if (spriteCanvas.size) return;
  (Object.keys(SPRITES) as SpriteKind[]).forEach((kind) => {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rows = SPRITES[kind];
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y].padEnd(16, '.');
      for (let x = 0; x < 16; x++) {
        const ch = row[x];
        if (!ch || ch === '.' || !INK[ch]) continue;
        ctx.fillStyle = INK[ch];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    spriteCanvas.set(kind, canvas);
  });
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(1, s), Math.max(1, s));
}

function drawCrater(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, tx: number, ty: number): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(x, y, s, s);
  const u = s / 16;
  const ring = [
    [5, 3], [6, 2], [7, 2], [8, 2], [9, 2], [10, 3],
    [11, 4], [12, 6], [12, 7], [12, 8], [12, 9], [11, 11],
    [10, 12], [8, 13], [7, 13], [6, 12], [5, 11], [4, 9],
    [3, 8], [3, 7], [3, 6], [4, 4],
  ];
  for (const [cx, cy] of ring) {
    px(ctx, x + cx * u, y + cy * u, u, '#8a8a8a');
  }
  const spec = hash(tx, ty);
  px(ctx, x + (4 + (spec % 5)) * u, y + (6 + ((spec >> 3) % 4)) * u, u, '#3a3a3a');
}

function drawRock(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, tx: number, ty: number): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(x, y, s, s);
  const u = s / 16;
  const h = hash(tx, ty);
  ctx.fillStyle = '#9a9a9a';
  ctx.fillRect(x + 3 * u, y + 4 * u, 10 * u, 9 * u);
  ctx.fillStyle = '#d0d0d0';
  ctx.fillRect(x + 4 * u, y + 5 * u, 6 * u, 3 * u);
  ctx.fillStyle = '#4e4e4e';
  ctx.fillRect(x + 8 * u, y + 9 * u, 4 * u, 3 * u);
  if (h & 1) ctx.fillRect(x + 2 * u, y + 7 * u, 2 * u, 3 * u);
}

function drawWall(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = '#00d4d4';
  ctx.fillRect(x, y, s, s);
  ctx.fillStyle = '#006868';
  const u = Math.max(1, Math.floor(s / 8));
  for (let i = u; i < s; i += u * 2) {
    ctx.fillRect(x, y + i, s, 1);
    ctx.fillRect(x + ((i / u) % 2 === 0 ? 0 : s / 2), y + i - u, 1, u);
  }
  ctx.fillStyle = '#bffff8';
  ctx.fillRect(x, y, s, Math.max(1, s / 16));
}

function drawPipe(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, tiles: DrawTile[], tx: number, ty: number, w: number, h: number): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(x, y, s, s);
  const at = (nx: number, ny: number) => {
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) return false;
    const t = tiles[ny * w + nx].terrain;
    return t === 'pipe' || t === 'wall' || t === 'door';
  };
  const left = at(tx - 1, ty);
  const right = at(tx + 1, ty);
  const up = at(tx, ty - 1);
  const down = at(tx, ty + 1);
  const horizontal = left || right || (!up && !down);
  const vertical = up || down;
  ctx.fillStyle = '#00e0e0';
  if (horizontal) ctx.fillRect(x, y + s * 0.32, s, s * 0.36);
  if (vertical) ctx.fillRect(x + s * 0.32, y, s * 0.36, s);
  ctx.fillStyle = '#bffff8';
  if (horizontal) ctx.fillRect(x, y + s * 0.36, s, Math.max(1, s * 0.08));
  if (vertical) ctx.fillRect(x + s * 0.36, y, Math.max(1, s * 0.08), s);
}

function drawGrowth(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, tx: number, ty: number): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(x, y, s, s);
  const u = s / 16;
  const blobs = [
    [4, 8, 4, 4],
    [8, 5, 5, 5],
    [6, 3, 3, 3],
    [10, 10, 4, 3],
  ];
  const shift = hash(tx, ty) % 3;
  ctx.fillStyle = '#e00000';
  for (const [bx, by, bw, bh] of blobs) ctx.fillRect(x + (bx + shift) * u, y + by * u, bw * u, bh * u);
  ctx.fillStyle = '#ff6060';
  ctx.fillRect(x + (6 + shift) * u, y + 6 * u, 2 * u, 2 * u);
  ctx.fillRect(x + (10 + shift) * u, y + 4 * u, 2 * u, 2 * u);
}

function drawDoor(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, open: boolean): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(x, y, s, s);
  ctx.fillStyle = '#1a3ad4';
  ctx.fillRect(x, y, s * 0.22, s);
  ctx.fillRect(x + s * 0.78, y, s * 0.22, s);
  if (!open) {
    ctx.fillStyle = '#00b4c8';
    ctx.fillRect(x + s * 0.22, y + s * 0.08, s * 0.56, s * 0.84);
    ctx.fillStyle = '#ffe14a';
    ctx.fillRect(x + s * 0.58, y + s * 0.42, s * 0.12, s * 0.16);
  } else {
    ctx.fillStyle = '#062018';
    ctx.fillRect(x + s * 0.22, y, s * 0.56, s);
  }
}

function drawCore(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, time: number, hp: number, maxHp: number): void {
  ctx.fillStyle = '#1a001a';
  ctx.fillRect(x, y, s, s);
  ctx.fillStyle = '#d000d0';
  ctx.fillRect(x + s * 0.12, y + s * 0.15, s * 0.76, s * 0.7);
  ctx.fillStyle = '#3a003a';
  ctx.fillRect(x + s * 0.22, y + s * 0.28, s * 0.56, s * 0.18);
  ctx.fillRect(x + s * 0.22, y + s * 0.52, s * 0.56, s * 0.18);
  const blink = Math.floor(time / 280) % 2 === 0;
  ctx.fillStyle = blink ? '#7dfff2' : '#ffe14a';
  ctx.fillRect(x + s * 0.3, y + s * 0.32, s * 0.12, s * 0.1);
  ctx.fillStyle = hp < maxHp ? '#ff4040' : '#7dfff2';
  ctx.fillRect(x + s * 0.55, y + s * 0.56, s * 0.12, s * 0.1);
}

function drawRubble(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, tx: number, ty: number): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(x, y, s, s);
  const u = s / 16;
  const h = hash(tx, ty);
  ctx.fillStyle = '#6a6a6a';
  ctx.fillRect(x + 3 * u, y + 10 * u, 4 * u, 3 * u);
  ctx.fillRect(x + 9 * u, y + 8 * u, 3 * u, 4 * u);
  ctx.fillStyle = '#00a0a0';
  ctx.fillRect(x + (5 + (h % 4)) * u, y + 6 * u, 2 * u, 2 * u);
  ctx.fillStyle = '#cfcfcf';
  ctx.fillRect(x + 7 * u, y + 11 * u, 2 * u, 2 * u);
}

function drawFloor(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, tx: number, ty: number): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(x, y, s, s);
  const h = hash(tx, ty);
  if (h % 11 === 0) {
    ctx.fillStyle = '#141414';
    ctx.fillRect(x + (h % s), y + ((h >> 4) % s), Math.max(1, s / 16), Math.max(1, s / 16));
  }
}

function drawItem(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, kind: WeaponKind): void {
  const u = Math.max(1, s / 16);
  const colors: Record<WeaponKind, string> = {
    pistol: '#ffe14a',
    rifle: '#fff4c2',
    autogun: '#ff9a3a',
    rocket: '#ff4040',
    grenade: '#7dfff2',
    medkit: '#39ff6a',
  };
  ctx.fillStyle = colors[kind];
  ctx.fillRect(x + 2 * u, y + s - 5 * u, 5 * u, 3 * u);
  ctx.fillRect(x + 6 * u, y + s - 6 * u, 2 * u, 2 * u);
}

function drawBrackets(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  const t = Math.max(2, Math.floor(s / 8));
  const len = Math.max(4, Math.floor(s / 3.2));
  ctx.fillStyle = color;
  ctx.fillRect(x, y, len, t);
  ctx.fillRect(x, y, t, len);
  ctx.fillRect(x + s - len, y, len, t);
  ctx.fillRect(x + s - t, y, t, len);
  ctx.fillRect(x, y + s - t, len, t);
  ctx.fillRect(x, y + s - len, t, len);
  ctx.fillRect(x + s - len, y + s - t, len, t);
  ctx.fillRect(x + s - t, y + s - len, t, len);
}

function drawGlyphs(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, scale: number): void {
  ctx.fillStyle = color;
  let cx = x;
  for (const ch of text) {
    const rows = GLYPH[ch];
    if (!rows) {
      cx += 4 * scale;
      continue;
    }
    for (let gy = 0; gy < rows.length; gy++) {
      for (let gx = 0; gx < rows[gy].length; gx++) {
        if (rows[gy][gx] === '1') ctx.fillRect(cx + gx * scale, y + gy * scale, scale, scale);
      }
    }
    cx += 4 * scale;
  }
}

export function drawTitle(ctx: CanvasRenderingContext2D, w: number, h: number, time: number): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const sx = (hash(i, 3) % 1000) / 1000;
    const sy = (hash(i, 9) % 1000) / 1000;
    const tw = 0.45 + 0.55 * Math.abs(Math.sin(time / 700 + i));
    ctx.globalAlpha = 0.25 + tw * 0.75;
    ctx.fillStyle = i % 7 === 0 ? '#7dfff2' : '#d6d6d6';
    const size = i % 5 === 0 ? 2 : 1;
    ctx.fillRect(sx * w, sy * h, size, size);
  }
  ctx.globalAlpha = 1;
  const moonX = w * 0.72;
  const moonY = h * 0.58;
  const moonR = Math.min(w, h) * 0.28;
  ctx.fillStyle = '#1c1c1c';
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a3a3a';
  ctx.beginPath();
  ctx.arc(moonX - moonR * 0.2, moonY - moonR * 0.15, moonR * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#00c8c8';
  ctx.fillRect(moonX - moonR * 0.35, moonY + moonR * 0.05, moonR * 0.7, moonR * 0.18);
  ctx.fillRect(moonX - moonR * 0.05, moonY - moonR * 0.15, moonR * 0.16, moonR * 0.38);
  ctx.fillStyle = '#ff3030';
  ctx.fillRect(moonX - moonR * 0.55, moonY + moonR * 0.2, moonR * 0.12, moonR * 0.1);
  ctx.fillRect(moonX + moonR * 0.42, moonY + moonR * 0.12, moonR * 0.1, moonR * 0.1);
  ctx.fillStyle = '#ffe14a';
  const blink = Math.floor(time / 400) % 2 === 0;
  if (blink) ctx.fillRect(moonX + moonR * 0.02, moonY - moonR * 0.02, 3, 3);
}

export function drawBattle(ctx: CanvasRenderingContext2D, viewW: number, viewH: number, model: DrawModel): void {
  bakeSprites();
  const shake = model.shake;
  const ox = Math.round(-model.camera.x * model.camera.tile + (shake ? (hash(Math.floor(model.time / 30), 1) % 5) - 2 : 0));
  const oy = Math.round(-model.camera.y * model.camera.tile);
  const s = model.camera.tile;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, viewW, viewH);
  const x0 = Math.max(0, Math.floor(-ox / s) - 1);
  const y0 = Math.max(0, Math.floor(-oy / s) - 1);
  const x1 = Math.min(model.width - 1, Math.ceil((viewW - ox) / s) + 1);
  const y1 = Math.min(model.height - 1, Math.ceil((viewH - oy) / s) + 1);

  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const i = ty * model.width + tx;
      const sx = ox + tx * s;
      const sy = oy + ty * s;
      const seen = model.memory[i]?.seen;
      const visible = model.vis[i];
      if (!seen && !visible) continue;
      const live = model.tiles[i];
      const terrain = visible ? live.terrain : model.memory[i].terrain;
      const doorOpen = visible ? live.doorOpen : model.memory[i].doorOpen;
      const hp = visible ? live.hp : model.memory[i].hp;
      const maxHp = live.maxHp || hp;
      if (terrain === 'rough') drawCrater(ctx, sx, sy, s, tx, ty);
      else if (terrain === 'rock') drawRock(ctx, sx, sy, s, tx, ty);
      else if (terrain === 'wall') drawWall(ctx, sx, sy, s);
      else if (terrain === 'pipe') drawPipe(ctx, sx, sy, s, model.tiles, tx, ty, model.width, model.height);
      else if (terrain === 'growth') drawGrowth(ctx, sx, sy, s, tx, ty);
      else if (terrain === 'door') drawDoor(ctx, sx, sy, s, doorOpen);
      else if (terrain === 'core') drawCore(ctx, sx, sy, s, model.time, hp, Math.max(maxHp, 1));
      else if (terrain === 'rubble') drawRubble(ctx, sx, sy, s, tx, ty);
      else drawFloor(ctx, sx, sy, s, tx, ty);
      if (!visible) {
        ctx.fillStyle = 'rgba(0,0,0,0.62)';
        ctx.fillRect(sx, sy, s, s);
      } else if (live.item) drawItem(ctx, sx, sy, s, live.item);
      if (visible && model.reachable && model.reachable[i]) {
        ctx.fillStyle = '#143d18';
        ctx.fillRect(sx + 1, sy + 1, Math.max(2, s / 10), Math.max(2, s / 10));
      }
    }
  }

  if (model.path) {
    ctx.strokeStyle = '#ffe14a';
    ctx.lineWidth = Math.max(2, s / 10);
    for (const step of model.path) {
      const sx = ox + step.x * s;
      const sy = oy + step.y * s;
      ctx.strokeRect(sx + 2, sy + 2, s - 4, s - 4);
    }
  }

  if (model.blast) {
    const { x, y, r } = model.blast;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const tx = x + dx;
        const ty = y + dy;
        if (tx < 0 || ty < 0 || tx >= model.width || ty >= model.height) continue;
        const bi = ty * model.width + tx;
        if (!model.vis[bi] && !model.memory[bi]?.seen) continue;
        ctx.fillStyle = dx === 0 && dy === 0 ? 'rgba(255,40,40,0.45)' : 'rgba(255,40,40,0.28)';
        ctx.fillRect(ox + tx * s, oy + ty * s, s, s);
      }
    }
  }

  for (const unit of model.units) {
    const i = unit.y * model.width + unit.x;
    const visible = model.vis[i];
    if (!unit.alive) {
      if (unit.side === 'watch' && !visible) continue;
      if (!visible && !model.memory[i]?.seen) continue;
      ctx.fillStyle = unit.side === 'lance' ? '#6a5a20' : '#3a3a3a';
      const sx = ox + unit.x * s + s * 0.2;
      const sy = oy + unit.y * s + s * 0.62;
      ctx.fillRect(sx, sy, s * 0.6, Math.max(2, s * 0.12));
      continue;
    }
    if (unit.side === 'watch' && !visible) continue;
    const spr = spriteCanvas.get(unit.sprite);
    const pad = Math.floor((s - 16 * Math.max(1, Math.floor(s / 16))) / 2);
    const scale = Math.max(1, Math.floor(s / 16));
    const dw = 16 * scale;
    if (spr) ctx.drawImage(spr, ox + unit.x * s + pad, oy + unit.y * s + Math.max(0, pad - 1), dw, dw);
    if (unit.hp < unit.maxHp) {
      const bw = s - 4;
      const ratio = Math.max(0, unit.hp / unit.maxHp);
      ctx.fillStyle = '#140000';
      ctx.fillRect(ox + unit.x * s + 2, oy + unit.y * s + s - 4, bw, 3);
      ctx.fillStyle = ratio > 0.55 ? '#39ff6a' : ratio > 0.28 ? '#ffe14a' : '#ff4040';
      ctx.fillRect(ox + unit.x * s + 2, oy + unit.y * s + s - 4, Math.max(1, bw * ratio), 3);
    }
    if (unit.shaken) {
      ctx.fillStyle = '#7db7ff';
      ctx.fillRect(ox + unit.x * s + s - 5, oy + unit.y * s + 2, 3, 3);
    }
  }

  if (model.selected) drawBrackets(ctx, ox + model.selected.x * s, oy + model.selected.y * s, s, '#ffffff');
  if (model.target) {
    const ti = model.target.y * model.width + model.target.x;
    if (model.vis[ti]) drawBrackets(ctx, ox + model.target.x * s, oy + model.target.y * s, s, '#ff4040');
  }

  for (const tracer of model.tracers) {
    const age = (model.time - tracer.born) / tracer.life;
    if (age < 0 || age > 1) continue;
    ctx.globalAlpha = 1 - age;
    ctx.strokeStyle = tracer.color;
    ctx.lineWidth = Math.max(2, s / 8);
    ctx.beginPath();
    ctx.moveTo(ox + (tracer.x0 + 0.5) * s, oy + (tracer.y0 + 0.5) * s);
    ctx.lineTo(ox + (tracer.x1 + 0.5) * s, oy + (tracer.y1 + 0.5) * s);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  for (const blast of model.blasts) {
    const age = (model.time - blast.born) / blast.life;
    if (age < 0 || age > 1) continue;
    ctx.globalAlpha = (1 - age) * 0.85;
    ctx.fillStyle = age < 0.4 ? '#fff4c2' : '#ff5a1a';
    const rad = (0.4 + age * 0.9) * s * (blast.r + 0.6);
    ctx.beginPath();
    ctx.arc(ox + (blast.x + 0.5) * s, oy + (blast.y + 0.5) * s, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  const gScale = s >= 32 ? 2 : 1;
  for (const flo of model.floats) {
    const age = (model.time - flo.born) / flo.life;
    if (age < 0 || age > 1) continue;
    const rise = age * s * 0.8;
    drawGlyphs(ctx, flo.text, ox + flo.x * s + 2, oy + flo.y * s - rise, flo.color, gScale);
  }
}

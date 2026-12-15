import { rngFloat } from '../rng';
import { BODY, LASERS, MAP_B64, MAP_H, MAP_W, OBJECTIVE, ROSTER, TERR_B64, type Roster } from './data';

export type MoonMode = 'solo' | 'hotseat';
export type ShotKind = 'snap' | 'aim';

export interface Gear {
  name: string;
  shoot: boolean;
  melee: boolean;
  range: number;
  acc: number;
  per: number;
  snapAbs: number | null;
  aimAbs: number | null;
  snapPct: number;
  aimPct: number;
  strike: number;
  load: number;
  dmgMan: number;
  dmgBot: number;
  dmgTile: number;
  rounds: number;
}

export interface PackItem {
  code: number;
  ammo: number;
}

export interface MoonUnit {
  id: string;
  side: 0 | 1;
  name: string;
  spr: number;
  cls: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  ap: number;
  maxAp: number;
  wound: number;
  morale: number;
  armour: number;
  skill: number;
  stamina: number;
  maxStamina: number;
  items: PackItem[];
  hand: number;
  alive: boolean;
  waiting: boolean;
  wave: number;
  guardian: boolean;
  opp: { x: number; y: number } | null;
}

export interface GroundItem {
  x: number;
  y: number;
  code: number;
  ammo: number;
  pickup: boolean;
}

export interface MoonState {
  v: 2;
  level: number;
  mode: MoonMode;
  turn: number;
  active: 0 | 1;
  winner: 0 | 1 | null;
  reason: string;
  map: number[];
  tileHp: number[];
  units: MoonUnit[];
  outside: boolean[];
  core: boolean[];
  lasersDown: number;
  wave: number;
  log: string[];
  rng: number;
  ground: GroundItem[];
}

interface Terr {
  cost: [number, number, number, number];
  hard: number;
  diag: number;
  prot: number;
  key: number;
  to: number;
}

const FOE_CAP: Record<number, readonly number[]> = {
  1: [5, 5, 6, 7, 8, 8, 9, 10],
  2: [4, 5, 6, 7, 8, 9, 10, 10],
  3: [1, 2, 2, 3, 3, 4, 4, 5],
  4: [4, 5, 6, 6, 7, 8, 9, 10],
};

export const GEAR: Record<number, Gear> = {
  0x92: { name: 'Beam rifle', shoot: true, melee: true, range: 30, acc: 24, per: 4, snapAbs: null, aimAbs: null, snapPct: 50, aimPct: 100, strike: 4, load: 0xa7, dmgMan: 8, dmgBot: 6, dmgTile: 5, rounds: 0 },
  0x93: { name: 'Beam pistol', shoot: true, melee: true, range: 24, acc: 16, per: 2, snapAbs: 2, aimAbs: 4, snapPct: 0, aimPct: 0, strike: 3, load: 0xa8, dmgMan: 6, dmgBot: 4, dmgTile: 3, rounds: 0 },
  0x94: { name: 'Beam head', shoot: true, melee: false, range: 30, acc: 35, per: 0, snapAbs: 6, aimAbs: 12, snapPct: 0, aimPct: 0, strike: 4, load: 0, dmgMan: 14, dmgBot: 12, dmgTile: 6, rounds: 0 },
  0x95: { name: 'Slug pistol', shoot: true, melee: true, range: 24, acc: 40, per: 0, snapAbs: 2, aimAbs: 4, snapPct: 0, aimPct: 0, strike: 4, load: 0, dmgMan: 10, dmgBot: 8, dmgTile: 4, rounds: 0 },
  0x96: { name: 'Auto rifle', shoot: true, melee: true, range: 22, acc: 27, per: 3, snapAbs: 4, aimAbs: 8, snapPct: 0, aimPct: 0, strike: 4, load: 0xaa, dmgMan: 7, dmgBot: 5, dmgTile: 3, rounds: 0 },
  0x97: { name: 'Zapper', shoot: true, melee: false, range: 18, acc: 40, per: 0, snapAbs: 6, aimAbs: 12, snapPct: 0, aimPct: 0, strike: 3, load: 0, dmgMan: 5, dmgBot: 3, dmgTile: 2, rounds: 0 },
  0x98: { name: 'Torch', shoot: true, melee: true, range: 2, acc: 85, per: 0, snapAbs: 10, aimAbs: 10, snapPct: 0, aimPct: 0, strike: 6, load: 0, dmgMan: 40, dmgBot: 78, dmgTile: 55, rounds: 0 },
  0x99: { name: 'Cutter', shoot: false, melee: true, range: 1, acc: 20, per: 7, snapAbs: null, aimAbs: null, snapPct: 0, aimPct: 0, strike: 4, load: 0, dmgMan: 8, dmgBot: 7, dmgTile: 12, rounds: 0 },
  0x9a: { name: 'Pulse', shoot: true, melee: true, range: 30, acc: 4, per: 2, snapAbs: 2, aimAbs: 4, snapPct: 0, aimPct: 0, strike: 4, load: 0xac, dmgMan: 12, dmgBot: 11, dmgTile: 8, rounds: 0 },
  0xa4: { name: 'Mend probe', shoot: false, melee: false, range: 1, acc: 0, per: 0, snapAbs: null, aimAbs: null, snapPct: 0, aimPct: 0, strike: 4, load: 0, dmgMan: 0, dmgBot: 0, dmgTile: 0, rounds: 0 },
  0xa6: { name: 'Droid key', shoot: false, melee: false, range: 0, acc: 0, per: 0, snapAbs: null, aimAbs: null, snapPct: 0, aimPct: 0, strike: 0, load: 0, dmgMan: 0, dmgBot: 0, dmgTile: 0, rounds: 0 },
  0xa7: { name: 'Charge pack', shoot: false, melee: false, range: 0, acc: 0, per: 0, snapAbs: null, aimAbs: null, snapPct: 0, aimPct: 0, strike: 0, load: 0, dmgMan: 0, dmgBot: 0, dmgTile: 0, rounds: 6 },
  0xa8: { name: 'Pistol pack', shoot: false, melee: false, range: 0, acc: 0, per: 0, snapAbs: null, aimAbs: null, snapPct: 0, aimPct: 0, strike: 0, load: 0, dmgMan: 0, dmgBot: 0, dmgTile: 0, rounds: 10 },
  0xac: { name: 'Pulse pack', shoot: false, melee: false, range: 0, acc: 0, per: 0, snapAbs: null, aimAbs: null, snapPct: 0, aimPct: 0, strike: 0, load: 0, dmgMan: 0, dmgBot: 0, dmgTile: 0, rounds: 18 },
};

const PUNCH: Gear = {
  name: 'Fist', shoot: false, melee: true, range: 1, acc: 30, per: 2, snapAbs: null, aimAbs: null,
  snapPct: 0, aimPct: 0, strike: 3, load: 0, dmgMan: 4, dmgBot: 4, dmgTile: 2, rounds: 0,
};

function b64(text: string): Uint8Array {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const TERR: Terr[] = (() => {
  const raw = b64(TERR_B64);
  const rows: Terr[] = [];
  for (let i = 0; i < 144; i++) {
    const o = i * 10;
    rows.push({
      cost: [raw[o], raw[o + 1], raw[o + 2], raw[o + 3]],
      hard: raw[o + 4],
      diag: raw[o + 6],
      prot: raw[o + 7],
      key: raw[o + 8],
      to: raw[o + 9],
    });
  }
  return rows;
})();

export function terrain(code: number): Terr {
  return TERR[code] ?? TERR[0];
}

export function gearOf(code: number): Gear | null {
  return GEAR[code] ?? null;
}

export function itemName(code: number): string {
  return GEAR[code]?.name ?? (code ? 'Gear' : 'Empty');
}

export function idx(x: number, y: number): number {
  return y * MAP_W + x;
}

export function inMap(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
}

export function stepCost(state: MoonState, cls: number, x: number, y: number, diagonal: boolean): number {
  if (!inMap(x, y)) return 255;
  const terr = terrain(state.map[idx(x, y)]);
  const base = terr.cost[Math.min(3, Math.max(0, cls))] ?? 255;
  if (base >= 255) return 255;
  return base + (diagonal ? terr.diag : 0);
}

export function opaque(code: number): boolean {
  if (code === 79) return false;
  const terr = terrain(code);
  return terr.cost[0] >= 255 && terr.cost[1] >= 255 && terr.cost[2] >= 255;
}

export function tileLabel(state: MoonState, x: number, y: number): string {
  if (!inMap(x, y)) return '';
  if (LASERS.some(([lx, ly]) => lx === x && ly === y) && state.map[idx(x, y)] === 42) return 'LASER';
  if (x === OBJECTIVE.x && y === OBJECTIVE.y && state.map[idx(x, y)] === OBJECTIVE.code) return 'CORE';
  const code = state.map[idx(x, y)];
  if (code === 0) return state.outside[idx(x, y)] ? 'DUST' : 'DECK';
  if (code === 57 || code === 58 || code === 59 || code === 60 || code === 61) return 'CRATER';
  if (code === 62 || code === 63) return 'AIRLOCK';
  if (code === 65 || code === 66) return 'HATCH';
  if (code === 67 || code === 68) return 'SECURITY';
  if (code === 39 || code === 40) return 'DROID BAY';
  if (code === 41) return 'DROID MEND';
  if (code === 114) return 'CORE';
  if (code === 124 || code === 122 || code === 123) return 'GRASS';
  if (code === 116 || code === 117 || code === 118 || code === 119) return 'GROWTH';
  if (code === 102) return 'RUBBLE';
  if (opaque(code)) return 'WALL';
  return 'FITTING';
}

function roll(state: MoonState): number {
  const next = rngFloat(state.rng);
  state.rng = next.next;
  return next.value;
}

function log(state: MoonState, text: string): void {
  state.log.push(text);
  if (state.log.length > 24) state.log.shift();
}

export function living(state: MoonState, side?: 0 | 1): MoonUnit[] {
  return state.units.filter((unit) => unit.alive && !unit.waiting && (side === undefined || unit.side === side));
}

export function unitAt(state: MoonState, x: number, y: number): MoonUnit | undefined {
  return state.units.find((unit) => unit.alive && !unit.waiting && unit.x === x && unit.y === y);
}

export function unitById(state: MoonState, id: string): MoonUnit | undefined {
  return state.units.find((unit) => unit.id === id);
}

export function held(unit: MoonUnit): PackItem | null {
  if (unit.hand < 0) return null;
  return unit.items[unit.hand] ?? null;
}

export function heldGear(unit: MoonUnit): Gear {
  const item = held(unit);
  return (item && gearOf(item.code)) || PUNCH;
}

export function allowance(unit: MoonUnit): number {
  const tired = unit.hp < unit.wound || unit.stamina < 30;
  return tired ? Math.max(1, Math.floor(unit.maxAp / 2)) : unit.maxAp;
}

export function shotCost(unit: MoonUnit, kind: ShotKind): number | null {
  const gear = heldGear(unit);
  if (!gear.shoot) return null;
  const abs = kind === 'snap' ? gear.snapAbs : gear.aimAbs;
  if (abs !== null) return abs;
  const pct = kind === 'snap' ? gear.snapPct : gear.aimPct;
  if (!pct) return null;
  return Math.max(1, Math.floor(unit.maxAp * pct / 100));
}

function percentCost(unit: MoonUnit, pct: number): number {
  return Math.max(1, Math.floor(unit.maxAp * pct / 100));
}

function spend(unit: MoonUnit, cost: number): boolean {
  if (unit.ap < cost) return false;
  unit.ap -= cost;
  unit.stamina = Math.max(0, unit.stamina - Math.ceil(cost / 2));
  if (unit.hp < unit.wound || unit.stamina < 30) unit.ap = Math.min(unit.ap, allowance(unit));
  return true;
}

function flood(map: number[], start: Array<[number, number]>, pass: (code: number, x: number, y: number) => boolean): boolean[] {
  const seen = new Array<boolean>(MAP_W * MAP_H).fill(false);
  const q: Array<[number, number]> = [];
  for (const [x, y] of start) {
    if (!inMap(x, y) || !pass(map[idx(x, y)], x, y)) continue;
    seen[idx(x, y)] = true;
    q.push([x, y]);
  }
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inMap(nx, ny) || seen[idx(nx, ny)]) continue;
      if (!pass(map[idx(nx, ny)], nx, ny)) continue;
      seen[idx(nx, ny)] = true;
      q.push([nx, ny]);
    }
  }
  return seen;
}

function walkableCode(code: number): boolean {
  const terr = terrain(code);
  return terr.cost[0] < 255 || terr.cost[1] < 255 || terr.cost[2] < 255;
}

function exteriorCode(code: number): boolean {
  return code === 0 || (code >= 57 && code <= 61);
}

function makeUnit(roster: Roster, n: number): MoonUnit {
  const items = roster.items.map(([code, ammo]) => ({ code, ammo }));
  let hand = -1;
  if (roster.hand) {
    hand = items.findIndex((item) => item.code === roster.hand);
    if (hand < 0) {
      items.unshift({ code: roster.hand, ammo: roster.hand === 0x98 ? 4 : 255 });
      hand = 0;
    }
  }
  return {
    id: `u${n}`,
    side: roster.side,
    name: roster.name,
    spr: roster.spr,
    cls: roster.cls,
    x: roster.x,
    y: roster.y,
    hp: roster.hp,
    maxHp: roster.hp,
    ap: roster.ap,
    maxAp: roster.ap,
    wound: roster.wound,
    morale: roster.mor,
    armour: roster.arm,
    skill: roster.sk,
    stamina: roster.stam,
    maxStamina: roster.stam,
    items: items.slice(0, 4),
    hand,
    alive: roster.wave === 0,
    waiting: roster.wave > 0,
    wave: roster.wave,
    guardian: false,
    opp: null,
  };
}

function place(state: MoonState, unit: MoonUnit, roster: Roster): void {
  const spots: Array<[number, number]> = [];
  for (let y = roster.y; y < roster.y + Math.max(1, roster.h); y++) {
    for (let x = roster.x; x < roster.x + Math.max(1, roster.w); x++) {
      if (stepCost(state, unit.cls, x, y, false) < 255 && !unitAt(state, x, y)) spots.push([x, y]);
    }
  }
  if (spots.length === 0) {
    for (let r = 1; r <= 6 && spots.length === 0; r++) {
      for (let y = roster.y - r; y <= roster.y + roster.h + r; y++) {
        for (let x = roster.x - r; x <= roster.x + roster.w + r; x++) {
          if (stepCost(state, unit.cls, x, y, false) < 255 && !unitAt(state, x, y)) spots.push([x, y]);
        }
      }
    }
  }
  if (spots.length === 0) {
    unit.alive = false;
    return;
  }
  const pick = spots[Math.floor(roll(state) * spots.length)];
  unit.x = pick[0];
  unit.y = pick[1];
}

export function createMoon(level: number, mode: MoonMode, seed = 1): MoonState {
  const clamped = Math.min(8, Math.max(1, level));
  const map = Array.from(b64(MAP_B64));
  const ground: GroundItem[] = [];
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const code = map[idx(x, y)];
      if (code === 161 || code === 164 || code === 166) {
        ground.push({ x, y, code, ammo: code === 164 ? 1 : 0, pickup: code !== 161 });
        map[idx(x, y)] = 0;
      }
    }
  }
  const tileHp = map.map((code) => {
    const hard = terrain(code).hard;
    return hard > 0 && hard < 255 ? hard : 0;
  });
  const outside = flood(map, [[0, 0], [79, 0], [0, 49], [79, 49]], (code) => exteriorCode(code));
  const core = flood(map, [[OBJECTIVE.x, OBJECTIVE.y], [OBJECTIVE.x + 1, OBJECTIVE.y], [OBJECTIVE.x, OBJECTIVE.y + 1]], (code) => code === OBJECTIVE.code || (walkableCode(code) && code !== 67));
  const state: MoonState = {
    v: 2,
    level: clamped,
    mode,
    turn: 1,
    active: 0,
    winner: null,
    reason: '',
    map,
    tileHp,
    units: [],
    outside,
    core,
    lasersDown: 0,
    wave: 0,
    log: ['Arm the squad from PACK. Torches open the yellow doors.'],
    rng: seed >>> 0 || 1,
    ground,
  };
  const seen: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  ROSTER.forEach((roster, n) => {
    if (roster.side === 1) {
      const spr = roster.spr;
      seen[spr] = (seen[spr] ?? 0) + 1;
      const cap = FOE_CAP[spr]?.[clamped - 1] ?? 0;
      if (seen[spr] > cap) return;
    } else if (roster.wave === 0 && roster.level > clamped) {
      return;
    }
    const unit = makeUnit(roster, n + 1);
    state.units.push(unit);
    if (!unit.waiting) place(state, unit, roster);
  });
  for (const unit of state.units) {
    if (unit.side === 1 && unit.alive && state.core[idx(unit.x, unit.y)]) unit.guardian = true;
  }
  state.units.forEach((unit) => {
    unit.ap = allowance(unit);
  });
  return state;
}

export interface PathResult {
  cells: Array<{ x: number; y: number; cost: number }>;
  cost: number;
}

export function findPath(state: MoonState, unit: MoonUnit, tx: number, ty: number): PathResult | null {
  if (!inMap(tx, ty) || (unit.x === tx && unit.y === ty)) return null;
  if (stepCost(state, unit.cls, tx, ty, false) >= 255) return null;
  if (unitAt(state, tx, ty)) return null;
  const width = MAP_W;
  const start = idx(unit.x, unit.y);
  const goal = idx(tx, ty);
  const dist = new Map<number, number>();
  const prev = new Map<number, number>();
  dist.set(start, 0);
  const heap: Array<{ i: number; g: number }> = [{ i: start, g: 0 }];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (heap.length) {
    let best = 0;
    for (let i = 1; i < heap.length; i++) if (heap[i].g < heap[best].g) best = i;
    const cur = heap.splice(best, 1)[0];
    if (cur.i === goal) break;
    if ((dist.get(cur.i) ?? 9999) !== cur.g) continue;
    const x = cur.i % width;
    const y = (cur.i / width) | 0;
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inMap(nx, ny)) continue;
      if (dx !== 0 && dy !== 0) {
        if (opaque(state.map[idx(x + dx, y)]) || opaque(state.map[idx(x, y + dy)])) continue;
      }
      const cost = stepCost(state, unit.cls, nx, ny, dx !== 0 && dy !== 0);
      if (cost >= 255) continue;
      const occ = unitAt(state, nx, ny);
      if (occ && !(unit.cls === 0 && occ.side === unit.side && idx(nx, ny) !== goal)) continue;
      const ni = idx(nx, ny);
      const g = cur.g + cost;
      if (g >= (dist.get(ni) ?? 9999)) continue;
      dist.set(ni, g);
      prev.set(ni, cur.i);
      heap.push({ i: ni, g });
    }
  }
  if (!dist.has(goal)) return null;
  const cells: PathResult['cells'] = [];
  let cursor = goal;
  while (cursor !== start) {
    const x = cursor % width;
    const y = (cursor / width) | 0;
    const before = prev.get(cursor) ?? start;
    const px = before % width;
    const py = (before / width) | 0;
    cells.push({ x, y, cost: stepCost(state, unit.cls, x, y, px !== x && py !== y) });
    cursor = before;
  }
  cells.reverse();
  return { cells, cost: dist.get(goal) ?? 0 };
}

function line(x0: number, y0: number, x1: number, y1: number): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  while (x !== x1 || y !== y1) {
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
    cells.push([x, y]);
  }
  return cells;
}

export function losClear(state: MoonState, x0: number, y0: number, x1: number, y1: number, targetId?: string): boolean {
  const cells = line(x0, y0, x1, y1);
  for (let i = 0; i < cells.length - 1; i++) {
    const [x, y] = cells[i];
    if (opaque(state.map[idx(x, y)])) return false;
    const occ = unitAt(state, x, y);
    if (occ && occ.id !== targetId) return false;
  }
  return true;
}

export function hitChance(state: MoonState, unit: MoonUnit, x: number, y: number, kind: ShotKind): number {
  const gear = heldGear(unit);
  const dist = Math.max(Math.abs(unit.x - x), Math.abs(unit.y - y));
  let chance = gear.acc + unit.skill * gear.per;
  if (kind === 'aim') chance += 12;
  else chance -= 6;
  if (dist <= 1) chance += 28;
  else chance -= (dist - 1) * 4;
  const prot = terrain(state.map[idx(x, y)]).prot;
  if (prot < 100) chance -= prot;
  else chance = 0;
  if (unit.morale < 80) chance -= 10;
  if (unit.hp < unit.wound) chance -= 8;
  return Math.max(4, Math.min(96, chance));
}

function dmgRoll(state: MoonState, max: number): number {
  if (max <= 0) return 0;
  const floor = Math.max(1, Math.floor(max * 0.65));
  return floor + Math.floor(roll(state) * (max - floor + 1));
}

function kill(state: MoonState, unit: MoonUnit): void {
  unit.alive = false;
  unit.opp = null;
  for (const item of unit.items) {
    state.ground.push({ x: unit.x, y: unit.y, code: item.code, ammo: item.ammo, pickup: true });
  }
  unit.items = [];
  for (const other of living(state, unit.side)) {
    if (Math.max(Math.abs(other.x - unit.x), Math.abs(other.y - unit.y)) <= 8) {
      other.morale = Math.max(0, other.morale - 25);
    }
  }
  log(state, `${unit.name} is down.`);
}

function hurt(state: MoonState, unit: MoonUnit, amount: number): void {
  if (amount <= 0) return;
  const prot = terrain(state.map[idx(unit.x, unit.y)]).prot;
  if (prot >= 100 && unit.cls !== 0) return;
  unit.hp -= amount;
  unit.morale = Math.max(0, unit.morale - 8);
  if (unit.hp <= 0) {
    unit.hp = 0;
    kill(state, unit);
    return;
  }
  if (unit.hp < unit.wound) unit.ap = Math.min(unit.ap, allowance(unit));
  log(state, `${unit.name} takes ${amount}.`);
}

function breakTile(state: MoonState, x: number, y: number, amount: number): void {
  const i = idx(x, y);
  const code = state.map[i];
  if (code === 0 || terrain(code).hard === 0 || terrain(code).hard >= 255) return;
  if (state.tileHp[i] <= 0) state.tileHp[i] = terrain(code).hard;
  state.tileHp[i] -= amount;
  if (state.tileHp[i] > 0) {
    log(state, `${tileLabel(state, x, y)} holds.`);
    return;
  }
  state.tileHp[i] = 0;
  state.map[i] = 0;
  log(state, `${tileLabel(state, x, y) === 'CORE' || (x === OBJECTIVE.x && y === OBJECTIVE.y) ? 'The core' : tileLabel(state, x, y)} gives way.`);
  if (LASERS.some(([lx, ly]) => lx === x && ly === y)) {
    const left = LASERS.filter(([lx, ly]) => state.map[idx(lx, ly)] === 42).length;
    if (left === 0 && state.lasersDown === 0) {
      state.lasersDown = state.turn;
      log(state, 'The defence lasers are dark. Help is coming.');
    }
  }
  checkEnd(state);
}

export function checkEnd(state: MoonState): void {
  if (state.winner) return;
  if (state.map[idx(OBJECTIVE.x, OBJECTIVE.y)] !== OBJECTIVE.code) {
    state.winner = 0;
    state.reason = 'The core is slag.';
    return;
  }
  if (living(state, 0).length === 0) {
    state.winner = 1;
    state.reason = 'The raiding squad is gone.';
  }
}

function damageOf(gear: Gear, victim: 'man' | 'bot' | 'tile'): number {
  if (victim === 'man') return gear.dmgMan;
  if (victim === 'bot') return gear.dmgBot;
  return gear.dmgTile;
}

export function fireAt(state: MoonState, unit: MoonUnit, x: number, y: number, kind: ShotKind): boolean {
  if (state.winner || unit.side !== state.active || !unit.alive) return false;
  const gear = heldGear(unit);
  const cost = shotCost(unit, kind);
  const item = held(unit);
  if (!gear.shoot || cost === null) {
    log(state, 'Nothing to fire.');
    return false;
  }
  if (item && item.ammo <= 0 && item.ammo < 200) {
    log(state, 'No charge.');
    return false;
  }
  const dist = Math.max(Math.abs(unit.x - x), Math.abs(unit.y - y));
  if (dist < 1 || dist > gear.range) {
    log(state, 'Out of range.');
    return false;
  }
  const victim = unitAt(state, x, y);
  if (!losClear(state, unit.x, unit.y, x, y, victim?.id)) {
    log(state, 'No line.');
    return false;
  }
  if (!spend(unit, cost)) {
    log(state, 'Not enough action.');
    return false;
  }
  if (item && item.ammo < 200) item.ammo -= 1;
  const chance = victim ? hitChance(state, unit, x, y, kind) : Math.min(96, hitChance(state, unit, x, y, kind) + 18);
  const hit = roll(state) * 100 < chance;
  if (!hit) {
    log(state, `${unit.name} misses.`);
    return true;
  }
  if (victim) {
    const kindOf = victim.cls === 0 && victim.spr === 0 ? 'man' : 'bot';
    const raw = dmgRoll(state, damageOf(gear, kindOf));
    const dealt = Math.max(0, raw - victim.armour);
    hurt(state, victim, dealt);
  } else {
    breakTile(state, x, y, dmgRoll(state, gear.dmgTile));
  }
  checkEnd(state);
  return true;
}

export function strikeUnit(state: MoonState, unit: MoonUnit, foe: MoonUnit): boolean {
  if (Math.max(Math.abs(unit.x - foe.x), Math.abs(unit.y - foe.y)) !== 1) return false;
  const gear = heldGear(unit);
  if (!spend(unit, gear.strike)) return false;
  const raw = dmgRoll(state, damageOf(gear, foe.spr === 0 ? 'man' : 'bot'));
  hurt(state, foe, Math.max(0, raw - foe.armour));
  checkEnd(state);
  return true;
}

export function strikeTile(state: MoonState, unit: MoonUnit, x: number, y: number): boolean {
  if (Math.max(Math.abs(unit.x - x), Math.abs(unit.y - y)) !== 1) return false;
  const gear = heldGear(unit);
  if (!gear.melee || !spend(unit, gear.strike)) return false;
  breakTile(state, x, y, dmgRoll(state, Math.max(gear.dmgTile, gear.strike)));
  checkEnd(state);
  return true;
}

export function moveUnit(state: MoonState, unit: MoonUnit, tx: number, ty: number): boolean {
  if (state.winner || unit.side !== state.active || !unit.alive || unit.waiting) return false;
  const foe = unitAt(state, tx, ty);
  if (foe && foe.side !== unit.side) return strikeUnit(state, unit, foe);
  if (stepCost(state, unit.cls, tx, ty, false) >= 255 && Math.max(Math.abs(unit.x - tx), Math.abs(unit.y - ty)) === 1) {
    return strikeTile(state, unit, tx, ty);
  }
  const path = findPath(state, unit, tx, ty);
  if (!path) {
    log(state, 'No route.');
    return false;
  }
  if (path.cost > unit.ap) {
    log(state, `Need ${path.cost} action.`);
    return false;
  }
  for (const step of path.cells) {
    if (!unit.alive) break;
    if (!spend(unit, step.cost)) break;
    unit.x = step.x;
    unit.y = step.y;
    reactAt(state, unit);
    if (!unit.alive) break;
  }
  checkEnd(state);
  return true;
}

function reactAt(state: MoonState, mover: MoonUnit): void {
  if (!mover.alive) return;
  for (const watcher of [...living(state)]) {
    if (!watcher.opp || watcher.side === mover.side) continue;
    if (watcher.opp.x !== mover.x || watcher.opp.y !== mover.y) continue;
    const saved = state.active;
    state.active = watcher.side;
    const before = mover.hp;
    fireAt(state, watcher, mover.x, mover.y, 'snap');
    watcher.opp = null;
    state.active = saved;
    if (mover.hp !== before && mover.alive) log(state, `${watcher.name} caught ${mover.name}.`);
  }
}

export function equip(state: MoonState, unit: MoonUnit, index: number): boolean {
  if (unit.side !== state.active || !unit.alive) return false;
  if (index < 0 || index >= unit.items.length || index === unit.hand) return false;
  const cost = percentCost(unit, unit.hand < 0 ? 10 : 20);
  if (!spend(unit, cost)) return false;
  unit.hand = index;
  log(state, `${unit.name} readies ${itemName(unit.items[index].code)}.`);
  return true;
}

export function dropItem(state: MoonState, unit: MoonUnit, index: number): boolean {
  if (unit.side !== state.active || !unit.alive) return false;
  const item = unit.items[index];
  if (!item || !spend(unit, percentCost(unit, 10))) return false;
  state.ground.push({ x: unit.x, y: unit.y, code: item.code, ammo: item.ammo, pickup: true });
  unit.items.splice(index, 1);
  if (unit.hand === index) unit.hand = unit.items.length ? 0 : -1;
  else if (unit.hand > index) unit.hand -= 1;
  return true;
}

export function pickup(state: MoonState, unit: MoonUnit): boolean {
  if (unit.side !== state.active || !unit.alive) return false;
  const pile = state.ground.filter((item) => item.pickup && item.x === unit.x && item.y === unit.y);
  const item = pile[0];
  if (!item) {
    log(state, 'Nothing here.');
    return false;
  }
  if (unit.items.length >= 4) {
    log(state, 'Hands full.');
    return false;
  }
  if (!spend(unit, percentCost(unit, 10))) return false;
  unit.items.push({ code: item.code, ammo: item.ammo });
  unit.hand = unit.items.length - 1;
  state.ground = state.ground.filter((entry) => entry !== item);
  log(state, `${unit.name} takes ${itemName(item.code)}.`);
  return true;
}

export function loadWeapon(state: MoonState, unit: MoonUnit): boolean {
  if (unit.side !== state.active || !unit.alive) return false;
  const item = held(unit);
  const gear = item ? gearOf(item.code) : null;
  if (!item || !gear?.load) {
    log(state, 'Nothing to load.');
    return false;
  }
  const packIndex = unit.items.findIndex((entry, index) => index !== unit.hand && entry.code === gear.load);
  if (packIndex < 0) {
    log(state, 'No pack.');
    return false;
  }
  if (!spend(unit, percentCost(unit, 50))) return false;
  const pack = gearOf(unit.items[packIndex].code);
  item.ammo = pack?.rounds || item.ammo;
  unit.items.splice(packIndex, 1);
  if (unit.hand > packIndex) unit.hand -= 1;
  log(state, `${gear.name} loaded.`);
  return true;
}

export function useProbe(state: MoonState, unit: MoonUnit, target: MoonUnit): boolean {
  const item = held(unit);
  if (!item || item.code !== 0xa4 || target.spr === 0) return false;
  if (Math.max(Math.abs(unit.x - target.x), Math.abs(unit.y - target.y)) > 1) return false;
  if (!spend(unit, 4)) return false;
  target.hp = Math.min(target.maxHp, target.hp + 12);
  log(state, `${target.name} is patched.`);
  return true;
}

export function setOpp(state: MoonState, unit: MoonUnit, x: number, y: number): boolean {
  if (unit.side !== state.active || !heldGear(unit).shoot) return false;
  if (!losClear(state, unit.x, unit.y, x, y)) {
    log(state, 'No line for that watch.');
    return false;
  }
  unit.opp = { x, y };
  log(state, `${unit.name} watches ${x},${y}.`);
  return true;
}

function spawnWave(state: MoonState, wave: number): void {
  for (const unit of state.units) {
    if (!unit.waiting || unit.wave !== wave) continue;
    const roster = ROSTER.find((entry) => entry.name === unit.name && entry.side === unit.side);
    unit.waiting = false;
    unit.alive = true;
    unit.ap = allowance(unit);
    if (roster) place(state, unit, roster);
    if (unit.alive) log(state, `${unit.name} arrives.`);
  }
}

export function endTurn(state: MoonState): void {
  if (state.winner) return;
  if (state.active === 0) {
    state.active = 1;
    for (const unit of living(state, 1)) {
      unit.stamina = Math.min(unit.maxStamina, unit.stamina + 12);
      unit.ap = allowance(unit);
      unit.opp = null;
    }
    log(state, 'Garrison turn.');
    return;
  }
  state.turn += 1;
  state.active = 0;
  if (state.lasersDown && state.wave === 0 && state.turn > state.lasersDown) {
    state.wave = 1;
    spawnWave(state, 1);
  } else if (state.wave === 1 && state.turn > state.lasersDown + 1) {
    state.wave = 2;
    spawnWave(state, 2);
  }
  for (const unit of living(state, 0)) {
    unit.stamina = Math.min(unit.maxStamina, unit.stamina + 12);
    unit.ap = allowance(unit);
    unit.opp = null;
  }
  log(state, `Raider turn ${state.turn}.`);
}

export function alarmed(state: MoonState): boolean {
  return living(state, 0).some((unit) => !state.outside[idx(unit.x, unit.y)]);
}

export function coreOpen(state: MoonState): boolean {
  if (living(state, 0).some((unit) => state.core[idx(unit.x, unit.y)])) return true;
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (!state.core[idx(x, y)]) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (inMap(nx, ny) && state.map[idx(nx, ny)] === 0 && !state.core[idx(nx, ny)] && !state.outside[idx(nx, ny)]) return true;
      }
    }
  }
  return false;
}

function nearestRaider(state: MoonState, unit: MoonUnit): MoonUnit | null {
  let best: MoonUnit | null = null;
  let bestD = 999;
  for (const foe of living(state, 0)) {
    const dist = Math.max(Math.abs(foe.x - unit.x), Math.abs(foe.y - unit.y));
    if (dist < bestD) {
      best = foe;
      bestD = dist;
    }
  }
  return best;
}

export function aiAct(state: MoonState, unit: MoonUnit): boolean {
  if (!unit.alive || unit.ap <= 0 || state.winner) return false;
  const alarm = alarmed(state);
  const open = coreOpen(state);
  if (unit.guardian && !open) {
    const seen = living(state, 0).find((foe) => losClear(state, unit.x, unit.y, foe.x, foe.y, foe.id));
    const cost = shotCost(unit, 'snap');
    if (seen && cost !== null && unit.ap >= cost) return fireAt(state, unit, seen.x, seen.y, 'snap');
    return false;
  }
  if (!alarm && !unit.guardian) {
    const seen = living(state, 0).find((foe) => losClear(state, unit.x, unit.y, foe.x, foe.y, foe.id));
    const cost = shotCost(unit, 'snap');
    if (seen && cost !== null && unit.ap >= cost && hitChance(state, unit, seen.x, seen.y, 'snap') >= 28) {
      return fireAt(state, unit, seen.x, seen.y, 'snap');
    }
    return false;
  }
  let best: MoonUnit | null = null;
  let bestC = 0;
  for (const foe of living(state, 0)) {
    if (!losClear(state, unit.x, unit.y, foe.x, foe.y, foe.id)) continue;
    const dist = Math.max(Math.abs(foe.x - unit.x), Math.abs(foe.y - unit.y));
    if (dist > heldGear(unit).range) continue;
    const chance = hitChance(state, unit, foe.x, foe.y, 'snap');
    if (chance > bestC) {
      best = foe;
      bestC = chance;
    }
  }
  const cost = shotCost(unit, 'snap');
  if (best && cost !== null && unit.ap >= cost && bestC >= 22) return fireAt(state, unit, best.x, best.y, 'snap');
  const goal = nearestRaider(state, unit);
  if (!goal) return false;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    if (goal.x === unit.x + dx && goal.y === unit.y + dy) return strikeUnit(state, unit, goal);
  }
  let path: PathResult | null = null;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const nx = goal.x + dx;
    const ny = goal.y + dy;
    if (unitAt(state, nx, ny)) continue;
    const trial = findPath(state, unit, nx, ny);
    if (trial && (!path || trial.cost < path.cost)) path = trial;
  }
  const step = path?.cells[0];
  if (!step || step.cost > unit.ap) return false;
  if (state.outside[idx(step.x, step.y)] && !state.outside[idx(unit.x, unit.y)]) return false;
  return moveUnit(state, unit, step.x, step.y);
}

export function runAi(state: MoonState, budget = 80): number {
  let steps = 0;
  const guard = new Map<string, number>();
  while (steps < budget && !state.winner && state.active === 1) {
    const unit = living(state, 1)
      .filter((entry) => entry.ap > 0 && (guard.get(entry.id) ?? 0) < 6)
      .sort((a, b) => b.ap - a.ap)[0];
    if (!unit) break;
    const before = `${unit.x},${unit.y},${unit.ap}`;
    const acted = aiAct(state, unit);
    guard.set(unit.id, (guard.get(unit.id) ?? 0) + 1);
    if (!acted || `${unit.x},${unit.y},${unit.ap}` === before) unit.ap = 0;
    steps += 1;
  }
  return steps;
}

export function bodyCode(unit: MoonUnit): number {
  if (unit.spr === 0) return held(unit) ? BODY[0] : 200;
  return BODY[unit.spr] ?? 200;
}

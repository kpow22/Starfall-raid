import { missionById, WEAPONS } from './content';
import { rngFloat } from './rng';
import type {
  Action,
  FireMode,
  GameEvent,
  GameState,
  Item,
  MemoryCell,
  Mode,
  Side,
  Terrain,
  Tile,
  Unit,
  WeaponDef,
  WeaponKind,
} from './types';

export const AP = {
  pickup: 2,
  drop: 1,
  equip: 1,
  door: 2,
  heal: 3,
  healAmt: 6,
  maxItems: 4,
} as const;

export const NEIGHBORS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const ORTHO: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export interface ActionResult {
  ok: boolean;
  reason: string;
  events: GameEvent[];
}

export interface PathStep {
  x: number;
  y: number;
  cost: number;
}

export interface PathResult {
  steps: PathStep[];
  cost: number;
}

export interface PathOpts {
  throughDoors?: boolean;
  ignoreFriendlies?: boolean;
  maxCost?: number;
}

export interface AttackPreview {
  ok: boolean;
  reason: string;
  chance: number | null;
  ap: number;
  cover: number;
  sure: boolean;
  friendly: number;
}

export interface LosInfo {
  blocked: boolean;
  cover: number;
}

interface HeapNode {
  f: number;
  g: number;
  i: number;
}

function heapPush(h: HeapNode[], v: HeapNode): void {
  h.push(v);
  let i = h.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (h[p].f <= h[i].f) break;
    const tmp = h[p];
    h[p] = h[i];
    h[i] = tmp;
    i = p;
  }
}

function heapPop(h: HeapNode[]): HeapNode | undefined {
  if (h.length === 0) return undefined;
  const top = h[0];
  const last = h.pop();
  if (!last || h.length === 0) return top;
  h[0] = last;
  let i = 0;
  while (true) {
    const l = i * 2 + 1;
    const r = l + 1;
    let s = i;
    if (l < h.length && h[l].f < h[s].f) s = l;
    if (r < h.length && h[r].f < h[s].f) s = r;
    if (s === i) break;
    const tmp = h[s];
    h[s] = h[i];
    h[i] = tmp;
    i = s;
  }
  return top;
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function inBounds(state: GameState, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < state.width && y < state.height;
}

export function tileIndex(state: GameState, x: number, y: number): number {
  return y * state.width + x;
}

export function tileAt(state: GameState, x: number, y: number): Tile | null {
  if (!inBounds(state, x, y)) return null;
  return state.tiles[tileIndex(state, x, y)];
}

export function unitAt(state: GameState, x: number, y: number): Unit | undefined {
  return state.units.find((u) => u.alive && u.x === x && u.y === y);
}

export function unitById(state: GameState, id: string): Unit | undefined {
  return state.units.find((u) => u.id === id);
}

export function living(state: GameState, side?: Side): Unit[] {
  return state.units.filter((u) => u.alive && (side === undefined || u.side === side));
}

export function chebyshev(ax: number, ay: number, bx: number, by: number): number {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

export function findCore(state: GameState): { x: number; y: number } | null {
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const t = state.tiles[tileIndex(state, x, y)];
      if (t.terrain === 'core' && t.hp > 0) return { x, y };
    }
  }
  return null;
}

export function isOpaque(tile: Tile): boolean {
  if (tile.terrain === 'rock' || tile.terrain === 'wall' || tile.terrain === 'core') return true;
  if (tile.terrain === 'door' && !tile.doorOpen) return true;
  return false;
}

export function isSoft(tile: Tile): boolean {
  return tile.terrain === 'rough' || tile.terrain === 'pipe' || tile.terrain === 'growth';
}

export function enterable(tile: Tile, throughDoors: boolean): boolean {
  if (tile.terrain === 'door') return tile.doorOpen || throughDoors;
  return (
    tile.terrain === 'floor' ||
    tile.terrain === 'rough' ||
    tile.terrain === 'pipe' ||
    tile.terrain === 'growth' ||
    tile.terrain === 'rubble'
  );
}

export function stepCost(tile: Tile): number {
  if (tile.terrain === 'floor' || tile.terrain === 'door') return 1;
  return 2;
}

export function terrainLabel(terrain: Terrain, doorOpen: boolean): string {
  switch (terrain) {
    case 'floor':
      return 'DECK';
    case 'rough':
      return 'CRATER';
    case 'rock':
      return 'ROCK';
    case 'wall':
      return 'BULKHEAD';
    case 'pipe':
      return 'CONDUIT';
    case 'growth':
      return 'REDWEED';
    case 'door':
      return doorOpen ? 'DOOR OPEN' : 'DOOR SHUT';
    case 'core':
      return 'CORE';
    case 'rubble':
      return 'RUBBLE';
  }
}

export function sideLabel(side: Side): string {
  return side === 'lance' ? 'KEPLER LANCE' : 'HALCYON WATCH';
}

export function equippedItem(unit: Unit): Item | null {
  if (unit.equipped < 0 || unit.equipped >= unit.items.length) return null;
  return unit.items[unit.equipped];
}

export function weaponOf(unit: Unit): WeaponDef | null {
  const item = equippedItem(unit);
  if (!item) return null;
  return WEAPONS[item.kind];
}

export function modeCost(weapon: WeaponDef, mode: FireMode): number | null {
  if (mode === 'snap') return weapon.snap;
  if (mode === 'aimed') return weapon.aimed;
  return weapon.auto;
}

export function nextFloat(state: GameState): number {
  const rolled = rngFloat(state.rng);
  state.rng = rolled.next;
  return rolled.value;
}

function rand(state: GameState): number {
  return nextFloat(state);
}

function pushLog(state: GameState, events: GameEvent[], text: string): void {
  state.log.push(text);
  events.push({ t: 'log', text });
  if (state.log.length > 100) state.log.splice(0, state.log.length - 100);
}

function fail(reason: string): ActionResult {
  return { ok: false, reason, events: [] };
}

export function lineOfSight(state: GameState, x0: number, y0: number, x1: number, y1: number): LosInfo {
  if (!inBounds(state, x0, y0) || !inBounds(state, x1, y1)) return { blocked: true, cover: 0 };
  if (x0 === x1 && y0 === y1) {
    const here = tileAt(state, x0, y0)!;
    return { blocked: false, cover: isSoft(here) ? 1 : 0 };
  }
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let cover = 0;
  while (x !== x1 || y !== y1) {
    const e2 = 2 * err;
    let stepX = false;
    let stepY = false;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
      stepX = true;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
      stepY = true;
    }
    if (stepX && stepY) {
      const sideA = tileAt(state, x - sx, y);
      const sideB = tileAt(state, x, y - sy);
      if (!sideA || !sideB || isOpaque(sideA) || isOpaque(sideB)) return { blocked: true, cover: 0 };
      if (isSoft(sideA) || isSoft(sideB)) cover = Math.max(cover, 1);
    }
    if (x === x1 && y === y1) break;
    const mid = tileAt(state, x, y);
    if (!mid || isOpaque(mid)) return { blocked: true, cover: 0 };
    if (isSoft(mid)) cover = Math.max(cover, 1);
  }
  const dest = tileAt(state, x1, y1)!;
  if (isSoft(dest)) cover = Math.min(2, cover + 1);
  return { blocked: false, cover };
}

export function hitChance(
  attacker: Unit,
  weapon: WeaponDef,
  mode: FireMode,
  dist: number,
  cover: number,
  target: Unit,
): number {
  let c = attacker.skill;
  if (mode === 'snap') c -= 20;
  if (mode === 'aimed') c += 12;
  if (mode === 'auto') c -= 8;
  if (dist > weapon.falloffStart) c -= (dist - weapon.falloffStart) * weapon.falloff;
  if (cover >= 2) c -= 30;
  else if (cover === 1) c -= 16;
  if (!attacker.steady) {
    if (attacker.morale < 25) c -= 20;
    else if (attacker.morale < 45) c -= 8;
  }
  if (target.shifted) c -= 8;
  if (target.immobile) c += 10;
  return clamp(Math.round(c), 4, 96);
}

function cornerBlocked(state: GameState, x: number, y: number, dx: number, dy: number, through: boolean): boolean {
  const a = tileAt(state, x + dx, y);
  const b = tileAt(state, x, y + dy);
  if (!a || !b) return true;
  return !enterable(a, through) || !enterable(b, through);
}

function blockedByUnit(
  state: GameState,
  x: number,
  y: number,
  self: Unit,
  ignoreFriendlies: boolean,
): boolean {
  const other = unitAt(state, x, y);
  if (!other || other.id === self.id) return false;
  if (ignoreFriendlies && other.side === self.side) return false;
  return true;
}

export function findPath(
  state: GameState,
  unit: Unit,
  tx: number,
  ty: number,
  opts: PathOpts = {},
): PathResult | null {
  if (!inBounds(state, tx, ty)) return null;
  if (unit.x === tx && unit.y === ty) return { steps: [], cost: 0 };
  const through = opts.throughDoors ?? false;
  const ignoreF = opts.ignoreFriendlies ?? false;
  const maxCost = opts.maxCost ?? 1e9;
  const w = state.width;
  const h = state.height;
  const start = tileIndex(state, unit.x, unit.y);
  const goal = tileIndex(state, tx, ty);
  const goalTile = state.tiles[goal];
  if (!enterable(goalTile, through)) return null;
  if (blockedByUnit(state, tx, ty, unit, ignoreF)) return null;
  const best = new Float64Array(w * h);
  best.fill(Number.POSITIVE_INFINITY);
  best[start] = 0;
  const parent = new Int32Array(w * h);
  parent.fill(-1);
  const steps = new Int16Array(w * h);
  const heap: HeapNode[] = [];
  heapPush(heap, { f: 0, g: 0, i: start });
  let guard = w * h * 8;
  while (heap.length && guard-- > 0) {
    const cur = heapPop(heap)!;
    if (cur.g !== best[cur.i]) continue;
    if (cur.i === goal) break;
    const x = cur.i % w;
    const y = (cur.i / w) | 0;
    for (const [dx, dy] of NEIGHBORS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (dx !== 0 && dy !== 0 && cornerBlocked(state, x, y, dx, dy, through)) continue;
      const ni = ny * w + nx;
      const tile = state.tiles[ni];
      if (!enterable(tile, through)) continue;
      if (blockedByUnit(state, nx, ny, unit, ignoreF)) continue;
      const cost = stepCost(tile);
      const ng = cur.g + cost;
      if (ng > maxCost || ng >= best[ni]) continue;
      best[ni] = ng;
      parent[ni] = cur.i;
      steps[ni] = cost;
      const heur = Math.max(Math.abs(nx - tx), Math.abs(ny - ty));
      heapPush(heap, { f: ng + heur, g: ng, i: ni });
    }
  }
  if (!Number.isFinite(best[goal])) return null;
  const out: PathStep[] = [];
  let i = goal;
  let guard2 = w * h;
  while (i !== start && guard2-- > 0) {
    out.push({ x: i % w, y: (i / w) | 0, cost: steps[i] });
    i = parent[i];
    if (i < 0) return null;
  }
  out.reverse();
  return { steps: out, cost: best[goal] };
}

/** AP cost to reach each tile, or -1. Includes the unit's own tile at 0. */
export function reachCosts(state: GameState, unit: Unit, budget: number): number[] {
  const w = state.width;
  const h = state.height;
  const costs = new Array<number>(w * h).fill(-1);
  const start = tileIndex(state, unit.x, unit.y);
  costs[start] = 0;
  const best = new Float64Array(w * h);
  best.fill(Number.POSITIVE_INFINITY);
  best[start] = 0;
  const heap: HeapNode[] = [];
  heapPush(heap, { f: 0, g: 0, i: start });
  let guard = w * h * 8;
  while (heap.length && guard-- > 0) {
    const cur = heapPop(heap)!;
    if (cur.g !== best[cur.i]) continue;
    const x = cur.i % w;
    const y = (cur.i / w) | 0;
    for (const [dx, dy] of NEIGHBORS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (dx !== 0 && dy !== 0 && cornerBlocked(state, x, y, dx, dy, false)) continue;
      const ni = ny * w + nx;
      const tile = state.tiles[ni];
      if (!enterable(tile, false)) continue;
      if (blockedByUnit(state, nx, ny, unit, false)) continue;
      const ng = cur.g + stepCost(tile);
      if (ng > budget || ng >= best[ni]) continue;
      best[ni] = ng;
      costs[ni] = ng;
      heapPush(heap, { f: ng, g: ng, i: ni });
    }
  }
  return costs;
}

export type PosOf = (unit: Unit) => { x: number; y: number };

export function computeVisibility(state: GameState, side: Side, pos?: PosOf): boolean[] {
  const w = state.width;
  const h = state.height;
  const vis = new Array<boolean>(w * h).fill(false);
  for (const unit of state.units) {
    if (!unit.alive || unit.side !== side) continue;
    const origin = pos ? pos(unit) : unit;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (vis[i]) continue;
        if (x === origin.x && y === origin.y) {
          vis[i] = true;
          continue;
        }
        if (!lineOfSight(state, origin.x, origin.y, x, y).blocked) vis[i] = true;
      }
    }
  }
  return vis;
}

function blankMemory(n: number): MemoryCell[] {
  return Array.from({ length: n }, () => ({
    seen: false,
    terrain: 'floor' as Terrain,
    doorOpen: false,
    hp: 0,
  }));
}

export function stampSight(state: GameState, side: Side, pos?: PosOf): void {
  const vis = computeVisibility(state, side, pos);
  const mem = state.memory[side];
  for (let i = 0; i < vis.length; i++) {
    if (!vis[i]) continue;
    const tile = state.tiles[i];
    mem[i] = { seen: true, terrain: tile.terrain, doorOpen: tile.doorOpen, hp: tile.hp };
  }
}

export function noteContacts(state: GameState, viewer: Side): void {
  const vis = computeVisibility(state, viewer);
  const w = state.width;
  for (const unit of state.units) {
    if (!unit.alive || unit.side === viewer) continue;
    if (!vis[unit.y * w + unit.x]) continue;
    const hit = state.contacts.find((c) => c.viewer === viewer && c.id === unit.id);
    if (hit) {
      hit.x = unit.x;
      hit.y = unit.y;
      hit.turn = state.turn;
    } else {
      state.contacts.push({ viewer, id: unit.id, x: unit.x, y: unit.y, turn: state.turn });
    }
  }
}

function canWield(item: Item): boolean {
  const w = WEAPONS[item.kind];
  return w.snap != null || w.aimed != null || w.auto != null || w.throwAp != null;
}

function removeItem(unit: Unit, index: number): Item {
  const item = unit.items[index];
  unit.items.splice(index, 1);
  if (unit.equipped > index) unit.equipped -= 1;
  else if (unit.equipped === index) {
    const gun = unit.items.findIndex((it) => canWield(it));
    unit.equipped = gun >= 0 ? gun : unit.items.length > 0 ? 0 : -1;
  }
  return item;
}

function mitigate(raw: number, armour: number, pen: number, minOne: boolean): number {
  const dealt = raw - Math.max(0, armour - pen);
  if (minOne) return Math.max(1, dealt);
  return Math.max(0, dealt);
}

function setWinner(state: GameState, events: GameEvent[], side: Side, reason: string): void {
  if (state.winner) return;
  state.winner = side;
  state.winReason = reason;
  pushLog(state, events, reason);
  events.push({ t: 'win', side, reason });
  events.push({ t: 'sound', name: 'fanfare' });
}

export function checkWin(state: GameState, events: GameEvent[]): void {
  if (state.winner) return;
  if (state.coreDestroyed) {
    setWinner(state, events, 'lance', 'The core is slag.');
    return;
  }
  const lance = living(state, 'lance').length;
  const watch = living(state, 'watch').length;
  if (lance === 0 && watch === 0) {
    setWinner(state, events, 'watch', 'Both sides are ash. The core still sings.');
    return;
  }
  if (watch === 0) setWinner(state, events, 'lance', 'The Watch is wiped out.');
  else if (lance === 0) setWinner(state, events, 'watch', 'The Kepler Lance is wiped out.');
}

function dropAll(state: GameState, unit: Unit): void {
  const spots: Array<{ x: number; y: number }> = [];
  const consider = (x: number, y: number) => {
    const tile = tileAt(state, x, y);
    if (!tile || tile.item || !enterable(tile, false)) return;
    spots.push({ x, y });
  };
  consider(unit.x, unit.y);
  for (const [dx, dy] of ORTHO) consider(unit.x + dx, unit.y + dy);
  for (const [dx, dy] of NEIGHBORS) {
    if (dx === 0 || dy === 0) continue;
    consider(unit.x + dx, unit.y + dy);
  }
  for (const item of unit.items) {
    const spot = spots.shift();
    if (!spot) break;
    tileAt(state, spot.x, spot.y)!.item = item;
  }
  unit.items = [];
  unit.equipped = -1;
}

function die(state: GameState, victim: Unit, attacker: Unit | null, events: GameEvent[]): void {
  if (!victim.alive) return;
  victim.alive = false;
  victim.hp = 0;
  victim.ap = 0;
  state.losses[victim.side] += 1;
  dropAll(state, victim);
  events.push({ t: 'death', id: victim.id, x: victim.x, y: victim.y, name: victim.name, side: victim.side });
  events.push({ t: 'sound', name: 'death' });
  pushLog(state, events, `${victim.name} is down.`);
  for (const ally of state.units) {
    if (!ally.alive || ally.side !== victim.side || ally.steady) continue;
    if (!lineOfSight(state, ally.x, ally.y, victim.x, victim.y).blocked) {
      ally.morale = Math.max(0, ally.morale - 14);
    }
  }
  if (attacker && attacker.alive && attacker.id !== victim.id && !attacker.steady) {
    attacker.morale = Math.min(100, attacker.morale + 8);
  }
}

function hurt(
  state: GameState,
  victim: Unit,
  amount: number,
  attacker: Unit | null,
  events: GameEvent[],
): void {
  if (!victim.alive || amount <= 0) return;
  victim.hp -= amount;
  if (!victim.steady) victim.morale = Math.max(0, victim.morale - 6 - amount);
  events.push({ t: 'hit', id: victim.id, x: victim.x, y: victim.y, dmg: amount, hp: Math.max(0, victim.hp) });
  if (victim.hp <= 0) die(state, victim, attacker, events);
  else pushLog(state, events, `${victim.name} takes ${amount}.`);
}

function damageTile(state: GameState, x: number, y: number, amount: number, events: GameEvent[]): void {
  const tile = tileAt(state, x, y);
  if (!tile || amount <= 0) return;
  if (tile.terrain !== 'wall' && tile.terrain !== 'door' && tile.terrain !== 'core') return;
  if (tile.hp <= 0) return;
  tile.hp -= amount;
  if (tile.hp <= 0) {
    const was = tile.terrain;
    tile.hp = 0;
    tile.terrain = 'rubble';
    tile.doorOpen = false;
    if (was === 'core') state.coreDestroyed = true;
    events.push({ t: 'tile', x, y, terrain: 'rubble', doorOpen: false, hp: 0 });
    events.push({ t: 'sound', name: 'collapse' });
    const label = was === 'core' ? 'The core' : was === 'door' ? 'The door' : 'The bulkhead';
    pushLog(state, events, `${label} comes apart.`);
  } else {
    events.push({ t: 'tile', x, y, terrain: tile.terrain, doorOpen: tile.doorOpen, hp: tile.hp });
    const label = tile.terrain === 'core' ? 'Core' : tile.terrain === 'door' ? 'Door' : 'Bulkhead';
    pushLog(state, events, `${label} takes ${amount}.`);
  }
}

function blastFall(dist: number): number {
  if (dist <= 0) return 1;
  if (dist === 1) return 0.6;
  return 0.35;
}

export function forBlast(
  state: GameState,
  x: number,
  y: number,
  radius: number,
  fn: (tx: number, ty: number, dist: number) => void,
): void {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const tx = x + dx;
      const ty = y + dy;
      if (!inBounds(state, tx, ty)) continue;
      fn(tx, ty, Math.max(Math.abs(dx), Math.abs(dy)));
    }
  }
}

export function blastFriendlyCount(state: GameState, x: number, y: number, radius: number, side: Side): number {
  let n = 0;
  forBlast(state, x, y, radius, (tx, ty) => {
    const unit = unitAt(state, tx, ty);
    if (unit && unit.side === side) n += 1;
  });
  return n;
}

function explode(
  state: GameState,
  x: number,
  y: number,
  weapon: WeaponDef,
  attacker: Unit,
  events: GameEvent[],
): void {
  events.push({ t: 'blast', x, y, r: weapon.blast });
  events.push({ t: 'sound', name: 'boom' });
  const hits: Array<{ unit: Unit; amount: number }> = [];
  forBlast(state, x, y, weapon.blast, (tx, ty, dist) => {
    const scale = blastFall(dist);
    const tileDmg = Math.round(weapon.wall * scale);
    if (tileDmg > 0) damageTile(state, tx, ty, tileDmg, events);
    const unit = unitAt(state, tx, ty);
    if (unit) {
      const raw = Math.round(weapon.damage * scale);
      const amount = mitigate(raw, unit.armour, weapon.pen, dist === 0);
      if (amount > 0) hits.push({ unit, amount });
    }
  });
  for (const hit of hits) hurt(state, hit.unit, hit.amount, attacker, events);
  checkWin(state, events);
}

function activeUnit(state: GameState, id: string): Unit | null {
  const unit = unitById(state, id);
  if (!unit || !unit.alive) return null;
  if (unit.side !== state.activeSide) return null;
  return unit;
}

function resolveBullets(
  state: GameState,
  attacker: Unit,
  target: Unit,
  weapon: WeaponDef,
  item: Item,
  mode: FireMode,
  chance: number,
  events: GameEvent[],
): void {
  const shots = mode === 'auto' ? Math.min(weapon.autoShots, item.ammo) : 1;
  events.push({
    t: 'sound',
    name: weapon.explosive ? 'rocket' : mode === 'auto' ? 'burst' : 'laser',
  });
  const verb = mode === 'auto' ? 'bursts' : mode === 'aimed' ? 'aims' : 'snaps';
  pushLog(state, events, `${attacker.name} ${verb} at ${target.name} (${chance}%).`);
  for (let n = 0; n < shots; n++) {
    if (!attacker.alive || !target.alive || item.ammo <= 0 || state.winner) break;
    item.ammo -= 1;
    events.push({
      t: 'shot',
      id: attacker.id,
      x0: attacker.x,
      y0: attacker.y,
      x1: target.x,
      y1: target.y,
      mode,
      kind: weapon.kind,
    });
    const hit = rand(state) * 100 < chance;
    if (!hit) {
      if (weapon.explosive) {
        const dirs = NEIGHBORS;
        const [dx, dy] = dirs[Math.floor(rand(state) * dirs.length)];
        const sx = target.x + dx;
        const sy = target.y + dy;
        pushLog(state, events, 'The rocket wanders.');
        if (inBounds(state, sx, sy)) explode(state, sx, sy, weapon, attacker, events);
        else events.push({ t: 'miss', id: target.id, x: target.x, y: target.y });
      } else {
        events.push({ t: 'miss', id: target.id, x: target.x, y: target.y });
        pushLog(state, events, 'Miss.');
      }
      continue;
    }
    if (weapon.explosive) {
      explode(state, target.x, target.y, weapon, attacker, events);
      break;
    }
    const amount = mitigate(weapon.damage, target.armour, weapon.pen, true);
    hurt(state, target, amount, attacker, events);
  }
}

function opportunity(state: GameState, mover: Unit, already: Set<string>, events: GameEvent[]): void {
  if (!state.opportunity || !mover.alive || state.winner) return;
  const foes = living(state).filter((u) => u.side !== mover.side && !already.has(u.id));
  foes.sort((a, b) => b.skill - a.skill);
  for (const foe of foes) {
    if (!mover.alive || state.winner) return;
    const item = equippedItem(foe);
    const weapon = item ? WEAPONS[item.kind] : null;
    if (!item || !weapon || weapon.snap == null || weapon.explosive) continue;
    if (foe.ap < weapon.snap || item.ammo <= 0) continue;
    const dist = chebyshev(foe.x, foe.y, mover.x, mover.y);
    if (dist < 1 || dist > weapon.range) continue;
    const los = lineOfSight(state, foe.x, foe.y, mover.x, mover.y);
    if (los.blocked) continue;
    const chance = hitChance(foe, weapon, 'snap', dist, los.cover, mover);
    if (chance < 22) continue;
    already.add(foe.id);
    foe.ap -= weapon.snap;
    resolveBullets(state, foe, mover, weapon, item, 'snap', chance, events);
  }
}

function tryMove(state: GameState, unit: Unit, tx: number, ty: number): ActionResult {
  if (unit.immobile) return fail('Fixed in place.');
  const path = findPath(state, unit, tx, ty);
  if (!path || path.steps.length === 0) return fail('No route there.');
  if (path.cost > unit.ap) return fail(`Need ${path.cost} AP, have ${unit.ap}.`);
  const events: GameEvent[] = [];
  events.push({ t: 'sound', name: 'move' });
  const reactors = new Set<string>();
  let spent = 0;
  for (const step of path.steps) {
    if (!unit.alive || state.winner) break;
    unit.ap -= step.cost;
    spent += step.cost;
    unit.x = step.x;
    unit.y = step.y;
    unit.shifted = true;
    events.push({ t: 'move', id: unit.id, x: step.x, y: step.y });
    opportunity(state, unit, reactors, events);
  }
  if (unit.alive) pushLog(state, events, `${unit.name} moves (${spent} AP).`);
  return { ok: true, reason: '', events };
}

function tryShoot(state: GameState, unit: Unit, targetId: string, mode: FireMode): ActionResult {
  const target = unitById(state, targetId);
  if (!target || !target.alive) return fail('Nobody there.');
  if (target.side === unit.side) return fail('That is one of yours.');
  const item = equippedItem(unit);
  const weapon = item ? WEAPONS[item.kind] : null;
  if (!item || !weapon || weapon.kind === 'grenade' || weapon.kind === 'medkit') return fail('Nothing to fire.');
  const cost = modeCost(weapon, mode);
  if (cost == null) return fail('That weapon has no such mode.');
  if (unit.ap < cost) return fail(`Need ${cost} AP.`);
  if (item.ammo <= 0) return fail('Empty.');
  const dist = chebyshev(unit.x, unit.y, target.x, target.y);
  if (dist < 1) return fail('Too close.');
  if (dist > weapon.range) return fail('Out of range.');
  const los = lineOfSight(state, unit.x, unit.y, target.x, target.y);
  if (los.blocked) return fail('No line of sight.');
  unit.ap -= cost;
  const events: GameEvent[] = [];
  const chance = hitChance(unit, weapon, mode, dist, los.cover, target);
  resolveBullets(state, unit, target, weapon, item, mode, chance, events);
  return { ok: true, reason: '', events };
}

function tryBlastTile(state: GameState, unit: Unit, x: number, y: number, kind: 'rocket' | 'grenade'): ActionResult {
  const item = equippedItem(unit);
  const weapon = item ? WEAPONS[item.kind] : null;
  if (!item || !weapon || weapon.kind !== kind) {
    return fail(kind === 'grenade' ? 'Equip the grenade.' : 'Ready the tube.');
  }
  const cost = kind === 'grenade' ? weapon.throwAp : weapon.aimed;
  if (cost == null) return fail('Cannot fire that.');
  if (unit.ap < cost) return fail(`Need ${cost} AP.`);
  if (item.ammo <= 0) return fail('Empty.');
  if (!inBounds(state, x, y)) return fail('Off the map.');
  if (unit.x === x && unit.y === y) return fail('Too close.');
  const dist = chebyshev(unit.x, unit.y, x, y);
  if (dist > weapon.range) return fail('Out of range.');
  const los = lineOfSight(state, unit.x, unit.y, x, y);
  if (los.blocked) return fail('No line of sight.');
  unit.ap -= cost;
  item.ammo -= 1;
  if (kind === 'grenade' && item.ammo <= 0) removeItem(unit, unit.equipped);
  const events: GameEvent[] = [];
  const tile = tileAt(state, x, y)!;
  const what = tile.terrain === 'core' ? 'the core' : tile.terrain === 'wall' ? 'the bulkhead' : tile.terrain === 'door' ? 'the door' : 'the deck';
  pushLog(state, events, kind === 'grenade' ? `${unit.name} lobs a grenade at ${what}.` : `${unit.name} rockets ${what}.`);
  events.push({ t: 'sound', name: kind === 'grenade' ? 'rocket' : 'rocket' });
  events.push({
    t: 'shot',
    id: unit.id,
    x0: unit.x,
    y0: unit.y,
    x1: x,
    y1: y,
    mode: 'aimed',
    kind,
  });
  explode(state, x, y, weapon, unit, events);
  return { ok: true, reason: '', events };
}

function tryDoor(state: GameState, unit: Unit, x: number, y: number): ActionResult {
  if (unit.immobile) return fail('Fixed in place.');
  const tile = tileAt(state, x, y);
  if (!tile || tile.terrain !== 'door') return fail('No door there.');
  if (Math.abs(unit.x - x) + Math.abs(unit.y - y) !== 1) return fail('Stand beside the door.');
  if (unit.ap < AP.door) return fail(`Need ${AP.door} AP.`);
  if (tile.doorOpen && unitAt(state, x, y)) return fail('Someone is in the doorway.');
  unit.ap -= AP.door;
  tile.doorOpen = !tile.doorOpen;
  const events: GameEvent[] = [];
  events.push({ t: 'door', x, y, open: tile.doorOpen });
  events.push({ t: 'tile', x, y, terrain: tile.terrain, doorOpen: tile.doorOpen, hp: tile.hp });
  events.push({ t: 'sound', name: 'door' });
  pushLog(state, events, tile.doorOpen ? `${unit.name} opens the door.` : `${unit.name} shuts the door.`);
  return { ok: true, reason: '', events };
}

function tryPickup(state: GameState, unit: Unit, x: number, y: number): ActionResult {
  if (unit.immobile) return fail('Fixed in place.');
  if (chebyshev(unit.x, unit.y, x, y) > 1) return fail('Too far to grab.');
  const tile = tileAt(state, x, y);
  if (!tile || !tile.item) return fail('Nothing to take.');
  if (unit.items.length >= AP.maxItems) return fail('Hands full. Drop something.');
  if (unit.ap < AP.pickup) return fail(`Need ${AP.pickup} AP.`);
  const item = tile.item;
  tile.item = null;
  unit.ap -= AP.pickup;
  unit.items.push(item);
  if (unit.equipped < 0) unit.equipped = unit.items.length - 1;
  const events: GameEvent[] = [];
  events.push({ t: 'sound', name: 'pickup' });
  pushLog(state, events, `${unit.name} picks up ${WEAPONS[item.kind].name}.`);
  return { ok: true, reason: '', events };
}

function tryDrop(state: GameState, unit: Unit, index: number): ActionResult {
  if (unit.immobile) return fail('Fixed in place.');
  if (index < 0 || index >= unit.items.length) return fail('No such item.');
  const here = tileAt(state, unit.x, unit.y)!;
  if (here.item) return fail('This tile already holds gear.');
  if (unit.ap < AP.drop) return fail(`Need ${AP.drop} AP.`);
  unit.ap -= AP.drop;
  const item = removeItem(unit, index);
  here.item = item;
  const events: GameEvent[] = [];
  events.push({ t: 'sound', name: 'pickup' });
  pushLog(state, events, `${unit.name} drops ${WEAPONS[item.kind].name}.`);
  return { ok: true, reason: '', events };
}

function tryEquip(state: GameState, unit: Unit, index: number): ActionResult {
  if (index < 0 || index >= unit.items.length) return fail('No such item.');
  if (unit.equipped === index) return fail('Already in hand.');
  if (unit.ap < AP.equip) return fail(`Need ${AP.equip} AP.`);
  unit.ap -= AP.equip;
  unit.equipped = index;
  const events: GameEvent[] = [];
  events.push({ t: 'sound', name: 'ui' });
  pushLog(state, events, `${unit.name} readies ${WEAPONS[unit.items[index].kind].name}.`);
  return { ok: true, reason: '', events };
}

function tryHeal(state: GameState, unit: Unit): ActionResult {
  const item = equippedItem(unit);
  if (!item || item.kind !== 'medkit') return fail('Ready a patch kit.');
  if (unit.hp >= unit.maxHp) return fail('Already sound.');
  if (item.ammo <= 0) return fail('The kit is spent.');
  if (unit.ap < AP.heal) return fail(`Need ${AP.heal} AP.`);
  unit.ap -= AP.heal;
  const amount = Math.min(AP.healAmt, unit.maxHp - unit.hp);
  unit.hp += amount;
  if (!unit.steady) unit.morale = Math.min(100, unit.morale + 5);
  item.ammo -= 1;
  if (item.ammo <= 0) removeItem(unit, unit.equipped);
  const events: GameEvent[] = [];
  events.push({ t: 'heal', id: unit.id, x: unit.x, y: unit.y, amount, hp: unit.hp });
  events.push({ t: 'sound', name: 'heal' });
  pushLog(state, events, `${unit.name} patches up (+${amount}).`);
  return { ok: true, reason: '', events };
}

export function perform(state: GameState, action: Action): ActionResult {
  if (state.winner) return fail('The raid is over.');
  const unit = activeUnit(state, action.id);
  if (!unit) return fail('That fighter cannot act.');
  let result: ActionResult;
  switch (action.type) {
    case 'move':
      result = tryMove(state, unit, action.x, action.y);
      break;
    case 'shoot':
      result = tryShoot(state, unit, action.targetId, action.mode);
      break;
    case 'rocket':
      result = tryBlastTile(state, unit, action.x, action.y, 'rocket');
      break;
    case 'throw':
      result = tryBlastTile(state, unit, action.x, action.y, 'grenade');
      break;
    case 'door':
      result = tryDoor(state, unit, action.x, action.y);
      break;
    case 'pickup':
      result = tryPickup(state, unit, action.x, action.y);
      break;
    case 'drop':
      result = tryDrop(state, unit, action.index);
      break;
    case 'equip':
      result = tryEquip(state, unit, action.index);
      break;
    case 'heal':
      result = tryHeal(state, unit);
      break;
    default:
      result = fail('Unknown order.');
  }
  if (!result.ok) return result;
  checkWin(state, result.events);
  stampSight(state, 'lance');
  stampSight(state, 'watch');
  return result;
}

function beginSide(state: GameState, side: Side, recover: boolean): void {
  for (const unit of state.units) {
    if (!unit.alive || unit.side !== side) continue;
    unit.shifted = false;
    if (unit.steady) {
      unit.ap = unit.maxAp;
      unit.morale = 100;
      unit.shaken = false;
      continue;
    }
    if (unit.morale < 25) {
      unit.shaken = true;
      unit.ap = Math.max(2, Math.floor(unit.maxAp / 2));
    } else {
      unit.shaken = false;
      unit.ap = unit.maxAp;
      if (recover) unit.morale = Math.min(100, unit.morale + 4);
    }
  }
}

export function endTurn(state: GameState): GameEvent[] {
  const events: GameEvent[] = [];
  if (state.winner) return events;
  if (state.activeSide === 'lance') {
    state.activeSide = 'watch';
    beginSide(state, 'watch', true);
    pushLog(state, events, 'The Watch takes over.');
    events.push({ t: 'sound', name: 'turn' });
    return events;
  }
  if (!state.coreDestroyed && state.turn >= state.turnLimit) {
    setWinner(
      state,
      events,
      'watch',
      `Relief docked after ${state.turnLimit} watches. The core still sings.`,
    );
    return events;
  }
  state.turn += 1;
  state.activeSide = 'lance';
  beginSide(state, 'lance', true);
  pushLog(state, events, `Watch ${state.turn} of ${state.turnLimit}.`);
  events.push({ t: 'sound', name: 'turn' });
  return events;
}

function emptyPreview(reason: string, ap = 0): AttackPreview {
  return { ok: false, reason, chance: null, ap, cover: 0, sure: false, friendly: 0 };
}

export function previewUnitShot(state: GameState, attackerId: string, targetId: string, mode: FireMode): AttackPreview {
  const attacker = unitById(state, attackerId);
  const target = unitById(state, targetId);
  if (!attacker || !attacker.alive) return emptyPreview('No fighter selected.');
  if (!target || !target.alive) return emptyPreview('Nobody there.');
  if (target.side === attacker.side) return emptyPreview('That is one of yours.');
  const item = equippedItem(attacker);
  const weapon = item ? WEAPONS[item.kind] : null;
  if (!item || !weapon || weapon.kind === 'grenade' || weapon.kind === 'medkit') return emptyPreview('Nothing to fire.');
  const cost = modeCost(weapon, mode);
  if (cost == null) return emptyPreview('No such mode.');
  const dist = chebyshev(attacker.x, attacker.y, target.x, target.y);
  const los = lineOfSight(state, attacker.x, attacker.y, target.x, target.y);
  if (los.blocked) return emptyPreview('No line of sight.', cost);
  if (dist > weapon.range) return emptyPreview('Out of range.', cost);
  if (attacker.ap < cost) return emptyPreview(`Need ${cost} AP.`, cost);
  if (item.ammo <= 0) return emptyPreview('Empty.', cost);
  const friendly = weapon.explosive ? blastFriendlyCount(state, target.x, target.y, weapon.blast, attacker.side) : 0;
  return {
    ok: true,
    reason: '',
    chance: hitChance(attacker, weapon, mode, dist, los.cover, target),
    ap: cost,
    cover: los.cover,
    sure: false,
    friendly,
  };
}

export function previewBlast(
  state: GameState,
  attackerId: string,
  x: number,
  y: number,
  kind: 'rocket' | 'grenade',
): AttackPreview {
  const attacker = unitById(state, attackerId);
  if (!attacker || !attacker.alive) return emptyPreview('No fighter selected.');
  const item = equippedItem(attacker);
  const weapon = item ? WEAPONS[item.kind] : null;
  if (!item || !weapon || weapon.kind !== kind) {
    return emptyPreview(kind === 'grenade' ? 'Equip the grenade.' : 'Ready the tube.');
  }
  const cost = kind === 'grenade' ? weapon.throwAp ?? 0 : weapon.aimed ?? 0;
  if (!inBounds(state, x, y)) return emptyPreview('Off the map.', cost);
  if (attacker.x === x && attacker.y === y) return emptyPreview('Too close.', cost);
  const dist = chebyshev(attacker.x, attacker.y, x, y);
  const los = lineOfSight(state, attacker.x, attacker.y, x, y);
  if (los.blocked) return emptyPreview('No line of sight.', cost);
  if (dist > weapon.range) return emptyPreview('Out of range.', cost);
  if (attacker.ap < cost) return emptyPreview(`Need ${cost} AP.`, cost);
  if (item.ammo <= 0) return emptyPreview('Empty.', cost);
  return {
    ok: true,
    reason: '',
    chance: null,
    ap: cost,
    cover: 0,
    sure: true,
    friendly: blastFriendlyCount(state, x, y, weapon.blast, attacker.side),
  };
}

function makeItem(state: GameState, kind: WeaponKind, ammo: number): Item {
  return { id: `i${state.nextId++}`, kind, ammo };
}

export function createBattle(missionId: string, mode: Mode, opportunity: boolean, seed?: number): GameState {
  const mission = missionById(missionId);
  if (mission.rows.length !== mission.height) throw new Error(`${mission.id} height`);
  const tiles: Tile[] = [];
  for (let y = 0; y < mission.height; y++) {
    const row = mission.rows[y];
    if (row.length !== mission.width) throw new Error(`${mission.id} row ${y} width ${row.length}`);
    for (let x = 0; x < mission.width; x++) {
      const ch = row[x];
      const base = { doorOpen: false, item: null as Item | null, hp: 0, maxHp: 0 };
      switch (ch) {
        case '.':
          tiles.push({ ...base, terrain: 'floor' });
          break;
        case ',':
          tiles.push({ ...base, terrain: 'rough' });
          break;
        case 'r':
          tiles.push({ ...base, terrain: 'rock', hp: 99, maxHp: 99 });
          break;
        case 'W':
          tiles.push({ ...base, terrain: 'wall', hp: 10, maxHp: 10 });
          break;
        case 'P':
          tiles.push({ ...base, terrain: 'pipe' });
          break;
        case 'G':
          tiles.push({ ...base, terrain: 'growth' });
          break;
        case 'D':
          tiles.push({ ...base, terrain: 'door', hp: 8, maxHp: 8 });
          break;
        case 'C':
          tiles.push({ ...base, terrain: 'core', hp: mission.coreHp, maxHp: mission.coreHp });
          break;
        default:
          throw new Error(`${mission.id} bad tile '${ch}' at ${x},${y}`);
      }
    }
  }
  const state: GameState = {
    v: 1,
    missionId: mission.id,
    missionName: mission.name,
    mode,
    opportunity,
    turn: 1,
    turnLimit: mission.turnLimit,
    activeSide: 'lance',
    winner: null,
    winReason: '',
    width: mission.width,
    height: mission.height,
    tiles,
    units: [],
    memory: {
      lance: blankMemory(mission.width * mission.height),
      watch: blankMemory(mission.width * mission.height),
    },
    contacts: [],
    guards: mission.guards.map((g) => ({ x: g.x, y: g.y })),
    log: [],
    rng: (seed ?? Math.floor(Math.random() * 0xffffffff)) >>> 0,
    nextId: 1,
    losses: { lance: 0, watch: 0 },
    coreDestroyed: false,
  };
  const used = new Set<string>();
  const add = (spawn: (typeof mission.lancers)[number], side: Side) => {
    const key = `${spawn.x},${spawn.y}`;
    if (used.has(key)) throw new Error(`${mission.id} overlap ${spawn.name}`);
    used.add(key);
    const tile = tileAt(state, spawn.x, spawn.y);
    if (!tile || !enterable(tile, false)) {
      throw new Error(`${mission.id} ${spawn.name} on ${tile?.terrain ?? 'void'} ${spawn.x},${spawn.y}`);
    }
    const items = spawn.items.map((it) => makeItem(state, it.kind, it.ammo));
    state.units.push({
      id: `u${state.nextId++}`,
      side,
      name: spawn.name,
      role: spawn.role,
      sprite: spawn.sprite,
      x: spawn.x,
      y: spawn.y,
      hp: spawn.hp,
      maxHp: spawn.hp,
      ap: spawn.ap,
      maxAp: spawn.ap,
      morale: spawn.morale,
      armour: spawn.armour,
      skill: spawn.skill,
      items,
      equipped: items.length ? 0 : -1,
      alive: true,
      immobile: !!spawn.immobile,
      steady: !!spawn.steady,
      shaken: false,
      shifted: false,
    });
  };
  for (const spawn of mission.lancers) add(spawn, 'lance');
  for (const spawn of mission.watch) add(spawn, 'watch');
  beginSide(state, 'lance', false);
  state.log.push(
    `${mission.name}: slag the core or silence the Watch. Relief in ${mission.turnLimit} watches.`,
  );
  stampSight(state, 'lance');
  stampSight(state, 'watch');
  return state;
}

export function debugMap(state: GameState): string {
  const lines: string[] = [];
  for (let y = 0; y < state.height; y++) {
    let row = '';
    for (let x = 0; x < state.width; x++) {
      const unit = unitAt(state, x, y);
      if (unit) {
        if (unit.name === 'Pell Maro') row += 'P';
        else row += unit.side === 'lance' ? 'L' : unit.immobile ? 'S' : 'E';
        continue;
      }
      const tile = tileAt(state, x, y)!;
      switch (tile.terrain) {
        case 'floor':
          row += '.';
          break;
        case 'rough':
          row += ',';
          break;
        case 'rock':
          row += 'r';
          break;
        case 'wall':
          row += 'W';
          break;
        case 'pipe':
          row += 'P';
          break;
        case 'growth':
          row += 'G';
          break;
        case 'door':
          row += tile.doorOpen ? 'd' : 'D';
          break;
        case 'core':
          row += 'C';
          break;
        case 'rubble':
          row += '%';
          break;
      }
    }
    lines.push(row);
  }
  return lines.join('\n');
}

const TERRAIN_CHAR: Record<Terrain, string> = {
  floor: '.',
  rough: ',',
  rock: 'r',
  wall: 'W',
  pipe: 'P',
  growth: 'G',
  door: 'D',
  core: 'C',
  rubble: '%',
};

export function terrainChar(terrain: Terrain, doorOpen: boolean): string {
  if (terrain === 'door' && doorOpen) return 'd';
  return TERRAIN_CHAR[terrain];
}

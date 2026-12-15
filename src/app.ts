import { runAiTurn } from './ai';
import { playSfx, setMuted, unlockAudio } from './audio';
import {
  moonActive,
  moonControl,
  moonFrame,
  moonHasSave,
  moonKey,
  moonOverlay,
  moonPointer,
  moonResume,
  moonStart,
  moonStop,
  moonWheel,
} from './delta/ui';
import { MISSIONS, WEAPONS, missionById } from './content';
import {
  type BlastFx,
  type Camera,
  type DrawModel,
  type DrawTile,
  type FloatText,
  type Tracer,
  drawBattle,
  drawTitle,
} from './render';
import { clearBattle, loadBattle, loadSettings, saveBattle, saveSettings, type Settings } from './save';
import {
  chebyshev,
  computeVisibility,
  createBattle,
  endTurn,
  enterable,
  equippedItem,
  findCore,
  findPath,
  lineOfSight,
  living,
  perform,
  previewBlast,
  previewUnitShot,
  sideLabel,
  terrainLabel,
  tileAt,
  unitAt,
  unitById,
  weaponOf,
} from './sim';
import type { Action, FireMode, GameEvent, GameState, MemoryCell, Mode, Side, Tile, Unit } from './types';

interface VisualUnit {
  x: number;
  y: number;
  alive: boolean;
  hp: number;
}

interface Anim {
  tiles: Tile[];
  units: Record<string, VisualUnit>;
  memory: MemoryCell[];
  vis: boolean[] | null;
  fogSide: Side;
  events: GameEvent[];
  index: number;
  acc: number;
  banner: string;
}

type Screen = 'title' | 'missions' | 'briefing' | 'battle' | 'result';
type Pending = { kind: 'move' | 'door'; x: number; y: number } | null;

const app = document.querySelector<HTMLDivElement>('#app')!;
const stage = document.querySelector<HTMLDivElement>('#stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const hud = document.querySelector<HTMLElement>('#hud')!;
const overlay = document.querySelector<HTMLDivElement>('#overlay')!;
const ctx = canvas.getContext('2d', { alpha: false })!;

let settings: Settings = loadSettings();
let screen: Screen = 'title';
let state: GameState | null = null;
let missionPick = 'scar';
let modePick: Mode = 'solo';
let camera: Camera = { x: 0, y: 0, tile: 32 };
let selectedId: string | null = null;
let targetId: string | null = null;
let inspect: { x: number; y: number } | null = null;
let pending: Pending = null;
let endArmed = false;
let endAt = 0;
let anim: Anim | null = null;
let handoff = false;
let shownLog = '';
let saveNote = '';
let visCache: boolean[] | null = null;
let floats: FloatText[] = [];
let tracers: Tracer[] = [];
let blasts: BlastFx[] = [];
let shake = 0;
let lastNow = 0;

const pointers = new Map<number, { x: number; y: number }>();
let pinchDist = 0;
let pinchTile = 32;
let pinchLocked = false;
let downX = 0;
let downY = 0;
let moved = false;

function seedFromUrl(): number | undefined {
  const raw = new URLSearchParams(location.search).get('seed');
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n >>> 0 : undefined;
}

function selected(): Unit | null {
  if (!state || !selectedId) return null;
  return unitById(state, selectedId) ?? null;
}

function invalidate(): void {
  visCache = null;
}

function swapVisual<T>(fn: () => T): T {
  if (!state || !anim) return fn();
  const tiles = state.tiles;
  const saved = state.units.map((unit) => ({ x: unit.x, y: unit.y, alive: unit.alive }));
  state.tiles = anim.tiles;
  for (const unit of state.units) {
    const visual = anim.units[unit.id];
    if (!visual) continue;
    unit.x = visual.x;
    unit.y = visual.y;
    unit.alive = visual.alive;
  }
  try {
    return fn();
  } finally {
    state.tiles = tiles;
    state.units.forEach((unit, i) => {
      unit.x = saved[i].x;
      unit.y = saved[i].y;
      unit.alive = saved[i].alive;
    });
  }
}

function vision(): boolean[] {
  if (!state) return [];
  if (anim) {
    if (!anim.vis) {
      anim.vis = swapVisual(() => computeVisibility(state!, anim!.fogSide));
      anim.vis.forEach((seen, i) => {
        if (!seen || !anim) return;
        const tile = anim.tiles[i];
        anim.memory[i] = { seen: true, terrain: tile.terrain, doorOpen: tile.doorOpen, hp: tile.hp };
      });
    }
    return anim.vis;
  }
  if (!visCache) visCache = computeVisibility(state, state.activeSide);
  return visCache;
}

function delayOf(event: GameEvent): number {
  switch (event.t) {
    case 'move':
      return 75;
    case 'shot':
      return 55;
    case 'hit':
    case 'miss':
    case 'heal':
      return 40;
    case 'blast':
      return 170;
    case 'death':
      return 210;
    case 'door':
      return 90;
    case 'tile':
      return 16;
    case 'win':
      return 320;
    default:
      return 0;
  }
}

function takeSnap(fog: Side): Pick<Anim, 'tiles' | 'units' | 'memory'> {
  if (!state) throw new Error('no battle');
  const units: Record<string, VisualUnit> = {};
  for (const unit of state.units) units[unit.id] = { x: unit.x, y: unit.y, alive: unit.alive, hp: unit.hp };
  return {
    tiles: state.tiles.map((tile) => ({ ...tile })),
    units,
    memory: state.memory[fog].map((cell) => ({ ...cell })),
  };
}

function startAnim(snap: Pick<Anim, 'tiles' | 'units' | 'memory'>, events: GameEvent[], fog: Side, banner: string): void {
  anim = { ...snap, vis: null, fogSide: fog, events, index: 0, acc: 0, banner };
  if (!events.length) finishAnim();
}

function finishAnim(): void {
  anim = null;
  const won = state?.winner;
  ensureSelection();
  invalidate();
  refreshHud();
  if (won) showResult(false);
}

function spawnFloat(x: number, y: number, text: string, color: string, now: number): void {
  floats.push({ x, y, text, color, born: now, life: 800 });
}

function applyVisual(event: GameEvent, now: number, quiet: boolean): void {
  if (!anim) return;
  switch (event.t) {
    case 'move': {
      const visual = anim.units[event.id];
      if (visual) {
        visual.x = event.x;
        visual.y = event.y;
      }
      anim.vis = null;
      break;
    }
    case 'death': {
      const visual = anim.units[event.id];
      if (visual) visual.alive = false;
      anim.vis = null;
      spawnFloat(event.x, event.y, 'X', '#ff4040', now);
      break;
    }
    case 'hit': {
      const visual = anim.units[event.id];
      if (visual) visual.hp = event.hp;
      spawnFloat(event.x, event.y, String(event.dmg), '#ff4040', now);
      break;
    }
    case 'miss':
      spawnFloat(event.x, event.y, 'MISS', '#d0d0d0', now);
      break;
    case 'heal':
      spawnFloat(event.x, event.y, `+${event.amount}`, '#39ff6a', now);
      break;
    case 'shot':
      tracers.push({
        x0: event.x0,
        y0: event.y0,
        x1: event.x1,
        y1: event.y1,
        born: now,
        life: event.kind === 'rocket' || event.kind === 'grenade' ? 180 : 120,
        color: event.kind === 'rocket' ? '#ff9a3a' : event.kind === 'autogun' ? '#fff4c2' : '#7dfff2',
      });
      break;
    case 'blast':
      blasts.push({ x: event.x, y: event.y, r: event.r, born: now, life: 280 });
      shake = 140;
      break;
    case 'tile': {
      const tile = anim.tiles[event.y * (state?.width ?? 0) + event.x];
      if (tile) {
        tile.terrain = event.terrain;
        tile.doorOpen = event.doorOpen;
        tile.hp = event.hp;
      }
      anim.vis = null;
      break;
    }
    case 'door': {
      const tile = anim.tiles[event.y * (state?.width ?? 0) + event.x];
      if (tile) tile.doorOpen = event.open;
      anim.vis = null;
      break;
    }
    case 'log':
      shownLog = event.text;
      break;
    case 'sound':
      if (!quiet) playSfx(event.name);
      break;
    default:
      break;
  }
}

function skipAnim(): void {
  if (!anim) return;
  const now = performance.now();
  while (anim && anim.index < anim.events.length) {
    applyVisual(anim.events[anim.index], now, true);
    anim.index += 1;
  }
  finishAnim();
}

function tick(dt: number, now: number): void {
  shake = Math.max(0, shake - dt);
  floats = floats.filter((flo) => now - flo.born < flo.life);
  tracers = tracers.filter((tracer) => now - tracer.born < tracer.life);
  blasts = blasts.filter((blast) => now - blast.born < blast.life);
  if (endArmed && now - endAt > 1600) {
    endArmed = false;
    refreshHud();
  }
  if (!anim) return;
  anim.acc += dt;
  const before = anim.index;
  let guard = 0;
  while (anim && anim.index < anim.events.length && guard++ < 48) {
    const event = anim.events[anim.index];
    const wait = delayOf(event);
    if (anim.acc < wait) break;
    anim.acc -= wait;
    applyVisual(event, now, false);
    anim.index += 1;
  }
  if (anim && anim.index !== before && screen === 'battle') refreshHud();
  if (anim && anim.index >= anim.events.length && anim.acc > 160) finishAnim();
}

function fit(): { w: number; h: number } {
  const rect = stage.getBoundingClientRect();
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  return { w: rect.width, h: rect.height };
}

function model(now: number): DrawModel | null {
  if (!state) return null;
  const vis = vision();
  const tiles: DrawTile[] = (anim ? anim.tiles : state.tiles).map((tile, i) => ({
    terrain: tile.terrain,
    doorOpen: tile.doorOpen,
    hp: tile.hp,
    maxHp: tile.maxHp,
    item: state!.tiles[i].item?.kind ?? null,
  }));
  const units = state.units.map((unit) => {
    const visual = anim?.units[unit.id];
    return {
      sprite: unit.sprite,
      side: unit.side,
      x: visual?.x ?? unit.x,
      y: visual?.y ?? unit.y,
      alive: visual?.alive ?? unit.alive,
      hp: visual?.hp ?? unit.hp,
      maxHp: unit.maxHp,
      shaken: unit.shaken,
    };
  });
  const me = selected();
  let path: { x: number; y: number }[] | null = null;
  let blast: { x: number; y: number; r: number } | null = null;
  if (!anim && me && me.alive && me.side === state.activeSide && !handoff) {
    if (pending?.kind === 'move') {
      const found = findPath(state, me, pending.x, pending.y);
      if (found) path = found.steps;
    }
    const mark = strikeMark();
    const item = equippedItem(me);
    if (mark && item && (item.kind === 'rocket' || item.kind === 'grenade')) {
      const preview = previewBlast(state, me.id, mark.x, mark.y, item.kind);
      if (preview.ok) blast = { x: mark.x, y: mark.y, r: WEAPONS[item.kind].blast };
    }
  }
  const sel = me && (anim?.units[me.id]?.alive ?? me.alive) ? { x: anim?.units[me.id]?.x ?? me.x, y: anim?.units[me.id]?.y ?? me.y } : null;
  const tgt = targetId ? state.units.find((unit) => unit.id === targetId) : undefined;
  const tgtPos = tgt ? { x: anim?.units[tgt.id]?.x ?? tgt.x, y: anim?.units[tgt.id]?.y ?? tgt.y } : null;
  return {
    width: state.width,
    height: state.height,
    tiles,
    memory: anim ? anim.memory : state.memory[state.activeSide],
    vis,
    units,
    camera,
    selected: sel,
    target: tgt && (anim?.units[tgt.id]?.alive ?? tgt.alive) ? tgtPos : null,
    path,
    reachable: null,
    blast,
    floats,
    tracers,
    blasts,
    time: now,
    shake,
  };
}

function frame(now: number): void {
  if (moonActive() && screen === 'battle') {
    const { w, h } = fit();
    moonFrame(ctx, w, h, now);
    requestAnimationFrame(frame);
    return;
  }
  const prev = lastNow || now;
  lastNow = now;
  tick(Math.min(48, now - prev), now);
  const { w, h } = fit();
  if (screen === 'battle' && state) {
    const drawn = model(now);
    if (drawn) drawBattle(ctx, w, h, drawn);
  } else drawTitle(ctx, w, h, now);
  requestAnimationFrame(frame);
}

function clampCamera(): void {
  if (!state) return;
  const rect = stage.getBoundingClientRect();
  const viewW = rect.width / camera.tile;
  const viewH = rect.height / camera.tile;
  const maxX = state.width - viewW + 1;
  const maxY = state.height - viewH + 1;
  camera.x = maxX < -1 ? (state.width - viewW) / 2 : Math.min(maxX, Math.max(-1, camera.x));
  camera.y = maxY < -1 ? (state.height - viewH) / 2 : Math.min(maxY, Math.max(-1, camera.y));
}

function centerOn(tx: number, ty: number): void {
  const rect = stage.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  camera.x = tx + 0.5 - rect.width / camera.tile / 2;
  camera.y = ty + 0.5 - rect.height / camera.tile / 2;
  clampCamera();
}

function screenToTile(clientX: number, clientY: number): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const s = camera.tile;
  const ox = Math.round(-camera.x * s);
  const oy = Math.round(-camera.y * s);
  return {
    x: Math.floor((clientX - rect.left - ox) / s),
    y: Math.floor((clientY - rect.top - oy) / s),
  };
}

export function tileToClient(tx: number, ty: number): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const s = camera.tile;
  const ox = Math.round(-camera.x * s);
  const oy = Math.round(-camera.y * s);
  return { x: rect.left + ox + (tx + 0.5) * s, y: rect.top + oy + (ty + 0.5) * s };
}

function ensureSelection(): void {
  if (!state) return;
  const current = selected();
  if (current && current.alive && current.side === state.activeSide) return;
  const pool = living(state, state.activeSide);
  const next = pool.find((unit) => unit.ap > 0) ?? pool[0];
  selectedId = next?.id ?? null;
  targetId = null;
  pending = null;
}

function persist(): void {
  if (!state) return;
  const ok = saveBattle({ v: 1, state, camera, selectedId });
  saveNote = ok ? '' : 'Could not save on this device.';
}

function canOrder(): boolean {
  if (!state || anim || handoff || state.winner) return false;
  if (screen !== 'battle') return false;
  if (state.mode === 'solo' && state.activeSide !== 'lance') return false;
  return true;
}

function act(action: Action): void {
  if (!state || !canOrder()) return;
  const fog: Side = state.mode === 'solo' ? 'lance' : state.activeSide;
  const snap = takeSnap(fog);
  const result = perform(state, action);
  if (!result.ok) {
    playSfx('deny');
    shownLog = result.reason;
    refreshHud();
    return;
  }
  startAnim(snap, result.events, fog, '');
  invalidate();
  persist();
  refreshHud();
}

function confirmEnd(): void {
  if (!state || !canOrder()) return;
  const fog: Side = state.mode === 'solo' ? 'lance' : state.activeSide;
  const snap = takeSnap(fog);
  let events = endTurn(state);
  let banner = '';
  if (state.mode === 'solo' && !state.winner && state.activeSide === 'watch') {
    events = events.concat(runAiTurn(state));
    banner = 'HALCYON WATCH IS MOVING';
  }
  const pass = state.mode === 'hotseat' && !state.winner;
  startAnim(snap, events, fog, banner);
  if (pass) showHandoff();
  invalidate();
  persist();
  refreshHud();
}

function strikeMark(): { x: number; y: number } | null {
  if (!state) return null;
  if (targetId) {
    const unit = unitById(state, targetId);
    if (unit?.alive) return { x: unit.x, y: unit.y };
  }
  if (pending?.kind === 'move') return null;
  const me = selected();
  if (!inspect || (me && inspect.x === me.x && inspect.y === me.y)) return null;
  return inspect;
}

function mayDrawFire(unit: Unit, steps: { x: number; y: number }[]): boolean {
  if (!state?.opportunity) return false;
  const vis = vision();
  for (const foe of living(state)) {
    if (foe.side === unit.side) continue;
    if (!vis[foe.y * state.width + foe.x]) continue;
    const weapon = weaponOf(foe);
    const item = equippedItem(foe);
    if (!weapon?.snap || !item || item.ammo <= 0 || weapon.explosive || foe.ap < weapon.snap) continue;
    for (const step of steps) {
      if (chebyshev(foe.x, foe.y, step.x, step.y) > weapon.range) continue;
      if (!lineBlocked(foe.x, foe.y, step.x, step.y)) return true;
    }
  }
  return false;
}

function lineBlocked(x0: number, y0: number, x1: number, y1: number): boolean {
  if (!state) return true;
  return swapVisual(() => lineOfSight(state!, x0, y0, x1, y1).blocked);
}

function onTap(tx: number, ty: number): void {
  if (!state || !canOrder()) return;
  if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return;
  endArmed = false;
  const vis = vision();
  const visible = !!vis[ty * state.width + tx];
  const occupant = unitAt(state, tx, ty);
  unlockAudio();
  playSfx('ui');
  if (occupant && occupant.side === state.activeSide) {
    selectedId = occupant.id;
    targetId = null;
    pending = null;
    inspect = { x: tx, y: ty };
    refreshHud();
    return;
  }
  if (occupant && occupant.side !== state.activeSide && visible) {
    targetId = occupant.id;
    pending = null;
    inspect = { x: tx, y: ty };
    refreshHud();
    return;
  }
  const me = selected();
  const tile = tileAt(state, tx, ty);
  inspect = { x: tx, y: ty };
  targetId = null;
  if (me && tile?.terrain === 'door' && Math.abs(me.x - tx) + Math.abs(me.y - ty) === 1) {
    if (pending?.kind === 'door' && pending.x === tx && pending.y === ty) {
      act({ type: 'door', id: me.id, x: tx, y: ty });
      pending = null;
      return;
    }
    pending = { kind: 'door', x: tx, y: ty };
    refreshHud();
    return;
  }
  if (!me || !tile || !enterable(tile, false)) {
    pending = null;
    refreshHud();
    return;
  }
  if (pending?.kind === 'move' && pending.x === tx && pending.y === ty) {
    act({ type: 'move', id: me.id, x: tx, y: ty });
    pending = null;
    return;
  }
  pending = { kind: 'move', x: tx, y: ty };
  refreshHud();
}

function zoomAt(next: number, clientX: number, clientY: number): void {
  if (next === camera.tile) return;
  const rect = canvas.getBoundingClientRect();
  const wx = camera.x + (clientX - rect.left) / camera.tile;
  const wy = camera.y + (clientY - rect.top) / camera.tile;
  camera.tile = next;
  camera.x = wx - (clientX - rect.left) / camera.tile;
  camera.y = wy - (clientY - rect.top) / camera.tile;
  clampCamera();
}

function pointerDown(event: PointerEvent): void {
  if (moonActive() && screen === 'battle') {
    moonPointer('down', event);
    return;
  }
  if (screen !== 'battle') return;
  try {
    canvas.setPointerCapture(event.pointerId);
  } catch {
    /* the pointer can already be gone */
  }
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pointers.size === 1) {
    moved = false;
    downX = event.clientX;
    downY = event.clientY;
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    pinchTile = camera.tile;
    pinchLocked = false;
    moved = true;
  }
}

function pointerMove(event: PointerEvent): void {
  if (moonActive() && screen === 'battle') {
    moonPointer('move', event);
    return;
  }
  const prev = pointers.get(event.pointerId);
  if (!prev) return;
  const dx = event.clientX - prev.x;
  const dy = event.clientY - prev.y;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pointers.size === 1) {
    if (Math.hypot(event.clientX - downX, event.clientY - downY) > 8) moved = true;
    if (moved) {
      camera.x -= dx / camera.tile;
      camera.y -= dy / camera.tile;
      clampCamera();
    }
  } else if (pointers.size >= 2 && pinchDist > 0 && !pinchLocked) {
    const [a, b] = [...pointers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const desired = pinchTile * (dist / pinchDist);
    let next = camera.tile;
    if (desired > 40) next = 48;
    else if (desired > 24) next = 32;
    else next = 16;
    if (next !== camera.tile) {
      zoomAt(next, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinchLocked = true;
    }
  }
}

function pointerUp(event: PointerEvent): void {
  if (moonActive() && screen === 'battle') {
    moonPointer('up', event);
    return;
  }
  const was = pointers.size;
  pointers.delete(event.pointerId);
  if (was === 1 && !moved) {
    const tile = screenToTile(event.clientX, event.clientY);
    onTap(tile.x, tile.y);
  }
  if (pointers.size < 2) pinchDist = 0;
}

function buildHud(): void {
  hud.innerHTML = `
    <div id="hud-a" class="row"></div>
    <div id="hud-b" class="row"></div>
    <div id="hud-c" class="row"></div>
    <div id="hud-d" class="row"></div>
    <div id="hud-log"></div>
    <div id="hud-actions">
      <button type="button" data-act="next">NEXT</button>
      <button type="button" data-act="end">END</button>
      <button type="button" data-act="focus">FOCUS</button>
      <button type="button" data-act="sound">SOUND</button>
      <button type="button" data-act="snap">SNAP</button>
      <button type="button" data-act="aim">AIM</button>
      <button type="button" data-act="burst">BURST</button>
      <button type="button" data-act="use">USE</button>
      <button type="button" data-act="pack">PACK</button>
      <button type="button" data-act="info">INFO</button>
      <button type="button" data-act="skip">SKIP</button>
    </div>`;
  hud.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-act]');
    if (!button || button.disabled) return;
    unlockAudio();
    onControl(button.dataset.act || '');
  });
}

function setButton(act: string, label: string, enabled: boolean, armed = false): void {
  const button = hud.querySelector<HTMLButtonElement>(`[data-act="${act}"]`);
  if (!button) return;
  button.textContent = label;
  button.disabled = !enabled;
  button.classList.toggle('armed', armed);
}

function coreLine(): string {
  if (!state || state.coreDestroyed) return 'CORE DOWN';
  const core = findCore(state);
  if (!core) return 'CORE DOWN';
  const tile = tileAt(state, core.x, core.y);
  return tile ? `CORE ${Math.max(0, tile.hp)}/${tile.maxHp}` : 'CORE DOWN';
}

function nearbyItem(): { x: number; y: number } | null {
  const me = selected();
  if (!state || !me) return null;
  const spots = [{ x: me.x, y: me.y }];
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const) {
    spots.push({ x: me.x + dx, y: me.y + dy });
  }
  for (const spot of spots) {
    const tile = tileAt(state, spot.x, spot.y);
    if (tile?.item) return spot;
  }
  return null;
}

function adjacentDoor(): { x: number; y: number } | null {
  const me = selected();
  if (!state || !me) return null;
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    const x = me.x + dx;
    const y = me.y + dy;
    const tile = tileAt(state, x, y);
    if (tile?.terrain === 'door') return { x, y };
  }
  return null;
}

function refreshHud(): void {
  if (!state || screen !== 'battle') return;
  const a = hud.querySelector('#hud-a');
  const b = hud.querySelector('#hud-b');
  const c = hud.querySelector('#hud-c');
  const d = hud.querySelector('#hud-d');
  const log = hud.querySelector('#hud-log');
  if (!a || !b || !c || !d || !log) return;
  const side = state.activeSide;
  const watching = side === 'watch';
  a.innerHTML = `<span>${state.missionName.toUpperCase()}</span><span class="${watching ? 'cyan' : ''}">${state.turn}/${state.turnLimit} ${watching ? 'WATCH' : 'LANCE'}</span>`;
  b.innerHTML = `<span class="strong">${coreLine()}</span><span>${state.opportunity ? 'CROSSFIRE' : 'QUIET GUNS'}</span>`;
  const me = selected();
  const locked = !canOrder();
  if (anim?.banner) {
    c.innerHTML = `<span class="cyan">${anim.banner}</span>`;
    d.innerHTML = `<span>SKIP TO HAND CONTROL BACK</span>`;
  } else if (!me) {
    c.innerHTML = `<span>NO FIGHTER SELECTED</span>`;
    d.innerHTML = `<span></span>`;
  } else {
    const item = equippedItem(me);
    const short: Record<string, string> = {
      pistol: 'PISTOL',
      rifle: 'RIFLE',
      autogun: 'RATTLE',
      rocket: 'TUBE',
      grenade: 'NADE',
      medkit: 'KIT',
    };
    const weapon = item ? short[item.kind] : 'EMPTY';
    const ammo = item ? item.ammo : 0;
    c.innerHTML = `<span class="strong">${me.name.toUpperCase()}</span><span>${me.role.toUpperCase()}${me.shaken ? ' · SHAKEN' : ''}</span>`;
    d.innerHTML = `<span>HP ${Math.max(0, me.hp)}/${me.maxHp} AP ${me.ap}/${me.maxAp} MOR ${me.morale}</span><span>ARM ${me.armour} SKL ${me.skill} ${weapon} ${ammo}</span>`;
  }
  log.textContent = saveNote || shownLog;
  const snap = me && targetId ? previewUnitShot(state, me.id, targetId, 'snap') : null;
  const aim = me && targetId ? previewUnitShot(state, me.id, targetId, 'aimed') : null;
  const burst = me && targetId ? previewUnitShot(state, me.id, targetId, 'auto') : null;
  const item = me ? equippedItem(me) : null;
  const grenade = item?.kind === 'grenade';
  const rocket = item?.kind === 'rocket';
  const mark = strikeMark();
  const thrown = me && grenade && mark ? previewBlast(state, me.id, mark.x, mark.y, 'grenade') : null;
  const rocketed = me && rocket && mark && !targetId ? previewBlast(state, me.id, mark.x, mark.y, 'rocket') : null;
  setButton('next', 'NEXT', !locked);
  setButton('end', endArmed ? 'SURE?' : 'END', !locked, endArmed);
  setButton('focus', 'FOCUS', !!me);
  setButton('sound', settings.mute ? 'MUTED' : 'SOUND', true);
  setButton('snap', snap?.ok ? `SNAP ${snap.chance}` : 'SNAP', !!snap?.ok && !locked);
  const aimOk = !!(aim?.ok || rocketed?.ok);
  const aimLabel = rocketed?.ok ? 'AIM SURE' : aim?.ok ? `AIM ${aim.chance}` : 'AIM';
  setButton('aim', aimLabel, aimOk && !locked);
  if (grenade) setButton('burst', thrown?.ok ? `THROW ${thrown.ap}` : 'THROW', !!thrown?.ok && !locked);
  else setButton('burst', burst?.ok ? `BURST ${burst.chance}` : 'BURST', !!burst?.ok && !locked);
  const door = adjacentDoor();
  const loot = nearbyItem();
  const kit = item?.kind === 'medkit' && me && me.hp < me.maxHp;
  let useLabel = 'USE';
  let useOn = false;
  if (pending?.kind === 'door') {
    useLabel = 'DOOR';
    useOn = true;
  } else if (loot) {
    useLabel = 'TAKE';
    useOn = true;
  } else if (door) {
    useLabel = 'DOOR';
    useOn = true;
  } else if (kit) {
    useLabel = 'HEAL';
    useOn = true;
  }
  setButton('use', useLabel, useOn && !locked);
  setButton('pack', 'PACK', !!me && !locked);
  setButton('info', 'INFO', true);
  setButton('skip', 'SKIP', !!anim);
  const detail = hud.querySelector('#hud-b');
  if (detail && me && !anim?.banner) {
    const extra = describe(me, snap, aim, burst, thrown, rocketed);
    if (extra) detail.innerHTML = `<span class="${extra.warn ? 'warn' : ''}">${extra.text}</span><span>${coreLine()}</span>`;
  }
}

function describe(
  me: Unit,
  snap: ReturnType<typeof previewUnitShot> | null,
  aim: ReturnType<typeof previewUnitShot> | null,
  burst: ReturnType<typeof previewUnitShot> | null,
  thrown: ReturnType<typeof previewBlast> | null,
  rocketed: ReturnType<typeof previewBlast> | null,
): { text: string; warn: boolean } | null {
  if (!state) return null;
  if (pending?.kind === 'door') return { text: 'TAP AGAIN TO WORK THE DOOR · 2 AP', warn: false };
  if (pending?.kind === 'move') {
    const path = findPath(state, me, pending.x, pending.y);
    if (!path || !path.steps.length) return { text: 'NO ROUTE', warn: true };
    const fire = mayDrawFire(me, path.steps);
    if (path.cost > me.ap) return { text: `ROUTE ${path.cost} AP · SHORT`, warn: true };
    return { text: `ROUTE ${path.cost} AP · TAP AGAIN${fire ? ' · MAY DRAW FIRE' : ''}`, warn: fire };
  }
  if (targetId && (snap || aim || burst)) {
    const bits: string[] = [];
    if (snap?.ok) bits.push(`SNAP ${snap.chance}%`);
    if (aim?.ok) bits.push(`AIM ${aim.chance}%`);
    if (burst?.ok) bits.push(`BURST ${burst.chance}%`);
    const cover = Math.max(snap?.cover ?? 0, aim?.cover ?? 0, burst?.cover ?? 0);
    const coverText = cover >= 2 ? ' · DEEP COVER' : cover === 1 ? ' · COVER' : '';
    const friendly = (snap?.friendly ?? 0) + (aim?.friendly ?? 0) + (burst?.friendly ?? 0) > 0;
    if (bits.length) {
      return { text: `${bits.join(' ')}${coverText}${friendly ? ' · ALLIES IN BLAST' : ''}`, warn: friendly };
    }
    const reason = (aim && !aim.ok && aim.reason) || (snap && !snap.ok && snap.reason) || 'NO SHOT';
    return { text: reason, warn: false };
  }
  if (rocketed) {
    return {
      text: rocketed.ok ? `ROCKET SURE · ${rocketed.ap} AP${rocketed.friendly ? ' · ALLIES IN BLAST' : ''}` : rocketed.reason,
      warn: rocketed.friendly > 0,
    };
  }
  if (thrown) {
    return {
      text: thrown.ok ? `LOB SURE · ${thrown.ap} AP${thrown.friendly ? ' · ALLIES IN BLAST' : ''}` : thrown.reason,
      warn: thrown.friendly > 0,
    };
  }
  if (inspect) return { text: seenLabel(inspect.x, inspect.y), warn: false };
  return null;
}

function seenLabel(x: number, y: number): string {
  if (!state) return '';
  const index = y * state.width + x;
  if (vision()[index]) {
    const tile = tileAt(state, x, y);
    return tile ? terrainLabel(tile.terrain, tile.doorOpen) : '';
  }
  const memory = (anim ? anim.memory : state.memory[state.activeSide])[index];
  if (!memory?.seen) return 'UNSEEN';
  return terrainLabel(memory.terrain, memory.doorOpen);
}

function onControl(actName: string): void {
  if (moonActive()) {
    moonControl(actName);
    return;
  }
  if (actName === 'sound') {
    settings.mute = !settings.mute;
    setMuted(settings.mute);
    saveSettings(settings);
    refreshHud();
    return;
  }
  if (actName === 'info') {
    showInfo();
    return;
  }
  if (actName === 'skip') {
    skipAnim();
    return;
  }
  if (actName === 'focus') {
    const me = selected();
    if (!me) return;
    const visual = anim?.units[me.id];
    centerOn(visual?.x ?? me.x, visual?.y ?? me.y);
    return;
  }
  if (!canOrder()) return;
  const me = selected();
  if (actName === 'next') {
    if (!state) return;
    const pool = living(state, state.activeSide);
    const ready = pool.filter((unit) => unit.ap > 0);
    const list = ready.length ? ready : pool;
    if (!list.length) return;
    const index = list.findIndex((unit) => unit.id === selectedId);
    selectedId = list[(index + 1) % list.length].id;
    targetId = null;
    pending = null;
    playSfx('ui');
    refreshHud();
    return;
  }
  if (actName === 'end') {
    if (!endArmed) {
      endArmed = true;
      endAt = performance.now();
      playSfx('ui');
      refreshHud();
      return;
    }
    endArmed = false;
    confirmEnd();
    return;
  }
  if (!me) return;
  if (actName === 'pack') {
    showPack();
    return;
  }
  if (actName === 'snap' || actName === 'aim' || actName === 'burst') {
    fireMode(actName === 'snap' ? 'snap' : actName === 'aim' ? 'aimed' : 'auto');
    return;
  }
  if (actName === 'use') useContext();
}

function fireMode(mode: FireMode): void {
  const me = selected();
  if (!state || !me) return;
  const item = equippedItem(me);
  if (item?.kind === 'grenade' && mode === 'auto') {
    const mark = strikeMark();
    if (!mark) return;
    act({ type: 'throw', id: me.id, x: mark.x, y: mark.y });
    return;
  }
  if (item?.kind === 'rocket' && mode === 'aimed' && !targetId) {
    const mark = strikeMark();
    if (!mark) return;
    act({ type: 'rocket', id: me.id, x: mark.x, y: mark.y });
    return;
  }
  if (targetId) act({ type: 'shoot', id: me.id, targetId, mode });
}

function useContext(): void {
  const me = selected();
  if (!state || !me) return;
  if (pending?.kind === 'door') {
    act({ type: 'door', id: me.id, x: pending.x, y: pending.y });
    pending = null;
    return;
  }
  const loot = nearbyItem();
  if (loot) {
    act({ type: 'pickup', id: me.id, x: loot.x, y: loot.y });
    return;
  }
  const door = adjacentDoor();
  if (door) {
    pending = { kind: 'door', x: door.x, y: door.y };
    playSfx('ui');
    refreshHud();
    return;
  }
  if (equippedItem(me)?.kind === 'medkit') act({ type: 'heal', id: me.id });
}

function showPack(): void {
  const me = selected();
  if (!state || !me) return;
  const rows = me.items
    .map((item, index) => {
      const name = `${WEAPONS[item.kind].name} ${item.ammo}${index === me.equipped ? ' · IN HAND' : ''}`;
      return `<div class="pack-item"><span>${name}</span><button type="button" data-act="equip" data-index="${index}">READY</button><button type="button" data-act="drop" data-index="${index}">DROP</button></div>`;
    })
    .join('');
  const ground: string[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tile = tileAt(state, me.x + dx, me.y + dy);
      if (!tile?.item) continue;
      ground.push(
        `<div class="pack-item"><span>DECK · ${WEAPONS[tile.item.kind].name}</span><button type="button" data-act="take" data-x="${me.x + dx}" data-y="${me.y + dy}">TAKE</button></div>`,
      );
    }
  }
  overlay.innerHTML = `<div class="scrim dim"><div class="sheet">
    <h2>PACK</h2>
    <p>${me.name}. Ready, drop, or take. Ready and drop spend AP. Take spends 2.</p>
    <div class="pack-list">${rows || '<p>Nothing carried.</p>'}${ground.join('')}</div>
    <button type="button" data-act="close" class="primary">CLOSE</button>
  </div></div>`;
}

function showInfo(): void {
  if (!state) return;
  const lines = state.log.slice(-12).map((line) => `<div>${line}</div>`).join('');
  overlay.innerHTML = `<div class="scrim dim"><div class="sheet">
    <h2>INFO</h2>
    <p>Slag the violet core or wipe the Watch. They win if your lance falls or relief arrives on watch ${state.turnLimit}.</p>
    <p>Tap one of yours. Tap a tile to see the route and its AP, then tap again to walk. Tap an enemy, then SNAP, AIM, or BURST. Rockets and grenades strike the marked tile and break bulkheads.</p>
    <p>Craters, conduits, and redweed slow you and spoil aim. Shut doors and rock block shots. USE works a door, grabs nearby gear, or applies a patch kit.</p>
    <div class="row-btns">
      <button type="button" data-act="toggle-opp">CROSSFIRE ${state.opportunity ? 'ON' : 'OFF'}</button>
      <button type="button" data-act="title">TITLE</button>
      <button type="button" data-act="close" class="primary">CLOSE</button>
    </div>
    <div class="log">${lines}</div>
  </div></div>`;
}

function showHandoff(): void {
  if (!state) return;
  handoff = true;
  const name = sideLabel(state.activeSide);
  overlay.innerHTML = `<div class="scrim solid"><div class="sheet">
    <p class="eyebrow">PASS THE PHONE</p>
    <h2>${name}</h2>
    <p>The other side cannot see this screen. When you are ready, the map shows only what your side can see.</p>
    <button type="button" data-act="ready" class="primary">READY</button>
  </div></div>`;
}

function showResult(chime: boolean): void {
  if (!state?.winner) return;
  screen = 'result';
  handoff = false;
  const soloFail = state.mode === 'solo' && state.winner === 'watch';
  const title = state.mode === 'hotseat'
    ? state.winner === 'lance'
      ? 'LANCE TAKES IT'
      : 'WATCH HOLDS'
    : soloFail
      ? 'RAID FAILS'
      : 'RAID SUCCEEDS';
  overlay.innerHTML = `<div class="scrim solid"><div class="sheet">
    <p class="eyebrow">${state.missionName.toUpperCase()}</p>
    <h2>${title}</h2>
    <p>${state.winReason}</p>
    <p>Watch ${state.turn} of ${state.turnLimit}. Lance lost ${state.losses.lance}. Watch lost ${state.losses.watch}. Core ${state.coreDestroyed ? 'slagged' : 'singing'}.</p>
    <button type="button" data-act="rematch" class="primary">REMATCH</button>
    <button type="button" data-act="missions">MISSIONS</button>
    <button type="button" data-act="title">TITLE</button>
  </div></div>`;
  if (chime) playSfx(soloFail ? 'death' : 'fanfare');
}

function showTitle(): void {
  moonStop();
  screen = 'title';
  handoff = false;
  app.classList.remove('in-battle');
  hud.hidden = true;
  const saved = loadBattle() || moonHasSave();
  const continueBtn = saved ? `<button type="button" data-act="continue" class="primary">CONTINUE</button>` : '';
  overlay.innerHTML = `<div class="scrim"><div>
    <p class="eyebrow">KEPLER LANCE</p>
    <h1>STARFALL<span>RAID</span></h1>
    <p class="tag">Eight against a moon.</p>
  </div>
  <div class="menu-card">
    ${continueBtn}
    <button type="button" data-act="solo" class="${saved ? '' : 'primary'}">SOLO RAID</button>
    <button type="button" data-act="hotseat">PASS AND PLAY</button>
    <button type="button" data-act="extra">EXTRA MISSIONS</button>
    <button type="button" data-act="how">HOW TO PLAY</button>
    <div class="row-btns">
      <button type="button" data-act="toggle-opp">CROSSFIRE ${settings.opportunity ? 'ON' : 'OFF'}</button>
      <button type="button" data-act="sound">${settings.mute ? 'MUTED' : 'SOUND'}</button>
    </div>
    <p class="fine">A moonbase raid. Works offline once installed. Add it to your home screen from Safari.</p>
  </div></div>`;
}

function showLevels(): void {
  screen = 'missions';
  app.classList.remove('in-battle');
  hud.hidden = true;
  const keys = [1, 2, 3, 4, 5, 6, 7, 8]
    .map((level) => `<button type="button" data-act="moon-go" data-id="${level}" class="${level === 8 ? 'primary' : ''}">${level}</button>`)
    .join('');
  overlay.innerHTML = `<div class="scrim"><div class="menu-card">
    <p class="eyebrow">${modePick === 'solo' ? 'SOLO' : 'PASS AND PLAY'}</p>
    <h2 style="margin:0;color:var(--gold)">GARRISON</h2>
    <p>The moonbase is the raid. Pick how many defenders are awake. 8 is the full base.</p>
    <div class="row-btns">${keys}</div>
    <button type="button" data-act="title">BACK</button>
  </div></div>`;
}

function showHow(): void {
  screen = 'missions';
  app.classList.remove('in-battle');
  hud.hidden = true;
  overlay.innerHTML = `<div class="scrim"><div class="sheet">
    <p class="eyebrow">HOW TO PLAY</p>
    <h2>MOONBASE</h2>
    <p>Tap one of your squad. Tap a tile to see the path and its action cost, then tap that tile again to walk.</p>
    <p>TAP an enemy or a door, then SNAP or AIM. OPP watches a tile and fires if someone steps on it. PACK changes what you hold. A beam rifle loads from a charge pack. Only a torch cuts the yellow security doors and the airlocks.</p>
    <p>Hold a finger on a tile for the full readout. Drag to pan. Pinch to zoom. END TURN, then confirm.</p>
    <p>Slag the flashing core. Losing every raider loses the raid. Clearing the garrison does not.</p>
    <button type="button" data-act="title">BACK</button>
  </div></div>`;
}

function showMissions(): void {
  screen = 'missions';
  app.classList.remove('in-battle');
  hud.hidden = true;
  const cards = MISSIONS.map(
    (mission) => `<button type="button" class="choice" data-act="pick" data-id="${mission.id}">
      <em>${mission.difficulty.toUpperCase()}</em>
      <b>${mission.name}</b>
      <span>${mission.hook}</span>
    </button>`,
  ).join('');
  overlay.innerHTML = `<div class="scrim"><div class="menu-card">
    <p class="eyebrow">${modePick === 'solo' ? 'SOLO' : 'PASS AND PLAY'}</p>
    <h2 style="margin:0;color:var(--gold)">CHOOSE A RAID</h2>
    <div class="choices">${cards}</div>
    <p class="fine">A new raid replaces the saved battle.</p>
    <button type="button" data-act="title">BACK</button>
  </div></div>`;
}

function showBriefing(): void {
  screen = 'briefing';
  const mission = missionById(missionPick);
  overlay.innerHTML = `<div class="scrim"><div class="sheet">
    <p class="eyebrow">${mission.difficulty.toUpperCase()} · ${mission.turnLimit} WATCHES</p>
    <h2>${mission.name.toUpperCase()}</h2>
    <p>${mission.briefing}</p>
    <p>Eight of the Kepler Lance. The Halcyon Watch holds the core. You win by slagging that machine or silencing every defender.</p>
    <button type="button" data-act="deploy" class="primary">DEPLOY</button>
    <button type="button" data-act="missions">BACK</button>
  </div></div>`;
}

function beginBattle(next: GameState, restored: boolean): void {
  state = next;
  screen = 'battle';
  handoff = false;
  anim = null;
  pending = null;
  targetId = null;
  inspect = null;
  floats = [];
  tracers = [];
  blasts = [];
  app.classList.add('in-battle');
  hud.hidden = false;
  overlay.innerHTML = '';
  shownLog = state.log[state.log.length - 1] ?? '';
  if (restored) {
    ensureSelection();
  } else {
    selectedId = living(state, 'lance').find((unit) => unit.name === 'Pell Maro')?.id ?? living(state, 'lance')[0]?.id ?? null;
  }
  invalidate();
  requestAnimationFrame(() => {
    if (!restored) {
      const me = selected();
      if (me) centerOn(me.x, me.y);
    }
    clampCamera();
    refreshHud();
  });
  if (state.winner) showResult(true);
  else persist();
}

function startMission(): void {
  const next = createBattle(missionPick, modePick, settings.opportunity, seedFromUrl());
  beginBattle(next, false);
}

function resume(): void {
  const saved = loadBattle();
  if (!saved) {
    showTitle();
    return;
  }
  camera = saved.camera;
  selectedId = saved.selectedId;
  modePick = saved.state.mode;
  beginBattle(saved.state, true);
  if (!saved.state.winner && saved.state.mode === 'hotseat') showHandoff();
}

function onOverlayClick(event: MouseEvent): void {
  const button = (event.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!button) return;
  unlockAudio();
  const actName = button.dataset.act || '';
  if (actName === 'sound') {
    settings.mute = !settings.mute;
    setMuted(settings.mute);
    saveSettings(settings);
    playSfx('ui');
    if (screen === 'title') showTitle();
    return;
  }
  if (actName === 'toggle-opp') {
    if (state && screen === 'battle') {
      state.opportunity = !state.opportunity;
      settings.opportunity = state.opportunity;
      saveSettings(settings);
      persist();
      playSfx('ui');
      showInfo();
      return;
    }
    settings.opportunity = !settings.opportunity;
    saveSettings(settings);
    playSfx('ui');
    showTitle();
    return;
  }
  if (moonActive() && moonOverlay(actName, button)) return;
  if (actName === 'solo' || actName === 'hotseat') {
    modePick = actName === 'solo' ? 'solo' : 'hotseat';
    playSfx('ui');
    showLevels();
    return;
  }
  if (actName === 'extra') {
    playSfx('ui');
    showMissions();
    return;
  }
  if (actName === 'how') {
    playSfx('ui');
    showHow();
    return;
  }
  if (actName === 'moon-go') {
    playSfx('ui');
    screen = 'battle';
    moonStart(modePick, Number(button.dataset.id || 8), seedFromUrl());
    return;
  }
  if (actName === 'continue') {
    playSfx('ui');
    if (moonHasSave() && moonResume()) {
      screen = 'battle';
      return;
    }
    resume();
    return;
  }
  if (actName === 'pick') {
    missionPick = button.dataset.id || 'scar';
    playSfx('ui');
    showBriefing();
    return;
  }
  if (actName === 'missions') {
    playSfx('ui');
    showMissions();
    return;
  }
  if (actName === 'deploy') {
    playSfx('ui');
    startMission();
    return;
  }
  if (actName === 'title') {
    playSfx('ui');
    if (screen === 'result') clearBattle();
    showTitle();
    return;
  }
  if (actName === 'rematch') {
    playSfx('ui');
    if (state) {
      missionPick = state.missionId;
      modePick = state.mode;
    }
    startMission();
    return;
  }
  if (actName === 'ready') {
    handoff = false;
    overlay.innerHTML = '';
    if (anim) finishAnim();
    ensureSelection();
    const me = selected();
    if (me) centerOn(me.x, me.y);
    playSfx('turn');
    refreshHud();
    return;
  }
  if (actName === 'close') {
    overlay.innerHTML = '';
    refreshHud();
    return;
  }
  if (actName === 'equip') {
    const index = Number(button.dataset.index);
    const me = selected();
    if (me) act({ type: 'equip', id: me.id, index });
    if (!anim) showPack();
    else overlay.innerHTML = '';
    return;
  }
  if (actName === 'drop') {
    const index = Number(button.dataset.index);
    const me = selected();
    if (me) act({ type: 'drop', id: me.id, index });
    if (!anim) showPack();
    else overlay.innerHTML = '';
    return;
  }
  if (actName === 'take') {
    const me = selected();
    if (me) act({ type: 'pickup', id: me.id, x: Number(button.dataset.x), y: Number(button.dataset.y) });
    if (!anim) showPack();
    else overlay.innerHTML = '';
    return;
  }
}

function onKey(event: KeyboardEvent): void {
  if (moonActive() && screen === 'battle' && moonKey(event.key)) return;
  if (event.key === 'Escape') {
    if (!handoff) overlay.innerHTML = '';
    return;
  }
  if (screen !== 'battle') return;
  if (event.key === '+' || event.key === '=') zoomAt(camera.tile === 16 ? 32 : 48, window.innerWidth / 2, window.innerHeight / 2);
  if (event.key === '-' || event.key === '_') zoomAt(camera.tile === 48 ? 32 : 16, window.innerWidth / 2, window.innerHeight / 2);
  const pan = camera.tile >= 32 ? 2 : 3;
  if (event.key === 'ArrowLeft') camera.x -= pan;
  if (event.key === 'ArrowRight') camera.x += pan;
  if (event.key === 'ArrowUp') camera.y -= pan;
  if (event.key === 'ArrowDown') camera.y += pan;
  clampCamera();
  if (event.key === 'n') onControl('next');
  if (event.key === 'f') onControl('focus');
  if (event.key === 'e') onControl('end');
  if (event.key === '1') onControl('snap');
  if (event.key === '2') onControl('aim');
  if (event.key === '3') onControl('burst');
  if (event.key === 'u') onControl('use');
  if (event.key === 'i') onControl('info');
  if (event.key === 'm') onControl('sound');
}

export function boot(): void {
  setMuted(settings.mute);
  buildHud();
  overlay.addEventListener('click', onOverlayClick);
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('pointercancel', pointerUp);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      if (moonActive()) {
        moonWheel(event.deltaY, event.clientX, event.clientY);
        return;
      }
      zoomAt(event.deltaY > 0 ? (camera.tile === 48 ? 32 : 16) : camera.tile === 16 ? 32 : 48, event.clientX, event.clientY);
    },
    { passive: false },
  );
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', () => clampCamera());
  const api = {
    get state() {
      return state;
    },
    get screen() {
      return screen;
    },
    get animating() {
      return anim !== null;
    },
    get handoff() {
      return handoff;
    },
    get camera() {
      return { x: camera.x, y: camera.y, tile: camera.tile };
    },
    tileToClient,
  };
  (window as unknown as { __starfall: typeof api }).__starfall = api;
  showTitle();
  requestAnimationFrame(frame);
}

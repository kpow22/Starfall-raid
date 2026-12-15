import { playSfx, setMuted, unlockAudio } from '../audio';
import { MAP_H, MAP_W } from './data';
import { drawMoon } from './draw';
import {
  aiAct,
  createMoon,
  dropItem,
  endTurn,
  equip,
  findPath,
  fireAt,
  held,
  heldGear,
  itemName,
  living,
  loadWeapon,
  moveUnit,
  pickup,
  setOpp,
  shotCost,
  tileLabel,
  unitAt,
  unitById,
  useProbe,
  type MoonMode,
  type MoonState,
  type MoonUnit,
  type ShotKind,
} from './rules';

const SAVE = 'starfall-moon-v1';
const ZOOMS = [8, 12, 16, 24];

interface Cam {
  x: number;
  y: number;
  tile: number;
}

let moon: MoonState | null = null;
let cam: Cam = { x: 18, y: 8, tile: 12 };
let selectedId: string | null = null;
let pending: { x: number; y: number } | null = null;
let aim: { x: number; y: number } | null = null;
let endArmed = false;
let ai = false;
let lastAi = 0;
const pointers = new Map<number, { x: number; y: number }>();
let pinchDist = 0;
let pinchTile = 12;
let pinchLocked = false;
let moved = false;
let downX = 0;
let downY = 0;
let holdTimer = 0;
let banner = '';

const hud = () => document.getElementById('hud') as HTMLElement;
const overlay = () => document.getElementById('overlay') as HTMLElement;
const stage = () => document.getElementById('stage') as HTMLElement;
const app = () => document.getElementById('app') as HTMLElement;

export function moonActive(): boolean {
  return moon !== null;
}

export function moonHasSave(): boolean {
  return localStorage.getItem(SAVE) !== null;
}

function publish(): void {
  const host = window as unknown as { __starfall?: Record<string, unknown> };
  const api = host.__starfall ?? {};
  api.moon = moon;
  if (!Object.hasOwn(api, 'view')) {
    Object.defineProperty(api, 'view', {
      configurable: true,
      enumerable: true,
      get() {
        return { x: cam.x, y: cam.y, tile: cam.tile, busy: ai };
      },
    });
  }
  api.tileToClient = (tx: number, ty: number) => {
    const rect = stage().getBoundingClientRect();
    return { x: rect.left + (tx - cam.x + 0.5) * cam.tile, y: rect.top + (ty - cam.y + 0.5) * cam.tile };
  };
  host.__starfall = api;
}

function persist(): void {
  if (!moon) return;
  localStorage.setItem(SAVE, JSON.stringify({ moon, cam, selectedId }));
}

export function moonStop(): void {
  moon = null;
  ai = false;
  publish();
}

export function moonStart(mode: MoonMode, level: number, seed?: number): void {
  moon = createMoon(level, mode, seed ?? ((Date.now() & 0xffff) || 1));
  selectedId = living(moon, 0)[0]?.id ?? null;
  pending = null;
  aim = null;
  endArmed = false;
  ai = false;
  banner = '';
  cam = { x: 10, y: 6, tile: 12 };
  const me = selected();
  if (me) center(me.x, me.y);
  app().classList.add('in-battle');
  hud().hidden = false;
  overlay().innerHTML = '';
  publish();
  refresh();
  persist();
}

export function moonResume(): boolean {
  const raw = localStorage.getItem(SAVE);
  if (!raw) return false;
  try {
    const saved = JSON.parse(raw) as { moon: MoonState; cam: Cam; selectedId: string | null };
    if (saved.moon?.v !== 2) return false;
    moon = saved.moon;
    cam = saved.cam ?? cam;
    selectedId = saved.selectedId;
    app().classList.add('in-battle');
    hud().hidden = false;
    overlay().innerHTML = '';
    publish();
    refresh();
    return true;
  } catch {
    return false;
  }
}

function selected(): MoonUnit | null {
  if (!moon || !selectedId) return null;
  return unitById(moon, selectedId) ?? null;
}

function center(tx: number, ty: number): void {
  const rect = stage().getBoundingClientRect();
  cam.x = tx + 0.5 - rect.width / cam.tile / 2;
  cam.y = ty + 0.5 - rect.height / cam.tile / 2;
  clamp();
}

function clamp(): void {
  const rect = stage().getBoundingClientRect();
  const viewW = rect.width / cam.tile;
  const viewH = rect.height / cam.tile;
  cam.x = Math.min(MAP_W - 2, Math.max(-1, cam.x));
  cam.y = Math.min(MAP_H - 2, Math.max(-1, cam.y));
  if (viewW > MAP_W) cam.x = (MAP_W - viewW) / 2;
  if (viewH > MAP_H) cam.y = (MAP_H - viewH) / 2;
}

function tileFrom(clientX: number, clientY: number): { x: number; y: number } {
  const rect = stage().getBoundingClientRect();
  return {
    x: Math.floor((clientX - rect.left) / cam.tile + cam.x),
    y: Math.floor((clientY - rect.top) / cam.tile + cam.y),
  };
}

function btn(act: string, label: string, enabled: boolean, armed = false): void {
  const button = hud().querySelector<HTMLButtonElement>(`[data-act="${act}"]`);
  if (!button) return;
  button.textContent = label;
  button.disabled = !enabled;
  button.classList.toggle('armed', armed);
}

function refresh(): void {
  if (!moon) return;
  const me = selected();
  const side = moon.active === 0 ? 'RAIDERS' : 'GARRISON';
  const a = document.getElementById('hud-a');
  const b = document.getElementById('hud-b');
  const c = document.getElementById('hud-c');
  const d = document.getElementById('hud-d');
  const log = document.getElementById('hud-log');
  if (a) a.innerHTML = `<span class="strong">MOONBASE</span><span>${side}</span><span class="cyan">TURN ${moon.turn}</span>`;
  const ground = me ? moon.ground.find((item) => item.x === me.x && item.y === me.y && item.pickup) : null;
  if (b) {
    b.innerHTML = `<span>MAP ${me ? tileLabel(moon, me.x, me.y) : '—'}</span><span>OBJECT ${ground ? itemName(ground.code) : '—'}</span>`;
  }
  if (c) {
    c.innerHTML = me
      ? `<span class="strong">${me.name}</span><span>ACTION ${me.ap}/${me.maxAp}</span><span>CONST ${me.hp}/${me.maxHp}</span>`
      : '<span>Tap a unit</span>';
  }
  const gear = me ? held(me) : null;
  if (d) {
    d.innerHTML = me
      ? `<span>IN USE ${gear ? itemName(gear.code) : 'FISTS'}${gear && gear.ammo < 200 ? ` ${gear.ammo}` : ''}</span><span>MORALE ${me.morale}</span><span>STAMINA ${me.stamina}</span>`
      : '<span></span>';
  }
  if (log) log.textContent = banner || moon.log[moon.log.length - 1] || '';
  const mine = !!me && me.alive && me.side === moon.active && !ai && !moon.winner;
  const costSnap = me ? shotCost(me, 'snap') : null;
  const costAim = me ? shotCost(me, 'aim') : null;
  btn('next', 'NEXT', !ai && !moon.winner);
  btn('end', endArmed ? 'SURE?' : 'END', !ai && !moon.winner, endArmed);
  btn('focus', 'FOCUS', !!me);
  btn('sound', 'SOUND', true);
  btn('snap', costSnap ? `SNAP ${costSnap}` : 'SNAP', !!(mine && aim && costSnap !== null && me && me.ap >= costSnap));
  btn('aim', costAim ? `AIM ${costAim}` : 'AIM', !!(mine && aim && costAim !== null && me && me.ap >= costAim));
  btn('burst', 'OPP', !!(mine && aim && costSnap !== null));
  btn('use', 'PICK', !!(mine && ground));
  btn('pack', 'PACK', !!mine);
  btn('info', 'INFO', !!me);
  btn('skip', 'SKIP', ai);
}

function showSheet(html: string): void {
  overlay().innerHTML = `<div class="scrim dim"><div class="sheet">${html}<button type="button" data-act="close">CLOSE</button></div></div>`;
}

function infoFor(x: number, y: number): void {
  if (!moon) return;
  const unit = unitAt(moon, x, y);
  const label = tileLabel(moon, x, y);
  const ground = moon.ground.find((item) => item.x === x && item.y === y);
  if (unit) {
    showSheet(`<p class="eyebrow">UNIT</p><h2>${unit.name}</h2>
      <p>Morale ${unit.morale}. Stamina ${unit.stamina}/${unit.maxStamina}. Constitution ${unit.hp}/${unit.maxHp}. Armour ${unit.armour}.</p>
      <p>Action ${unit.ap}/${unit.maxAp}. Weapon skill ${unit.skill}. ${unit.hp < unit.wound ? 'Wounded. ' : ''}${held(unit) ? `Holding ${itemName(held(unit)!.code)}.` : 'Fists.'}</p>
      <p>${label}.</p>`);
    return;
  }
  showSheet(`<p class="eyebrow">MAP</p><h2>${label}</h2><p>${ground ? itemName(ground.code) : 'Empty ground.'} ${x},${y}.</p>`);
}

function packSheet(): void {
  const me = selected();
  if (!moon || !me) return;
  const rows = me.items.map((item, index) => `<div class="pack-item"><span>${index === me.hand ? '► ' : ''}${itemName(item.code)}${item.ammo && item.ammo < 200 ? ` ${item.ammo}` : ''}</span>
    <button type="button" data-act="equip" data-index="${index}">USE</button>
    <button type="button" data-act="drop" data-index="${index}">DROP</button></div>`).join('');
  showSheet(`<p class="eyebrow">PACK</p><h2>${me.name}</h2><div class="pack-list">${rows || '<p>Nothing carried.</p>'}</div>
    <button type="button" data-act="load">LOAD</button>`);
}

function result(): void {
  if (!moon || moon.winner === null) return;
  const win = moon.winner === 0;
  showSheet(`<p class="eyebrow">MOONBASE</p><h2>${win ? 'CORE DOWN' : 'SQUAD LOST'}</h2><p>${moon.reason}</p>
    <button type="button" data-act="moon-rematch" class="primary">REMATCH</button>
    <button type="button" data-act="title">TITLE</button>`);
  playSfx(win ? 'fanfare' : 'death');
}

function handoff(): void {
  if (!moon) return;
  const name = moon.active === 0 ? 'RAIDERS' : 'GARRISON';
  overlay().innerHTML = `<div class="scrim solid"><div class="sheet"><p class="eyebrow">PASS THE PHONE</p><h2>${name}</h2>
    <p>The other side cannot see this screen.</p><button type="button" data-act="ready" class="primary">READY</button></div></div>`;
}

function onTap(x: number, y: number): void {
  if (!moon || moon.winner || ai) return;
  const me = selected();
  const hit = unitAt(moon, x, y);
  if (hit && hit.side === moon.active && hit.alive) {
    selectedId = hit.id;
    pending = null;
    aim = null;
    endArmed = false;
    playSfx('ui');
    refresh();
    return;
  }
  if (!me || me.side !== moon.active) {
    infoFor(x, y);
    return;
  }
  if (hit && hit.side !== me.side) {
    aim = { x, y };
    pending = null;
    const gear = heldGear(me);
    const dist = Math.max(Math.abs(me.x - x), Math.abs(me.y - y));
    const snap = shotCost(me, 'snap');
    banner = dist <= gear.range && snap !== null ? `${hit.name}, snap ${snap} AP.` : 'Too far to fire.';
    playSfx('ui');
    refresh();
    return;
  }
  const blocked = tileLabel(moon, x, y);
  const hard = moon.tileHp[y * MAP_W + x] > 0 && moon.map[y * MAP_W + x] !== 0;
  if (hard && Math.max(Math.abs(me.x - x), Math.abs(me.y - y)) <= heldGear(me).range) {
    aim = { x, y };
    pending = null;
    banner = `${blocked}. Fire or cut it.`;
    playSfx('ui');
    refresh();
    return;
  }
  if (pending && pending.x === x && pending.y === y) {
    const ok = moveUnit(moon, me, x, y);
    pending = null;
    aim = null;
    banner = '';
    playSfx(ok ? 'move' : 'deny');
    if (moon.winner) result();
    refresh();
    persist();
    return;
  }
  const path = findPath(moon, me, x, y);
  if (!path) {
    banner = 'No route.';
    pending = null;
    playSfx('deny');
    refresh();
    return;
  }
  pending = { x, y };
  aim = null;
  banner = path.cost <= me.ap ? `Route ${path.cost} AP. Tap again.` : `Route ${path.cost} AP. Too far.`;
  playSfx('ui');
  refresh();
}

export function moonPointer(kind: 'down' | 'move' | 'up', event: PointerEvent): void {
  if (!moon) return;
  if (kind === 'down') {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      moved = false;
      downX = event.clientX;
      downY = event.clientY;
      window.clearTimeout(holdTimer);
      const tile = tileFrom(event.clientX, event.clientY);
      holdTimer = window.setTimeout(() => {
        if (!moved && pointers.size === 1) {
          moved = true;
          infoFor(tile.x, tile.y);
          playSfx('ui');
        }
      }, 460);
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      pinchTile = cam.tile;
      pinchLocked = false;
      moved = true;
    }
    return;
  }
  if (kind === 'move') {
    const prev = pointers.get(event.pointerId);
    if (!prev) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      const dx = event.clientX - prev.x;
      const dy = event.clientY - prev.y;
      if (Math.hypot(event.clientX - downX, event.clientY - downY) > 8) moved = true;
      if (moved) {
        cam.x -= dx / cam.tile;
        cam.y -= dy / cam.tile;
        clamp();
      }
    } else if (pointers.size >= 2 && pinchDist > 0 && !pinchLocked) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const desired = pinchTile * (dist / pinchDist);
      const next = ZOOMS.find((zoom) => desired < zoom + 2) ?? 24;
      if (next !== cam.tile) {
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        const before = tileFrom(midX, midY);
        cam.tile = next;
        const rect = stage().getBoundingClientRect();
        cam.x = before.x + 0.5 - (midX - rect.left) / cam.tile;
        cam.y = before.y + 0.5 - (midY - rect.top) / cam.tile;
        pinchLocked = true;
        clamp();
      }
    }
    return;
  }
  window.clearTimeout(holdTimer);
  const was = pointers.size;
  pointers.delete(event.pointerId);
  if (was === 1 && !moved) onTap(tileFrom(event.clientX, event.clientY).x, tileFrom(event.clientX, event.clientY).y);
  if (pointers.size < 2) pinchDist = 0;
}

function shoot(kind: ShotKind): void {
  const me = selected();
  if (!moon || !me || !aim) return;
  const ok = fireAt(moon, me, aim.x, aim.y, kind);
  playSfx(ok ? 'laser' : 'deny');
  banner = '';
  if (moon.winner) result();
  refresh();
  persist();
}

export function moonControl(act: string): void {
  if (!moon) return;
  unlockAudio();
  const me = selected();
  if (act === 'sound') {
    const muted = document.body.dataset.muted === '1';
    document.body.dataset.muted = muted ? '0' : '1';
    setMuted(!muted);
    playSfx('ui');
    return;
  }
  if (act === 'skip' && ai) {
    while (ai && moon && !moon.winner && moon.active === 1) {
      const unit = living(moon, 1).filter((entry) => entry.ap > 0)[0];
      if (!unit || !aiAct(moon, unit)) {
        if (unit) unit.ap = 0;
        if (!living(moon, 1).some((entry) => entry.ap > 0)) break;
      }
    }
    finishAi();
    return;
  }
  if (ai || moon.winner) return;
  if (act === 'next') {
    const list = living(moon, moon.active).filter((unit) => unit.ap > 0);
    const index = list.findIndex((unit) => unit.id === selectedId);
    const next = list[(index + 1) % Math.max(1, list.length)];
    if (next) {
      selectedId = next.id;
      center(next.x, next.y);
    }
    pending = null;
    aim = null;
    playSfx('ui');
    refresh();
    return;
  }
  if (act === 'focus' && me) {
    center(me.x, me.y);
    return;
  }
  if (act === 'end') {
    if (!endArmed) {
      endArmed = true;
      playSfx('ui');
      refresh();
      return;
    }
    endArmed = false;
    pending = null;
    aim = null;
    endTurn(moon);
    playSfx('turn');
    if (moon.mode === 'solo' && moon.active === 1 && !moon.winner) {
      ai = true;
      banner = 'GARRISON IS MOVING';
      lastAi = 0;
    } else if (moon.mode === 'hotseat' && !moon.winner) {
      selectedId = living(moon, moon.active)[0]?.id ?? null;
      handoff();
    }
    refresh();
    persist();
    return;
  }
  if (!me || me.side !== moon.active) return;
  if (act === 'snap') shoot('snap');
  if (act === 'aim') shoot('aim');
  if (act === 'burst' && aim) {
    setOpp(moon, me, aim.x, aim.y);
    playSfx('ui');
    refresh();
    persist();
  }
  if (act === 'use') {
    pickup(moon, me);
    playSfx('pickup');
    refresh();
    persist();
  }
  if (act === 'pack') packSheet();
  if (act === 'info') infoFor(me.x, me.y);
}

function finishAi(): void {
  if (!moon) return;
  ai = false;
  banner = '';
  if (!moon.winner && moon.active === 1) endTurn(moon);
  selectedId = living(moon, 0).find((unit) => unit.ap > 0)?.id ?? living(moon, 0)[0]?.id ?? null;
  const me = selected();
  if (me) center(me.x, me.y);
  if (moon.winner) result();
  refresh();
  persist();
}

export function moonFrame(ctx: CanvasRenderingContext2D, w: number, h: number, now: number): void {
  if (!moon) return;
  if (ai && moon.active === 1 && !moon.winner && now - lastAi > 90) {
    lastAi = now;
    const unit = living(moon, 1).filter((entry) => entry.ap > 0).sort((a, b) => b.ap - a.ap)[0];
    if (!unit) finishAi();
    else if (!aiAct(moon, unit)) {
      unit.ap = 0;
      if (!living(moon, 1).some((entry) => entry.ap > 0)) finishAi();
    }
    refresh();
  }
  const me = selected();
  const path = me && pending && moon ? findPath(moon, me, pending.x, pending.y) : null;
  drawMoon(ctx, w, h, moon, {
    x: cam.x,
    y: cam.y,
    tile: cam.tile,
    time: now,
    selected: selectedId,
    path: path?.cells ?? null,
    aim,
  });
}

export function moonOverlay(act: string, button: HTMLElement): boolean {
  if (!moon && act !== 'moon-go' && act !== 'how' && act !== 'level') return false;
  if (act === 'close') {
    overlay().innerHTML = '';
    refresh();
    return true;
  }
  if (act === 'ready') {
    overlay().innerHTML = '';
    const me = selected();
    if (me) center(me.x, me.y);
    refresh();
    return true;
  }
  if (act === 'equip' || act === 'drop' || act === 'load') {
    const me = selected();
    if (moon && me) {
      if (act === 'equip') equip(moon, me, Number(button.dataset.index));
      if (act === 'drop') dropItem(moon, me, Number(button.dataset.index));
      if (act === 'load') loadWeapon(moon, me);
      const foe = unitAt(moon, me.x, me.y + 1) ?? unitAt(moon, me.x + 1, me.y);
      if (held(me)?.code === 0xa4 && foe && me.ap >= 4) useProbe(moon, me, foe);
      playSfx('ui');
      packSheet();
      persist();
    }
    return true;
  }
  if (act === 'moon-rematch' && moon) {
    moonStart(moon.mode, moon.level, (moon.rng ^ 0x9e3779b9) >>> 0);
    return true;
  }
  return false;
}

export function moonKey(key: string): boolean {
  if (!moon) return false;
  if (key === 'Escape') {
    overlay().innerHTML = '';
    return true;
  }
  if (key === '+' || key === '=') cam.tile = ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(cam.tile) + 1)] ?? 16;
  if (key === '-' || key === '_') cam.tile = ZOOMS[Math.max(0, ZOOMS.indexOf(cam.tile) - 1)] ?? 8;
  const pan = cam.tile >= 16 ? 2 : 4;
  if (key === 'ArrowLeft') cam.x -= pan;
  if (key === 'ArrowRight') cam.x += pan;
  if (key === 'ArrowUp') cam.y -= pan;
  if (key === 'ArrowDown') cam.y += pan;
  clamp();
  if (key === 'n') moonControl('next');
  if (key === 'e') moonControl('end');
  if (key === '1') moonControl('snap');
  if (key === '2') moonControl('aim');
  return true;
}

export function moonWheel(deltaY: number, clientX: number, clientY: number): void {
  const next = deltaY > 0
    ? ZOOMS[Math.max(0, ZOOMS.indexOf(cam.tile) - 1)] ?? 8
    : ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(cam.tile) + 1)] ?? 24;
  const before = tileFrom(clientX, clientY);
  cam.tile = next;
  const rect = stage().getBoundingClientRect();
  cam.x = before.x + 0.5 - (clientX - rect.left) / cam.tile;
  cam.y = before.y + 0.5 - (clientY - rect.top) / cam.tile;
  clamp();
}

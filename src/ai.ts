import { WEAPONS } from './content';
import {
  blastFriendlyCount,
  chebyshev,
  computeVisibility,
  endTurn,
  equippedItem,
  findCore,
  findPath,
  hitChance,
  lineOfSight,
  living,
  NEIGHBORS,
  nextFloat,
  noteContacts,
  perform,
  reachCosts,
  tileAt,
  weaponOf,
  type PathOpts,
  type PathResult,
} from './sim';
import type { Action, FireMode, GameEvent, GameState, Item, Unit, WeaponDef } from './types';

function usable(item: Item): boolean {
  if (item.ammo <= 0 || item.kind === 'medkit') return false;
  const w = WEAPONS[item.kind];
  return w.snap != null || w.aimed != null || w.auto != null || w.throwAp != null;
}

function teamFoes(state: GameState, unit: Unit): Unit[] {
  const vis = computeVisibility(state, unit.side);
  const w = state.width;
  return living(state).filter((u) => u.side !== unit.side && vis[u.y * w + u.x]);
}

function personalFoes(state: GameState, unit: Unit, foes: Unit[]): Unit[] {
  return foes.filter((foe) => !lineOfSight(state, unit.x, unit.y, foe.x, foe.y).blocked);
}

function coreInBlast(state: GameState, x: number, y: number, radius: number): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const tile = tileAt(state, x + dx, y + dy);
      if (tile && tile.terrain === 'core' && tile.hp > 0) return true;
    }
  }
  return false;
}

function modeList(weapon: WeaponDef): FireMode[] {
  const modes: FireMode[] = [];
  if (weapon.auto != null) modes.push('auto');
  if (weapon.snap != null) modes.push('snap');
  if (weapon.aimed != null) modes.push('aimed');
  return modes;
}

function costOf(weapon: WeaponDef, mode: FireMode): number | null {
  if (mode === 'snap') return weapon.snap;
  if (mode === 'aimed') return weapon.aimed;
  return weapon.auto;
}

function pickShot(state: GameState, unit: Unit, foes: Unit[], minChance: number): Action | null {
  const item = equippedItem(unit);
  const weapon = item ? WEAPONS[item.kind] : null;
  if (!item || !weapon) return null;
  if (weapon.kind === 'grenade' || weapon.kind === 'medkit' || item.ammo <= 0) return null;
  let best: { score: number; action: Action } | null = null;
  for (const foe of foes) {
    const dist = chebyshev(unit.x, unit.y, foe.x, foe.y);
    if (dist < 1 || dist > weapon.range) continue;
    const los = lineOfSight(state, unit.x, unit.y, foe.x, foe.y);
    if (los.blocked) continue;
    for (const mode of modeList(weapon)) {
      const cost = costOf(weapon, mode);
      if (cost == null || unit.ap < cost) continue;
      const shots = mode === 'auto' ? Math.min(weapon.autoShots, item.ammo) : 1;
      if (shots <= 0) continue;
      const chance = hitChance(unit, weapon, mode, dist, los.cover, foe);
      if (chance < minChance) continue;
      if (weapon.explosive && blastFriendlyCount(state, foe.x, foe.y, weapon.blast, unit.side) > 0) continue;
      if (weapon.explosive && unit.side === 'watch' && coreInBlast(state, foe.x, foe.y, weapon.blast)) continue;
      let score = (chance / 100) * weapon.damage * shots;
      if (foe.hp <= weapon.damage * shots) score += 2.2;
      if (foe.items.some((it) => it.kind === 'rocket' && it.ammo > 0)) score += 1.6;
      if (mode === 'snap' && chance >= 50) score += 0.45;
      if (mode === 'auto' && dist <= 3) score += 0.8;
      if (!best || score > best.score) {
        best = {
          score,
          action: { type: 'shoot', id: unit.id, targetId: foe.id, mode },
        };
      }
    }
  }
  if (!best || best.score < 1) return null;
  return best.action;
}

function bestGrenade(state: GameState, unit: Unit, foes: Unit[]): { x: number; y: number } | null {
  const weapon = WEAPONS.grenade;
  let best: { x: number; y: number; score: number } | null = null;
  for (const foe of foes) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = foe.x + dx;
        const y = foe.y + dy;
        if (chebyshev(unit.x, unit.y, x, y) > weapon.range) continue;
        if (x === unit.x && y === unit.y) continue;
        if (lineOfSight(state, unit.x, unit.y, x, y).blocked) continue;
        if (blastFriendlyCount(state, x, y, weapon.blast, unit.side) > 0) continue;
        if (unit.side === 'watch' && coreInBlast(state, x, y, weapon.blast)) continue;
        let enemies = 0;
        let wounded = false;
        for (const other of foes) {
          if (chebyshev(x, y, other.x, other.y) <= weapon.blast) {
            enemies += 1;
            if (other.hp <= 7) wounded = true;
          }
        }
        if (enemies >= 2 || (enemies === 1 && wounded)) {
          const score = enemies * 3 + (wounded ? 1 : 0);
          if (!best || score > best.score) best = { x, y, score };
        }
      }
    }
  }
  return best;
}

function grenadeAction(state: GameState, unit: Unit, foes: Unit[]): Action | null {
  const index = unit.items.findIndex((it) => it.kind === 'grenade' && it.ammo > 0);
  if (index < 0) return null;
  const spot = bestGrenade(state, unit, foes);
  if (!spot) return null;
  const armed = unit.equipped === index;
  if (!armed) {
    if (unit.ap < 1 + (WEAPONS.grenade.throwAp ?? 4)) return null;
    return { type: 'equip', id: unit.id, index };
  }
  if (unit.ap < (WEAPONS.grenade.throwAp ?? 4)) return null;
  return { type: 'throw', id: unit.id, x: spot.x, y: spot.y };
}

function breachTile(state: GameState, unit: Unit): { x: number; y: number } | null {
  const core = findCore(state);
  if (!core) return null;
  const weapon = WEAPONS.rocket;
  if (
    chebyshev(unit.x, unit.y, core.x, core.y) <= weapon.range &&
    !lineOfSight(state, unit.x, unit.y, core.x, core.y).blocked &&
    blastFriendlyCount(state, core.x, core.y, weapon.blast, unit.side) === 0
  ) {
    return core;
  }
  const x0 = Math.min(unit.x, core.x) - 1;
  const x1 = Math.max(unit.x, core.x) + 1;
  const y0 = Math.min(unit.y, core.y) - 1;
  const y1 = Math.max(unit.y, core.y) + 1;
  let best: { x: number; y: number; score: number } | null = null;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const tile = tileAt(state, x, y);
      if (!tile) continue;
      const blocker = tile.terrain === 'wall' || (tile.terrain === 'door' && !tile.doorOpen);
      if (!blocker) continue;
      const dist = chebyshev(unit.x, unit.y, x, y);
      if (dist < 1 || dist > weapon.range) continue;
      if (lineOfSight(state, unit.x, unit.y, x, y).blocked) continue;
      if (blastFriendlyCount(state, x, y, weapon.blast, unit.side) > 0) continue;
      const dot = (core.x - unit.x) * (x - unit.x) + (core.y - unit.y) * (y - unit.y);
      if (dot <= 0) continue;
      const score = chebyshev(x, y, core.x, core.y) * 10 + dist;
      if (!best || score < best.score) best = { x, y, score };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

function breachAction(state: GameState, unit: Unit): Action | null {
  if (unit.side !== 'lance') return null;
  const index = unit.items.findIndex((it) => it.kind === 'rocket' && it.ammo > 0);
  if (index < 0) return null;
  const tile = breachTile(state, unit);
  if (!tile) return null;
  const fireAp = WEAPONS.rocket.aimed ?? 6;
  if (unit.equipped !== index) {
    if (unit.ap < 1 + fireAp) return null;
    return { type: 'equip', id: unit.id, index };
  }
  if (unit.ap < fireAp) return null;
  return { type: 'rocket', id: unit.id, x: tile.x, y: tile.y };
}

function shotReserve(unit: Unit, hold: boolean): number {
  if (!hold) return 0;
  const item = equippedItem(unit);
  if (!item || item.ammo <= 0) return 0;
  const w = WEAPONS[item.kind];
  return w.snap ?? w.aimed ?? w.throwAp ?? 0;
}

function nearest(unit: Unit, points: Array<{ x: number; y: number }>): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const p of points) {
    const d = chebyshev(unit.x, unit.y, p.x, p.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function goalFor(state: GameState, unit: Unit, foes: Unit[]): { x: number; y: number } {
  const near = nearest(unit, foes);
  if (near) return near;
  const known = state.contacts.filter((c) => {
    if (c.viewer !== unit.side) return false;
    return state.units.some((u) => u.id === c.id && u.alive);
  });
  known.sort((a, b) => b.turn - a.turn);
  if (known.length) return { x: known[0].x, y: known[0].y };
  if (unit.side === 'lance') {
    const core = findCore(state);
    if (core) return core;
  }
  return nearest(unit, state.guards) ?? { x: unit.x, y: unit.y };
}

function pathToward(state: GameState, unit: Unit, gx: number, gy: number, opts: PathOpts): PathResult | null {
  const direct = tileAt(state, gx, gy);
  const blocked = state.units.some((u) => u.alive && u.x === gx && u.y === gy && u.side !== unit.side);
  if (direct && !blocked) {
    const path = findPath(state, unit, gx, gy, opts);
    if (path) return path;
  }
  let best: PathResult | null = null;
  for (const [dx, dy] of NEIGHBORS) {
    const x = gx + dx;
    const y = gy + dy;
    const tile = tileAt(state, x, y);
    if (!tile) continue;
    if (state.units.some((u) => u.alive && u.x === x && u.y === y && u.side !== unit.side)) continue;
    const path = findPath(state, unit, x, y, opts);
    if (path && (!best || path.cost < best.cost)) best = path;
  }
  return best;
}

function doorOnRoute(state: GameState, unit: Unit, foes: Unit[]): Action | null {
  if (unit.immobile || unit.ap < 2) return null;
  const goal = goalFor(state, unit, foes);
  const path = pathToward(state, unit, goal.x, goal.y, { throughDoors: true, ignoreFriendlies: true });
  if (!path) return null;
  for (const step of path.steps) {
    const tile = tileAt(state, step.x, step.y);
    if (tile && tile.terrain === 'door' && !tile.doorOpen) {
      if (Math.abs(unit.x - step.x) + Math.abs(unit.y - step.y) === 1) {
        return { type: 'door', id: unit.id, x: step.x, y: step.y };
      }
      return null;
    }
  }
  return null;
}

function scoreStand(
  state: GameState,
  unit: Unit,
  x: number,
  y: number,
  foes: Unit[],
  goal: { x: number; y: number },
  weapon: WeaponDef | null,
): number {
  let seen = 0;
  let bestCh = 0;
  let minD = 999;
  for (const foe of foes) {
    const dist = chebyshev(x, y, foe.x, foe.y);
    if (dist < minD) minD = dist;
    if (!weapon || dist > weapon.range) continue;
    const los = lineOfSight(state, x, y, foe.x, foe.y);
    if (los.blocked) continue;
    seen += 1;
    const mode: FireMode = weapon.snap != null ? 'snap' : weapon.aimed != null ? 'aimed' : 'auto';
    const ch = hitChance(unit, weapon, mode, dist, los.cover, foe);
    if (ch > bestCh) bestCh = ch;
  }
  const tile = tileAt(state, x, y);
  const soft = tile ? tile.terrain === 'rough' || tile.terrain === 'pipe' || tile.terrain === 'growth' : false;
  if (seen > 0) {
    let score = 88 + bestCh * 0.45;
    if (soft) score += 14;
    if (minD <= 1) score -= 26;
    return score;
  }
  let score = -chebyshev(x, y, goal.x, goal.y) * 6;
  if (soft) score += 2;
  return score;
}

function bestMove(state: GameState, unit: Unit, foes: Unit[], flee: boolean): { x: number; y: number } | null {
  if (unit.immobile || unit.ap <= 0) return null;
  const reserve = flee ? 0 : shotReserve(unit, foes.length > 0 || state.contacts.some((c) => c.viewer === unit.side));
  const budget = unit.ap - reserve;
  if (budget < 1) return null;
  const costs = reachCosts(state, unit, budget);
  const goal = goalFor(state, unit, foes);
  const weapon = weaponOf(unit);
  const w = state.width;
  const here = unit.y * w + unit.x;
  let bestI = here;
  let bestS = flee ? -Infinity : scoreStand(state, unit, unit.x, unit.y, foes, goal, weapon) + 4;
  for (let i = 0; i < costs.length; i++) {
    if (costs[i] <= 0) continue;
    const x = i % w;
    const y = (i / w) | 0;
    let score: number;
    if (flee) {
      let minD = 0;
      if (foes.length) {
        minD = Math.min(...foes.map((f) => chebyshev(x, y, f.x, f.y)));
      }
      score = minD * 8 - costs[i] * 0.05;
    } else {
      score = scoreStand(state, unit, x, y, foes, goal, weapon) - costs[i] * 0.12;
    }
    if (score > bestS) {
      bestS = score;
      bestI = i;
    }
  }
  if (bestI === here) return null;
  return { x: bestI % w, y: (bestI / w) | 0 };
}

function ensureWeapon(unit: Unit): Action | null {
  const current = equippedItem(unit);
  if (current && usable(current)) return null;
  const index = unit.items.findIndex((it) => usable(it));
  if (index >= 0 && unit.ap >= 1 && index !== unit.equipped) return { type: 'equip', id: unit.id, index };
  return null;
}

function sidearm(unit: Unit, personal: Unit[]): Action | null {
  if (personal.length === 0 || unit.ap < 1) return null;
  const current = equippedItem(unit);
  if (!current) return null;
  if (current.kind !== 'rocket' && current.kind !== 'grenade' && current.kind !== 'medkit') return null;
  const index = unit.items.findIndex(
    (it) => (it.kind === 'pistol' || it.kind === 'rifle' || it.kind === 'autogun') && it.ammo > 0,
  );
  if (index < 0 || index === unit.equipped) return null;
  return { type: 'equip', id: unit.id, index };
}

function maybeHeal(unit: Unit, personal: Unit[]): Action | null {
  if (unit.steady || unit.hp > unit.maxHp * 0.45) return null;
  if (personal.some((f) => chebyshev(unit.x, unit.y, f.x, f.y) <= 6)) return null;
  const index = unit.items.findIndex((it) => it.kind === 'medkit' && it.ammo > 0);
  if (index < 0) return null;
  if (unit.equipped !== index) {
    if (unit.ap < 4) return null;
    return { type: 'equip', id: unit.id, index };
  }
  if (unit.ap < 3) return null;
  return { type: 'heal', id: unit.id };
}

export function decide(state: GameState, unit: Unit): Action | null {
  if (!unit.alive || unit.ap <= 0 || state.winner) return null;
  if (unit.immobile) return pickShot(state, unit, personalFoes(state, unit, teamFoes(state, unit)), 28);

  if (unit.shaken && nextFloat(state) < 0.35) return null;

  const foes = teamFoes(state, unit);
  const personal = personalFoes(state, unit, foes);
  const armed = ensureWeapon(unit);
  if (armed) return armed;

  const close = personal.some((f) => chebyshev(unit.x, unit.y, f.x, f.y) <= 5);
  if (unit.shaken) {
    const panicShot = personal.some((f) => chebyshev(unit.x, unit.y, f.x, f.y) <= 2)
      ? pickShot(state, unit, personal, 18)
      : null;
    if (panicShot) return panicShot;
    const flee = bestMove(state, unit, personal.length ? personal : foes, true);
    if (flee) return { type: 'move', id: unit.id, x: flee.x, y: flee.y };
    return null;
  }

  if (!close) {
    const breach = breachAction(state, unit);
    if (breach) return breach;
  }

  const great = pickShot(state, unit, personal, 50);
  if (great && close) return great;
  if (great && unit.side === 'watch') return great;

  const nade = grenadeAction(state, unit, personal.length ? personal : foes);
  if (nade) return nade;

  if (great) return great;

  const step = bestMove(state, unit, foes, false);
  if (step) return { type: 'move', id: unit.id, x: step.x, y: step.y };

  const ok = pickShot(state, unit, personal, 30);
  if (ok) return ok;

  const swap = sidearm(unit, personal);
  if (swap) return swap;

  const door = doorOnRoute(state, unit, foes);
  if (door) return door;

  const heal = maybeHeal(unit, personal);
  if (heal) return heal;
  return null;
}

function fingerprint(state: GameState, unit: Unit): string {
  let doors = '';
  for (const tile of state.tiles) {
    if (tile.terrain === 'door') doors += tile.doorOpen ? '1' : '0';
    else if (tile.terrain === 'wall' || tile.terrain === 'core') doors += tile.hp > 0 ? 'w' : 'x';
  }
  return [
    unit.ap,
    unit.x,
    unit.y,
    unit.hp,
    unit.equipped,
    unit.alive ? 1 : 0,
    unit.items.map((it) => it.ammo).join(','),
    doors,
    state.coreDestroyed ? 1 : 0,
    living(state).length,
  ].join('|');
}

/** Play the active side until it ends the watch, or the battle ends. */
export function runAiTurn(state: GameState): GameEvent[] {
  const events: GameEvent[] = [];
  if (state.winner) return events;
  const side = state.activeSide;
  noteContacts(state, side);
  const units = living(state, side).sort((a, b) => Number(b.immobile) - Number(a.immobile) || b.skill - a.skill);
  for (const unit of units) {
    if (state.winner) break;
    let stalls = 0;
    for (let n = 0; n < 8; n++) {
      if (!unit.alive || unit.ap <= 0 || state.winner) break;
      const action = decide(state, unit);
      if (!action) break;
      const before = fingerprint(state, unit);
      const result = perform(state, action);
      events.push(...result.events);
      noteContacts(state, side);
      if (!result.ok || fingerprint(state, unit) === before) {
        stalls += 1;
        if (stalls >= 2) break;
      } else {
        stalls = 0;
      }
    }
  }
  if (!state.winner && state.activeSide === side) events.push(...endTurn(state));
  return events;
}

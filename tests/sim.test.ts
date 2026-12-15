import { runAiTurn } from '../src/ai';
import { MISSIONS } from '../src/content';
import {
  chebyshev,
  createBattle,
  debugMap,
  endTurn,
  findCore,
  findPath,
  lineOfSight,
  living,
  NEIGHBORS,
  perform,
  reachCosts,
  stepCost,
  tileAt,
} from '../src/sim';
import type { GameState, Unit } from '../src/types';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function named(state: GameState, name: string): Unit {
  const unit = state.units.find((u) => u.name === name);
  assert(unit, `missing ${name}`);
  return unit;
}

function testMaps(): void {
  for (const mission of MISSIONS) {
    const state = createBattle(mission.id, 'solo', true, 1);
    assert(state.units.filter((u) => u.side === 'lance').length === 8, `${mission.id} lancers`);
    assert(findCore(state), `${mission.id} core`);
    const core = findCore(state)!;
    for (const unit of living(state, 'lance')) {
      let reached = false;
      for (const [dx, dy] of NEIGHBORS) {
        const path = findPath(state, unit, core.x + dx, core.y + dy, {
          throughDoors: true,
          ignoreFriendlies: true,
        });
        if (path) reached = true;
      }
      if (!reached) {
        console.log(debugMap(state));
        throw new Error(`${mission.id} ${unit.name} cannot reach the core`);
      }
    }
  }
}

function testLosAndMove(): void {
  const state = createBattle('scar', 'solo', false, 3);
  const pell = named(state, 'Pell Maro');
  assert(lineOfSight(state, pell.x, pell.y, 22, 10).blocked, 'core should be hidden behind the bulkhead');
  assert(!lineOfSight(state, pell.x, pell.y, 16, 10).blocked, 'the bulkhead face should be visible');
  const floor = tileAt(state, 3, 10)!;
  const rough = tileAt(state, 4, 4)!;
  assert(floor.terrain === 'floor', 'expected deck');
  assert(rough.terrain === 'rough', 'expected crater');
  assert(stepCost(rough) > stepCost(floor), 'craters cost more AP');

  const nia = named(state, 'Nia Volk');
  const before = nia.ap;
  const moved = perform(state, { type: 'move', id: nia.id, x: nia.x + 2, y: nia.y });
  assert(moved.ok, moved.reason);
  assert(nia.x === 6, `nia x ${nia.x}`);
  assert(nia.ap < before, 'move spends AP');
  const broke = perform(state, { type: 'move', id: nia.id, x: 0, y: 4 });
  assert(!broke.ok, 'rock border should refuse the step');

  const ivo = named(state, 'Ivo Rahm');
  ivo.ap = 30;
  const toDoor = perform(state, { type: 'move', id: ivo.id, x: 15, y: 13 });
  assert(toDoor.ok, toDoor.reason + '\n' + debugMap(state));
  const door = tileAt(state, 16, 13)!;
  assert(door.terrain === 'door' && !door.doorOpen, 'door starts shut');
  const opened = perform(state, { type: 'door', id: ivo.id, x: 16, y: 13 });
  assert(opened.ok, opened.reason);
  assert(door.doorOpen, 'door opens');
  assert(!lineOfSight(state, 15, 13, 20, 13).blocked, 'open door should allow a look inside');
}

function testGearAndShots(): void {
  const state = createBattle('scar', 'solo', false, 5);
  const nia = named(state, 'Nia Volk');
  const dropped = perform(state, { type: 'drop', id: nia.id, index: 0 });
  assert(dropped.ok, dropped.reason);
  assert(tileAt(state, nia.x, nia.y)!.item?.kind === 'rifle', 'rifle on the deck');
  const picked = perform(state, { type: 'pickup', id: nia.id, x: nia.x, y: nia.y });
  assert(picked.ok, picked.reason);
  assert(nia.items.some((it) => it.kind === 'rifle'), 'picked the rifle back up');

  const jex = named(state, 'Jex Calder');
  const mote = named(state, 'DRD-Mote');
  const blocked = perform(state, { type: 'shoot', id: jex.id, targetId: mote.id, mode: 'aimed' });
  assert(blocked.ok || blocked.reason === 'No line of sight.', blocked.reason);
  const hp = mote.hp;
  if (blocked.reason === 'No line of sight.') assert(mote.hp === hp, 'a blocked shot must not hurt');

  // A clear shot eventually lands.
  jex.x = 4;
  jex.y = 4;
  mote.x = 6;
  mote.y = 4;
  mote.hp = mote.maxHp;
  jex.ap = 40;
  jex.skill = 95;
  const rifle = jex.items[0];
  rifle.ammo = 30;
  let hit = false;
  for (let n = 0; n < 12 && mote.alive; n++) {
    jex.ap = 10;
    const shot = perform(state, { type: 'shoot', id: jex.id, targetId: mote.id, mode: 'aimed' });
    assert(shot.ok, shot.reason);
    if (mote.hp < mote.maxHp) hit = true;
  }
  assert(hit, 'aimed rifle should be able to hit a drone in the open');
}

function testOpportunity(): void {
  const state = createBattle('scar', 'solo', true, 9);
  const nia = named(state, 'Nia Volk');
  const hale = named(state, 'Hale Quill');
  for (let x = 2; x <= 9; x++) {
    const tile = tileAt(state, x, 4)!;
    tile.terrain = 'floor';
    tile.hp = 0;
    tile.doorOpen = false;
  }
  for (const unit of state.units) {
    if (unit.y === 4 && unit.x >= 2 && unit.x <= 9) {
      unit.x = 2;
      unit.y = 2;
    }
  }
  hale.x = 8;
  hale.y = 4;
  hale.skill = 90;
  hale.ap = 10;
  hale.items[0].ammo = 12;
  nia.x = 2;
  nia.y = 4;
  nia.ap = 10;
  const moved = perform(state, { type: 'move', id: nia.id, x: 5, y: 4 });
  assert(moved.ok, moved.reason);
  assert(
    state.log.some((line) => line.includes('Hale Quill') && line.includes('Nia Volk')),
    `expected opportunity fire, log:\n${state.log.join('\n')}`,
  );
}

function testBreachAndScript(): void {
  const state = createBattle('scar', 'solo', true, 4);
  const pell = named(state, 'Pell Maro');
  const mote = named(state, 'DRD-Mote');
  const shot = perform(state, { type: 'rocket', id: pell.id, x: 16, y: 10 });
  assert(shot.ok, shot.reason);
  assert(tileAt(state, 16, 10)!.terrain === 'rubble', 'bulkhead should fall');
  assert(!mote.alive, 'the drone against the bulkhead should die in the blast');
  assert(!state.coreDestroyed, 'core is deeper than the blast');

  const watchers = living(state, 'watch');
  const costs = reachCosts(state, pell, pell.ap);
  let safe: { x: number; y: number } | null = null;
  let safeD = Infinity;
  for (let i = 0; i < costs.length; i++) {
    if (costs[i] < 0) continue;
    const x = i % state.width;
    const y = (i / state.width) | 0;
    if (x === pell.x && y === pell.y) continue;
    const path = findPath(state, pell, x, y);
    if (!path) continue;
    const exposed = path.steps.some((step) =>
      watchers.some((w) => !lineOfSight(state, w.x, w.y, step.x, step.y).blocked),
    );
    if (exposed) continue;
    const dist = chebyshev(x, y, pell.x, pell.y);
    if (dist < safeD) {
      safeD = dist;
      safe = { x, y };
    }
  }
  assert(safe, `no covered retreat\n${debugMap(state)}`);
  assert(safe.x === 8 && safe.y === 9, `retreat drifted to ${safe.x},${safe.y}`);
  const retreat = perform(state, { type: 'move', id: pell.id, x: safe.x, y: safe.y });
  assert(retreat.ok, retreat.reason);
  assert(pell.alive, 'retreat killed Pell');
  console.log(`retreat tile ${safe.x},${safe.y}`);

  endTurn(state);
  runAiTurn(state);
  if (!pell.alive) {
    console.log(debugMap(state));
    console.log(state.log.slice(-25).join('\n'));
  }
  assert(pell.alive, 'the Watch killed Pell on the counter-watch');
  assert(state.activeSide === 'lance', 'turn should come back');

  const core = findCore(state);
  assert(core, 'core missing');
  const budget = pell.ap - 7;
  assert(budget >= 1, `not enough AP to reposition, have ${pell.ap}`);
  const back = reachCosts(state, pell, budget);
  let from: { x: number; y: number } | null = null;
  for (let i = 0; i < back.length; i++) {
    if (back[i] < 0) continue;
    const x = i % state.width;
    const y = (i / state.width) | 0;
    if (chebyshev(x, y, core.x, core.y) > 14) continue;
    if (lineOfSight(state, x, y, core.x, core.y).blocked) continue;
    from = { x, y };
    break;
  }
  assert(from, `cannot line up the core\n${debugMap(state)}`);
  console.log(`fire from ${from.x},${from.y} ap ${pell.ap}`);
  if (from.x !== pell.x || from.y !== pell.y) {
    const step = perform(state, { type: 'move', id: pell.id, x: from.x, y: from.y });
    assert(step.ok, step.reason);
  }
  const finisher = perform(state, { type: 'rocket', id: pell.id, x: core.x, y: core.y });
  assert(finisher.ok, finisher.reason);
  assert(state.winner === 'lance', `expected a lance win, got ${state.winner} (${state.winReason})`);
}

function testWinLoss(): void {
  const limited = createBattle('scar', 'hotseat', false, 1);
  let steps = 0;
  while (!limited.winner && steps < 40) {
    endTurn(limited);
    steps += 1;
  }
  assert(limited.winner === 'watch', `turn limit winner ${limited.winner}`);
  assert(limited.winReason.includes('Relief'), limited.winReason);

  const wiped = createBattle('scar', 'solo', false, 2);
  const jex = named(wiped, 'Jex Calder');
  jex.skill = 99;
  jex.ap = 400;
  jex.items[0].ammo = 80;
  for (const enemy of living(wiped, 'watch')) {
    enemy.hp = 6;
    enemy.armour = 0;
    let placed = false;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const x = enemy.x + dx;
      const y = enemy.y + dy;
      const tile = tileAt(wiped, x, y);
      if (!tile) continue;
      tile.terrain = 'floor';
      tile.hp = 0;
      tile.doorOpen = false;
      const occ = wiped.units.find((u) => u.alive && u.x === x && u.y === y && u.id !== jex.id);
      if (occ) {
        occ.x = 1;
        occ.y = 1;
      }
      jex.x = x;
      jex.y = y;
      placed = true;
      break;
    }
    assert(placed, `no place beside ${enemy.name}`);
    let guard = 0;
    while (enemy.alive && guard++ < 8) {
      jex.ap = 10;
      const shot = perform(wiped, { type: 'shoot', id: jex.id, targetId: enemy.id, mode: 'aimed' });
      assert(shot.ok, shot.reason);
    }
    assert(!enemy.alive, `${enemy.name} survived point-blank fire`);
  }
  assert(wiped.winner === 'lance', wiped.winReason);

  const doomed = createBattle('scar', 'solo', false, 2);
  doomed.activeSide = 'watch';
  const hale = named(doomed, 'Hale Quill');
  hale.skill = 99;
  hale.ap = 400;
  hale.items[0].ammo = 80;
  for (const lancer of [...living(doomed, 'lance')]) {
    lancer.hp = 6;
    lancer.armour = 0;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const tile = tileAt(doomed, lancer.x + dx, lancer.y + dy);
      if (!tile) continue;
      tile.terrain = 'floor';
      tile.hp = 0;
      hale.x = lancer.x + dx;
      hale.y = lancer.y + dy;
      break;
    }
    let guard = 0;
    while (lancer.alive && guard++ < 8) {
      hale.ap = 10;
      const shot = perform(doomed, { type: 'shoot', id: hale.id, targetId: lancer.id, mode: 'aimed' });
      if (!shot.ok) break;
    }
  }
  assert(doomed.winner === 'watch', doomed.winReason || 'no watch win');
}

function testCloneAndAi(): void {
  const state = createBattle('yard', 'solo', true, 11);
  const clone = JSON.parse(JSON.stringify(state)) as GameState;
  assert(clone.missionId === 'yard', 'clone');
  assert(clone.units.length === state.units.length, 'units cloned');

  for (const mission of MISSIONS) {
    const seed = 21;
    const battle = createBattle(mission.id, 'hotseat', true, seed);
    const started = Date.now();
    let turns = 0;
    while (!battle.winner && turns < 80) {
      runAiTurn(battle);
      turns += 1;
    }
    const ms = Date.now() - started;
    console.log(`${mission.id} ai ${battle.winner} in ${turns} watches (${ms}ms): ${battle.winReason}`);
    assert(battle.winner, `${mission.id} did not finish`);
    assert(ms < 20000, `${mission.id} AI too slow ${ms}ms`);
  }
}

const tests = [
  ['maps', testMaps],
  ['los', testLosAndMove],
  ['gear', testGearAndShots],
  ['opportunity', testOpportunity],
  ['script', testBreachAndScript],
  ['winloss', testWinLoss],
  ['ai', testCloneAndAi],
] as const;

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL ${name}`);
    console.error(error);
  }
}
if (failed) {
  console.error(`${failed} failed`);
  throw new Error(`${failed} failed`);
}
console.log('all tests passed');

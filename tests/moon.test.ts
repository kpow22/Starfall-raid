import { MAP_W, OBJECTIVE } from '../src/delta/data';
import {
  checkEnd,
  createMoon,
  findPath,
  held,
  living,
  moveUnit,
  stepCost,
} from '../src/delta/rules';

function fail(message: string): never {
  throw new Error(message);
}

const full = createMoon(8, 'solo', 4);
if (full.map.length !== 80 * 50) fail('map size');
if (full.map[OBJECTIVE.y * MAP_W + OBJECTIVE.x] !== OBJECTIVE.code) fail('core tile');
const raiders = living(full, 0);
const foes = living(full, 1);
if (raiders.length !== 17) fail(`level 8 raiders ${raiders.length}`);
if (foes.length !== 35) fail(`level 8 garrison ${foes.length}`);
if (full.units.filter((unit) => unit.waiting).length !== 3) fail('reinforcements');

const thin = createMoon(1, 'solo', 4);
if (living(thin, 0).length !== 11) fail(`level 1 raiders ${living(thin, 0).length}`);
if (living(thin, 1).length !== 14) fail(`level 1 garrison ${living(thin, 1).length}`);

const kerren = raiders.find((unit) => unit.name === 'Kerren Voss');
if (!kerren) fail('missing squad leader');
if (kerren.maxAp !== 22 || kerren.skill !== 6 || kerren.maxHp !== 36) fail('leader stats');
if (held(kerren)) fail('raiders start unarmed');
const torch = raiders.find((unit) => unit.name.startsWith('Torch'));
if (!torch || held(torch)?.code !== 0x98 || held(torch)?.ammo !== 4) fail('torch loadout');

let deck = -1;
for (let i = 0; i < full.map.length; i++) {
  if (full.map[i] === 0 && !full.outside[i]) {
    deck = i;
    break;
  }
}
if (deck < 0) fail('no interior deck');
const dx = deck % 80;
const dy = (deck / 80) | 0;
if (stepCost(full, 0, dx, dy, false) !== 2) fail(`floor cost ${stepCost(full, 0, dx, dy, false)}`);
if (stepCost(full, 0, dx, dy, true) !== 3) fail('diagonal cost');

let crater = -1;
for (let i = 0; i < full.map.length; i++) {
  if (full.map[i] === 57 || full.map[i] === 58) {
    crater = i;
    break;
  }
}
if (crater < 0) fail('no crater');
const cx = crater % 80;
const cy = (crater / 80) | 0;
if (stepCost(full, 1, cx, cy, false) < 255) fail('droids cross craters');
if (stepCost(full, 0, cx, cy, false) >= 255) fail('people blocked by crater');

if (!full.map.includes(67)) fail('no security door');
if (stepCost(full, 0, 0, 0, false) >= 255 && full.map[0] !== 0) fail('corner');

full.map[OBJECTIVE.y * MAP_W + OBJECTIVE.x] = 0;
checkEnd(full);
if (full.winner !== 0 || full.reason !== 'The core is slag.') fail(`core win ${full.reason}`);

const wiped = createMoon(1, 'solo', 2);
for (const foe of living(wiped, 1)) foe.alive = false;
checkEnd(wiped);
if (wiped.winner !== null) fail('empty garrison is not a win');
for (const raider of living(wiped, 0)) raider.alive = false;
checkEnd(wiped);
const outcome: 0 | 1 | null = wiped.winner;
if (outcome !== 1) fail('squad loss');

const battle = createMoon(8, 'solo', 9);
const walker = living(battle, 0)[0];
const path = findPath(battle, walker, walker.x + 1, walker.y);
if (path && path.cost <= walker.ap && path.cost > 0) {
  const before = walker.ap;
  moveUnit(battle, walker, walker.x + 1, walker.y);
  if (walker.ap >= before) fail('move did not spend action');
}

console.log('moon tests passed', raiders.length, 'vs', foes.length);

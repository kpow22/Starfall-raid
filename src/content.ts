import type { MissionDef, Spawn, WeaponDef, WeaponKind } from './types';

export const WEAPONS: Record<WeaponKind, WeaponDef> = {
  pistol: {
    kind: 'pistol',
    name: 'Spark Pistol',
    snap: 2,
    aimed: 4,
    auto: null,
    autoShots: 0,
    throwAp: null,
    range: 10,
    falloffStart: 5,
    falloff: 5,
    damage: 4,
    pen: 0,
    blast: 0,
    wall: 0,
    explosive: false,
  },
  rifle: {
    kind: 'rifle',
    name: 'Longbeam Rifle',
    snap: 3,
    aimed: 5,
    auto: null,
    autoShots: 0,
    throwAp: null,
    range: 13,
    falloffStart: 7,
    falloff: 4,
    damage: 6,
    pen: 1,
    blast: 0,
    wall: 0,
    explosive: false,
  },
  autogun: {
    kind: 'autogun',
    name: 'Rattle Gun',
    snap: 3,
    aimed: 5,
    auto: 4,
    autoShots: 3,
    throwAp: null,
    range: 10,
    falloffStart: 4,
    falloff: 6,
    damage: 3,
    pen: 0,
    blast: 0,
    wall: 0,
    explosive: false,
  },
  rocket: {
    kind: 'rocket',
    name: 'Tube Rocket',
    snap: null,
    aimed: 7,
    auto: null,
    autoShots: 0,
    throwAp: null,
    range: 14,
    falloffStart: 10,
    falloff: 3,
    damage: 9,
    pen: 3,
    blast: 1,
    wall: 12,
    explosive: true,
  },
  grenade: {
    kind: 'grenade',
    name: 'Crack Grenade',
    snap: null,
    aimed: null,
    auto: null,
    autoShots: 0,
    throwAp: 4,
    range: 6,
    falloffStart: 6,
    falloff: 0,
    damage: 7,
    pen: 2,
    blast: 1,
    wall: 9,
    explosive: true,
  },
  medkit: {
    kind: 'medkit',
    name: 'Patch Kit',
    snap: null,
    aimed: null,
    auto: null,
    autoShots: 0,
    throwAp: null,
    range: 0,
    falloffStart: 0,
    falloff: 0,
    damage: 0,
    pen: 0,
    blast: 0,
    wall: 0,
    explosive: false,
  },
};

function grid(w: number, h: number): string[][] {
  return Array.from({ length: h }, () => Array.from({ length: w }, () => '.'));
}

function border(g: string[][]): void {
  const h = g.length;
  const w = g[0].length;
  for (let x = 0; x < w; x++) {
    g[0][x] = 'r';
    g[h - 1][x] = 'r';
  }
  for (let y = 0; y < h; y++) {
    g[y][0] = 'r';
    g[y][w - 1] = 'r';
  }
}

function put(g: string[][], x: number, y: number, ch: string): void {
  if (y < 0 || x < 0 || y >= g.length || x >= g[0].length) {
    throw new Error(`paint ${ch} outside map at ${x},${y}`);
  }
  g[y][x] = ch;
}

function wallRect(g: string[][], x0: number, y0: number, x1: number, y1: number): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (x === x0 || x === x1 || y === y0 || y === y1) put(g, x, y, 'W');
    }
  }
}

function decorate(g: string[][], x: number, y: number, ch: string): void {
  if (g[y][x] === '.') g[y][x] = ch;
}

function scatter(
  g: string[][],
  cells: Array<[number, number]>,
  ch: string,
): void {
  for (const [x, y] of cells) decorate(g, x, y, ch);
}

function rowsOf(g: string[][]): string[] {
  return g.map((r) => r.join(''));
}

interface LancerOpts {
  rockets: number;
  grenades: number;
  rifle: number;
  auto: number;
  spots: Array<[number, number]>;
}

function lancers(opts: LancerOpts): Spawn[] {
  const [a, b, c, d, e, f, g, h] = opts.spots;
  const common = { morale: 80, immobile: false, steady: false };
  return [
    {
      ...common,
      name: 'Ivo Rahm',
      role: 'Captain',
      sprite: 'leader',
      x: a[0],
      y: a[1],
      hp: 14,
      ap: 10,
      armour: 1,
      skill: 74,
      morale: 86,
      items: [
        { kind: 'rifle', ammo: opts.rifle },
        { kind: 'pistol', ammo: 12 },
        { kind: 'medkit', ammo: 2 },
      ],
    },
    {
      ...common,
      name: 'Nia Volk',
      role: 'Sergeant',
      sprite: 'lancer',
      x: b[0],
      y: b[1],
      hp: 12,
      ap: 10,
      armour: 1,
      skill: 68,
      items: [{ kind: 'rifle', ammo: opts.rifle }],
    },
    {
      ...common,
      name: 'Jex Calder',
      role: 'Marksman',
      sprite: 'lancer',
      x: c[0],
      y: c[1],
      hp: 10,
      ap: 10,
      armour: 0,
      skill: 82,
      morale: 76,
      items: [{ kind: 'rifle', ammo: opts.rifle }],
    },
    {
      ...common,
      name: 'Brin Holt',
      role: 'Breacher',
      sprite: 'lancer',
      x: d[0],
      y: d[1],
      hp: 14,
      ap: 10,
      armour: 2,
      skill: 60,
      items: [{ kind: 'autogun', ammo: opts.auto }],
    },
    {
      ...common,
      name: 'Pell Maro',
      role: 'Rocketeer',
      sprite: 'lancer',
      x: e[0],
      y: e[1],
      hp: 12,
      ap: 12,
      armour: 1,
      skill: 66,
      items: [
        { kind: 'rocket', ammo: opts.rockets },
        { kind: 'pistol', ammo: 10 },
      ],
    },
    {
      ...common,
      name: 'Tam Qi',
      role: 'Scout',
      sprite: 'lancer',
      x: f[0],
      y: f[1],
      hp: 10,
      ap: 12,
      armour: 0,
      skill: 70,
      items: [{ kind: 'pistol', ammo: 16 }],
    },
    {
      ...common,
      name: 'Ode Voss',
      role: 'Gunner',
      sprite: 'lancer',
      x: g[0],
      y: g[1],
      hp: 12,
      ap: 10,
      armour: 1,
      skill: 63,
      items: [{ kind: 'autogun', ammo: opts.auto }],
    },
    {
      ...common,
      name: 'Kes Arin',
      role: 'Sapper',
      sprite: 'lancer',
      x: h[0],
      y: h[1],
      hp: 12,
      ap: 10,
      armour: 1,
      skill: 64,
      items: [
        { kind: 'grenade', ammo: opts.grenades },
        { kind: 'pistol', ammo: 10 },
      ],
    },
  ];
}

function scarRows(): string[] {
  const g = grid(30, 22);
  border(g);
  wallRect(g, 16, 6, 28, 16);
  put(g, 16, 13, 'D');
  put(g, 22, 10, 'C');
  // Rock screen north of the breach line so a step off y=10 leaves the cone.
  for (const [x, y] of [
    [10, 8],
    [11, 8],
    [12, 8],
    [13, 8],
    [14, 8],
    [14, 9],
    [12, 7],
    [8, 8],
    [7, 12],
    [5, 15],
    [11, 16],
    [13, 18],
  ] as Array<[number, number]>) {
    put(g, x, y, 'r');
  }
  scatter(
    g,
    [
      [2, 3],
      [3, 3],
      [4, 4],
      [8, 4],
      [3, 14],
      [2, 18],
      [6, 19],
      [14, 19],
      [9, 17],
      [4, 9],
    ],
    ',',
  );
  scatter(
    g,
    [
      [11, 12],
      [12, 12],
      [12, 13],
      [10, 14],
      [14, 15],
      [15, 17],
      [8, 18],
    ],
    'G',
  );
  scatter(
    g,
    [
      [3, 19],
      [4, 19],
      [5, 19],
      [13, 5],
      [14, 5],
      [15, 5],
      [9, 14],
      [10, 15],
    ],
    'P',
  );
  return rowsOf(g);
}

function yardRows(): string[] {
  const g = grid(34, 24);
  border(g);
  wallRect(g, 6, 2, 30, 10);
  put(g, 10, 10, 'D');
  put(g, 26, 10, 'D');
  put(g, 18, 5, 'C');
  // Boulder ridge west of the centre lane. Lane x=18 stays open.
  for (let y = 12; y <= 19; y++) {
    if (y === 15 || y === 16) continue;
    put(g, 14, y, 'r');
  }
  for (const [x, y] of [
    [20, 13],
    [21, 13],
    [22, 12],
    [24, 14],
    [8, 14],
    [5, 18],
    [28, 14],
    [30, 16],
    [11, 20],
  ] as Array<[number, number]>) {
    put(g, x, y, 'r');
  }
  for (let x = 8; x <= 13; x++) decorate(g, x, 13, 'P');
  for (let x = 8; x <= 12; x++) decorate(g, x, 17, 'P');
  for (let x = 22; x <= 28; x++) decorate(g, x, 16, 'P');
  for (let y = 14; y <= 18; y++) decorate(g, 26, y, 'P');
  scatter(
    g,
    [
      [4, 12],
      [5, 12],
      [4, 16],
      [3, 20],
      [16, 20],
      [19, 19],
      [27, 20],
      [31, 18],
      [9, 21],
      [22, 21],
    ],
    ',',
  );
  scatter(
    g,
    [
      [10, 15],
      [11, 15],
      [11, 16],
      [23, 18],
      [24, 18],
      [7, 19],
      [29, 13],
    ],
    'G',
  );
  return rowsOf(g);
}

function wellRows(): string[] {
  const g = grid(36, 26);
  border(g);
  wallRect(g, 6, 2, 31, 19);
  wallRect(g, 12, 6, 27, 15);
  put(g, 18, 19, 'D');
  put(g, 18, 15, 'D');
  put(g, 18, 10, 'C');
  // Cover on the southern approach. Keep y=23 clear for spawns.
  for (const [x, y] of [
    [10, 21],
    [14, 21],
    [22, 21],
    [26, 21],
    [16, 22],
    [24, 22],
    [9, 20],
    [28, 20],
    [33, 12],
    [33, 8],
    [4, 14],
    [4, 10],
  ] as Array<[number, number]>) {
    put(g, x, y, 'r');
  }
  scatter(
    g,
    [
      [8, 22],
      [12, 22],
      [20, 22],
      [30, 22],
      [11, 20],
      [25, 20],
      [34, 16],
      [34, 10],
      [3, 18],
      [15, 24],
    ],
    ',',
  );
  scatter(
    g,
    [
      [9, 22],
      [13, 20],
      [21, 20],
      [27, 22],
      [32, 18],
      [32, 14],
      [5, 16],
    ],
    'G',
  );
  for (let x = 8; x <= 15; x++) decorate(g, x, 24, 'P');
  for (let y = 4; y <= 8; y++) decorate(g, 9, y, 'P');
  return rowsOf(g);
}

function watch(
  partials: Array<Omit<Spawn, 'morale' | 'immobile' | 'steady'> & Partial<Spawn>>,
): Spawn[] {
  return partials.map((p) => ({
    morale: p.morale ?? 70,
    immobile: p.immobile ?? false,
    steady: p.steady ?? false,
    ...p,
  }));
}

const scar: MissionDef = {
  id: 'scar',
  name: 'Docking Scar',
  difficulty: 'Scout',
  hook: 'A live core under a thin west bulkhead.',
  briefing:
    'Halcyon left a supply shed humming on the rim. Stand on the scar line, put a rocket through the west bulkhead, then slag the machine. A light drone is parked against that wall. Relief docks in 12 watches. Silence the Watch or break the core.',
  turnLimit: 12,
  coreHp: 12,
  width: 30,
  height: 22,
  rows: scarRows(),
  lancers: lancers({
    rockets: 2,
    grenades: 3,
    rifle: 12,
    auto: 24,
    spots: [
      [3, 6],
      [4, 8],
      [3, 12],
      [5, 14],
      [9, 10],
      [4, 16],
      [6, 17],
      [7, 13],
    ],
  }),
  watch: watch([
    {
      name: 'DRD-Mote',
      role: 'Scout Drone',
      sprite: 'droid',
      x: 15,
      y: 10,
      hp: 5,
      ap: 8,
      armour: 0,
      skill: 42,
      steady: true,
      morale: 100,
      items: [{ kind: 'pistol', ammo: 10 }],
    },
    {
      name: 'DRD-Kite',
      role: 'Frame',
      sprite: 'droid',
      x: 21,
      y: 12,
      hp: 12,
      ap: 8,
      armour: 2,
      skill: 50,
      steady: true,
      morale: 100,
      items: [{ kind: 'pistol', ammo: 16 }],
    },
    {
      name: 'Hale Quill',
      role: 'Warden',
      sprite: 'operative',
      x: 20,
      y: 8,
      hp: 11,
      ap: 10,
      armour: 1,
      skill: 64,
      items: [
        { kind: 'rifle', ammo: 12 },
        { kind: 'medkit', ammo: 1 },
      ],
    },
    {
      name: 'Sera Dunn',
      role: 'Operative',
      sprite: 'operative',
      x: 23,
      y: 14,
      hp: 11,
      ap: 10,
      armour: 1,
      skill: 62,
      items: [{ kind: 'rifle', ammo: 12 }],
    },
    {
      name: 'SPIT-3',
      role: 'Sentry',
      sprite: 'sentry',
      x: 25,
      y: 13,
      hp: 16,
      ap: 8,
      armour: 3,
      skill: 72,
      immobile: true,
      steady: true,
      morale: 100,
      items: [{ kind: 'autogun', ammo: 36 }],
    },
  ]),
  guards: [
    { x: 22, y: 9 },
    { x: 17, y: 13 },
    { x: 19, y: 12 },
    { x: 13, y: 15 },
  ],
};

const yard: MissionDef = {
  id: 'yard',
  name: 'Conduit Yard',
  difficulty: 'Field',
  hook: 'Two gates, a kill-lane, and a louder core.',
  briefing:
    'Pipes stitch the yard. SPIT-NORTH watches the open lane down the middle, so come in behind the boulder ridge or spend a rocket on the centre bulkhead. Two gates. Fourteen watches before the floodlights.',
  turnLimit: 14,
  coreHp: 24,
  width: 34,
  height: 24,
  rows: yardRows(),
  lancers: lancers({
    rockets: 3,
    grenades: 3,
    rifle: 10,
    auto: 18,
    spots: [
      [5, 21],
      [8, 21],
      [11, 21],
      [14, 21],
      [17, 21],
      [20, 21],
      [23, 21],
      [26, 21],
    ],
  }),
  watch: watch([
    {
      name: 'DRD-Axle',
      role: 'Frame',
      sprite: 'droid',
      x: 13,
      y: 7,
      hp: 13,
      ap: 8,
      armour: 2,
      skill: 52,
      steady: true,
      morale: 100,
      items: [{ kind: 'autogun', ammo: 20 }],
    },
    {
      name: 'DRD-Bolt',
      role: 'Frame',
      sprite: 'droid',
      x: 23,
      y: 7,
      hp: 13,
      ap: 8,
      armour: 2,
      skill: 52,
      steady: true,
      morale: 100,
      items: [{ kind: 'pistol', ammo: 16 }],
    },
    {
      name: 'DRD-Cairn',
      role: 'Yard Drone',
      sprite: 'droid',
      x: 16,
      y: 14,
      hp: 12,
      ap: 8,
      armour: 2,
      skill: 48,
      steady: true,
      morale: 100,
      items: [{ kind: 'pistol', ammo: 14 }],
    },
    {
      name: 'Ilen Moss',
      role: 'Warden',
      sprite: 'operative',
      x: 16,
      y: 4,
      hp: 12,
      ap: 10,
      armour: 1,
      skill: 66,
      items: [{ kind: 'rifle', ammo: 12 }],
    },
    {
      name: 'Petra Quinn',
      role: 'Operative',
      sprite: 'operative',
      x: 22,
      y: 4,
      hp: 12,
      ap: 10,
      armour: 1,
      skill: 64,
      items: [
        { kind: 'rifle', ammo: 12 },
        { kind: 'grenade', ammo: 1 },
      ],
    },
    {
      name: 'Hod Lane',
      role: 'Operative',
      sprite: 'operative',
      x: 14,
      y: 8,
      hp: 11,
      ap: 10,
      armour: 1,
      skill: 60,
      items: [{ kind: 'rifle', ammo: 10 }],
    },
    {
      name: 'SPIT-NORTH',
      role: 'Sentry',
      sprite: 'sentry',
      x: 18,
      y: 7,
      hp: 18,
      ap: 8,
      armour: 3,
      skill: 74,
      immobile: true,
      steady: true,
      morale: 100,
      items: [{ kind: 'autogun', ammo: 40 }],
    },
    {
      name: 'SPIT-WEST',
      role: 'Sentry',
      sprite: 'sentry',
      x: 9,
      y: 5,
      hp: 16,
      ap: 8,
      armour: 3,
      skill: 70,
      immobile: true,
      steady: true,
      morale: 100,
      items: [{ kind: 'autogun', ammo: 30 }],
    },
  ]),
  guards: [
    { x: 17, y: 4 },
    { x: 11, y: 9 },
    { x: 25, y: 9 },
    { x: 16, y: 16 },
  ],
};

const well: MissionDef = {
  id: 'well',
  name: 'Spire Well',
  difficulty: 'Dire',
  hook: 'Two shells of wall and a warden with a tube.',
  briefing:
    'The core sits in a well. The south door is a gallery with a spit behind it. The east face is masonry: rockets open it, people still have to walk in. Their warden carries a tube of their own. Sixteen watches. Do not bunch up.',
  turnLimit: 16,
  coreHp: 30,
  width: 36,
  height: 26,
  rows: wellRows(),
  lancers: lancers({
    rockets: 4,
    grenades: 4,
    rifle: 10,
    auto: 18,
    spots: [
      [8, 23],
      [11, 23],
      [14, 23],
      [17, 23],
      [20, 23],
      [23, 23],
      [26, 23],
      [29, 23],
    ],
  }),
  watch: watch([
    {
      name: 'DRD-Dusk',
      role: 'Frame',
      sprite: 'droid',
      x: 10,
      y: 16,
      hp: 14,
      ap: 8,
      armour: 2,
      skill: 54,
      steady: true,
      morale: 100,
      items: [{ kind: 'autogun', ammo: 22 }],
    },
    {
      name: 'DRD-Echo',
      role: 'Frame',
      sprite: 'droid',
      x: 24,
      y: 17,
      hp: 14,
      ap: 8,
      armour: 2,
      skill: 54,
      steady: true,
      morale: 100,
      items: [{ kind: 'rifle', ammo: 12 }],
    },
    {
      name: 'DRD-Flint',
      role: 'Frame',
      sprite: 'droid',
      x: 20,
      y: 12,
      hp: 14,
      ap: 8,
      armour: 2,
      skill: 56,
      steady: true,
      morale: 100,
      items: [{ kind: 'autogun', ammo: 20 }],
    },
    {
      name: 'DRD-Gale',
      role: 'Frame',
      sprite: 'droid',
      x: 16,
      y: 12,
      hp: 13,
      ap: 8,
      armour: 2,
      skill: 50,
      steady: true,
      morale: 100,
      items: [{ kind: 'pistol', ammo: 16 }],
    },
    {
      name: 'Nera Kest',
      role: 'Warden',
      sprite: 'operative',
      x: 18,
      y: 8,
      hp: 12,
      ap: 10,
      armour: 1,
      skill: 68,
      items: [{ kind: 'rifle', ammo: 12 }],
    },
    {
      name: 'Sud Bly',
      role: 'Operative',
      sprite: 'operative',
      x: 14,
      y: 13,
      hp: 12,
      ap: 10,
      armour: 1,
      skill: 62,
      items: [
        { kind: 'rifle', ammo: 10 },
        { kind: 'grenade', ammo: 2 },
      ],
    },
    {
      name: 'Mara Quint',
      role: 'Operative',
      sprite: 'operative',
      x: 25,
      y: 9,
      hp: 12,
      ap: 10,
      armour: 1,
      skill: 64,
      items: [{ kind: 'rifle', ammo: 12 }],
    },
    {
      name: 'Warden Slate',
      role: 'Rocketeer',
      sprite: 'operative',
      x: 21,
      y: 13,
      hp: 12,
      ap: 12,
      armour: 1,
      skill: 60,
      items: [
        { kind: 'rocket', ammo: 2 },
        { kind: 'pistol', ammo: 8 },
      ],
    },
    {
      name: 'SPIT-GATE',
      role: 'Sentry',
      sprite: 'sentry',
      x: 18,
      y: 17,
      hp: 18,
      ap: 8,
      armour: 4,
      skill: 76,
      immobile: true,
      steady: true,
      morale: 100,
      items: [{ kind: 'autogun', ammo: 40 }],
    },
    {
      name: 'SPIT-RING',
      role: 'Sentry',
      sprite: 'sentry',
      x: 22,
      y: 11,
      hp: 16,
      ap: 8,
      armour: 3,
      skill: 72,
      immobile: true,
      steady: true,
      morale: 100,
      items: [{ kind: 'autogun', ammo: 30 }],
    },
    {
      name: 'SPIT-WELL',
      role: 'Sentry',
      sprite: 'sentry',
      x: 15,
      y: 8,
      hp: 16,
      ap: 8,
      armour: 3,
      skill: 70,
      immobile: true,
      steady: true,
      morale: 100,
      items: [{ kind: 'rifle', ammo: 16 }],
    },
  ]),
  guards: [
    { x: 18, y: 9 },
    { x: 17, y: 16 },
    { x: 19, y: 14 },
    { x: 10, y: 17 },
    { x: 28, y: 12 },
  ],
};

export const MISSIONS: MissionDef[] = [scar, yard, well];

export function missionById(id: string): MissionDef {
  const found = MISSIONS.find((m) => m.id === id);
  if (!found) throw new Error(`unknown mission ${id}`);
  return found;
}

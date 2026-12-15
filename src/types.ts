export type Side = 'lance' | 'watch';
export type Mode = 'solo' | 'hotseat';
export type FireMode = 'snap' | 'aimed' | 'auto';
export type WeaponKind = 'pistol' | 'rifle' | 'autogun' | 'rocket' | 'grenade' | 'medkit';
export type SpriteKind = 'leader' | 'lancer' | 'droid' | 'operative' | 'sentry';

export type Terrain =
  | 'floor'
  | 'rough'
  | 'rock'
  | 'wall'
  | 'pipe'
  | 'growth'
  | 'door'
  | 'core'
  | 'rubble';

export interface WeaponDef {
  kind: WeaponKind;
  name: string;
  snap: number | null;
  aimed: number | null;
  auto: number | null;
  autoShots: number;
  throwAp: number | null;
  range: number;
  falloffStart: number;
  falloff: number;
  damage: number;
  pen: number;
  blast: number;
  wall: number;
  explosive: boolean;
}

export interface Item {
  id: string;
  kind: WeaponKind;
  ammo: number;
}

export interface Tile {
  terrain: Terrain;
  doorOpen: boolean;
  hp: number;
  maxHp: number;
  item: Item | null;
}

export interface Unit {
  id: string;
  side: Side;
  name: string;
  role: string;
  sprite: SpriteKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  ap: number;
  maxAp: number;
  morale: number;
  armour: number;
  skill: number;
  items: Item[];
  equipped: number;
  alive: boolean;
  immobile: boolean;
  steady: boolean;
  shaken: boolean;
  shifted: boolean;
}

export interface MemoryCell {
  seen: boolean;
  terrain: Terrain;
  doorOpen: boolean;
  hp: number;
}

export interface Contact {
  viewer: Side;
  id: string;
  x: number;
  y: number;
  turn: number;
}

export interface GameState {
  v: 1;
  missionId: string;
  missionName: string;
  mode: Mode;
  opportunity: boolean;
  turn: number;
  turnLimit: number;
  activeSide: Side;
  winner: Side | null;
  winReason: string;
  width: number;
  height: number;
  tiles: Tile[];
  units: Unit[];
  memory: Record<Side, MemoryCell[]>;
  contacts: Contact[];
  guards: { x: number; y: number }[];
  log: string[];
  rng: number;
  nextId: number;
  losses: Record<Side, number>;
  coreDestroyed: boolean;
}

export type SfxName =
  | 'ui'
  | 'deny'
  | 'move'
  | 'laser'
  | 'burst'
  | 'rocket'
  | 'boom'
  | 'door'
  | 'pickup'
  | 'heal'
  | 'death'
  | 'turn'
  | 'fanfare'
  | 'collapse';

export type GameEvent =
  | { t: 'move'; id: string; x: number; y: number }
  | {
      t: 'shot';
      id: string;
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      mode: FireMode;
      kind: WeaponKind;
    }
  | { t: 'hit'; id: string; x: number; y: number; dmg: number; hp: number }
  | { t: 'miss'; id: string; x: number; y: number }
  | { t: 'death'; id: string; x: number; y: number; name: string; side: Side }
  | { t: 'blast'; x: number; y: number; r: number }
  | { t: 'tile'; x: number; y: number; terrain: Terrain; doorOpen: boolean; hp: number }
  | { t: 'door'; x: number; y: number; open: boolean }
  | { t: 'heal'; id: string; x: number; y: number; amount: number; hp: number }
  | { t: 'log'; text: string }
  | { t: 'sound'; name: SfxName }
  | { t: 'win'; side: Side; reason: string };

export type Action =
  | { type: 'move'; id: string; x: number; y: number }
  | { type: 'shoot'; id: string; targetId: string; mode: FireMode }
  | { type: 'rocket'; id: string; x: number; y: number }
  | { type: 'throw'; id: string; x: number; y: number }
  | { type: 'door'; id: string; x: number; y: number }
  | { type: 'pickup'; id: string; x: number; y: number }
  | { type: 'drop'; id: string; index: number }
  | { type: 'equip'; id: string; index: number }
  | { type: 'heal'; id: string };

export interface SpawnItem {
  kind: WeaponKind;
  ammo: number;
}

export interface Spawn {
  name: string;
  role: string;
  sprite: SpriteKind;
  x: number;
  y: number;
  hp: number;
  ap: number;
  morale: number;
  armour: number;
  skill: number;
  immobile?: boolean;
  steady?: boolean;
  items: SpawnItem[];
}

export interface MissionDef {
  id: string;
  name: string;
  difficulty: string;
  hook: string;
  briefing: string;
  turnLimit: number;
  coreHp: number;
  width: number;
  height: number;
  rows: string[];
  lancers: Spawn[];
  watch: Spawn[];
  guards: { x: number; y: number }[];
}

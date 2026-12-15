import type { GameState } from './types';

const BATTLE_KEY = 'starfall-raid-battle-v1';
const SETTINGS_KEY = 'starfall-raid-settings-v1';

export interface Settings {
  mute: boolean;
  opportunity: boolean;
}

export interface CameraSave {
  x: number;
  y: number;
  tile: number;
}

export interface SavedBattle {
  v: 1;
  state: GameState;
  camera: CameraSave;
  selectedId: string | null;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { mute: false, opportunity: true };
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return { mute: !!parsed.mute, opportunity: parsed.opportunity !== false };
  } catch {
    return { mute: false, opportunity: true };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* private mode */
  }
}

export function loadBattle(): SavedBattle | null {
  try {
    const raw = localStorage.getItem(BATTLE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedBattle;
    if (parsed.v !== 1 || !parsed.state || parsed.state.v !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveBattle(battle: SavedBattle): boolean {
  try {
    localStorage.setItem(BATTLE_KEY, JSON.stringify(battle));
    return true;
  } catch {
    return false;
  }
}

export function clearBattle(): void {
  try {
    localStorage.removeItem(BATTLE_KEY);
  } catch {
    /* ignore */
  }
}

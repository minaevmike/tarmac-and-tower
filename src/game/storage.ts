import type { SaveData } from './types';

export const SAVE_KEY = 'tarmac_tower_inn_v1';

export function loadSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SaveData;
    if (
      !parsed ||
      typeof parsed.cash !== 'number' ||
      !Number.isFinite(parsed.cash) ||
      typeof parsed.xp !== 'number' ||
      !Number.isFinite(parsed.xp)
    ) {
      return null;
    }
    if (parsed.version !== 1 && parsed.version !== 2) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Storage quota or private mode
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}

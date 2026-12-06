import type { GameState } from '../types/game';
import { ensureLogisticsState } from './logistics';
import { ensureSiegeCivilianState, ensureWorldState } from './simulation';

const STORAGE_KEY = 'citadel_of_kingdoms_save_v1';

export interface SavedGameEnvelope {
  version: 1;
  savedAtIso: string;
  seed: number;
  state: GameState;
}

export function saveGameToStorage(state: GameState, seed: number): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    const payload: SavedGameEnvelope = {
      version: 1,
      savedAtIso: new Date().toISOString(),
      seed,
      state,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadGameFromStorage(): SavedGameEnvelope | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedGameEnvelope;
    if (!parsed || parsed.version !== 1 || !parsed.state) return null;
    ensureLogisticsState(parsed.state);
    ensureSiegeCivilianState(parsed.state);
    ensureWorldState(parsed.state);
    parsed.seed = parsed.state.seed;
    return parsed;
  } catch {
    return null;
  }
}

export function clearSavedGame(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

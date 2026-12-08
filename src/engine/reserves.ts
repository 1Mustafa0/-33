import type { GameState } from '../types/game';

export type ReserveKey = 'stone' | 'iron' | 'wood';

export interface ReserveState {
  stone: number;
  iron: number;
  wood: number;
  max: Record<ReserveKey, number>;
  /** Highest warning already shown per resource (0 none, 1 low, 2 critical). */
  warned: Record<ReserveKey, number>;
  /** Warnings queued by logistics, drained into the chronicle by the simulation. */
  pending?: string[];
}

/** Sizes the local deposits from what the world generator found around the keep. */
export function ensureReserves(state: GameState): ReserveState | undefined {
  if (state.reserves) return state.reserves;
  const k = state.worldSummary?.nearbyCounts;
  if (!k) return undefined;
  const max: Record<ReserveKey, number> = {
    stone: Math.round(700 + 420 * ((k.stone ?? 0) + (k.clay ?? 0) * 0.5)),
    iron: Math.round(300 * (k.iron ?? 0)),
    wood: Math.round(900 + 320 * (k.wood ?? 0)),
  };
  state.reserves = {
    stone: max.stone,
    iron: max.iron,
    wood: max.wood,
    max,
    warned: { stone: 0, iron: 0, wood: 0 },
  };
  return state.reserves;
}

/** 1.0 while the deposit is healthy, falling to a trickle as it runs dry. */
export function reserveFactor(state: GameState, key: ReserveKey): number {
  const r = ensureReserves(state);
  if (!r) return 1;
  if (r.max[key] <= 0) return 1; // handled by the world modifier (no source at all)
  const ratio = r[key] / r.max[key];
  if (ratio >= 0.35) return 1;
  const floor = key === 'wood' ? 0.3 : 0.12;
  return floor + (1 - floor) * (ratio / 0.35);
}

const LABEL: Record<ReserveKey, string> = {
  stone: 'محجر الحجر',
  iron: 'عروق الحديد',
  wood: 'غابات الأخشاب',
};

/** Called whenever a carrier delivers raw material into the depot. Returns a warning to log, if any. */
export function consumeReserve(state: GameState, key: ReserveKey, amount: number): string | null {
  const r = ensureReserves(state);
  if (!r || r.max[key] <= 0 || amount <= 0) return null;
  r[key] = Math.max(0, r[key] - amount);
  const ratio = r[key] / r.max[key];
  if (ratio <= 0.1 && r.warned[key] < 2) {
    r.warned[key] = 2;
    return `${LABEL[key]} على وشك النضوب! ابحث عن مصدر جديد: التجارة أو فتح ممالك غنية.`;
  }
  if (ratio <= 0.35 && r.warned[key] < 1) {
    r.warned[key] = 1;
    return `${LABEL[key]} تراجع احتياطيها، وبدأ الإنتاج يضعف.`;
  }
  return null;
}

/** Forests slowly regrow; mines never do. */
export function regenerateReserves(state: GameState, dt: number): void {
  const r = state.reserves;
  if (!r || r.max.wood <= 0) return;
  r.wood = Math.min(r.max.wood, r.wood + r.max.wood * 0.0004 * dt);
  if (r.wood / r.max.wood > 0.5) r.warned.wood = 0;
}

import type { BuildingType, CastleStructure, GameState } from '../types/game';
import { BUILDING_SPECS } from '../data/gameData';

/** Highest keep level the castle can reach. */
export const MAX_KEEP_LEVEL = 4;

/** Houses (family quarters) allowed inside the walls for each keep level. */
export const KEEP_HOUSE_CAP: Record<number, number> = { 1: 2, 2: 4, 3: 8, 4: 14 };

export function housesAllowedForKeep(keepLevel: number): number {
  const lvl = Math.max(1, Math.min(MAX_KEEP_LEVEL, Math.round(keepLevel)));
  return KEEP_HOUSE_CAP[lvl];
}

export function keepLevelOf(state: Pick<GameState, 'structures'>): number {
  return state.structures.find((s) => s.id === 'keep_main')?.level ?? 1;
}

function builtOfType(state: Pick<GameState, 'structures'>, type: BuildingType): boolean {
  return state.structures.some((s) => s.type === type && s.built && s.hp > 0);
}

function housesBuilt(state: GameState): number {
  return state.builtHouses ?? 0;
}

/** Requirements for the first construction of a building type. */
const FIRST_BUILD: Partial<Record<BuildingType, { keep: number; needs?: BuildingType[] }>> = {
  farm: { keep: 1 },
  lumber: { keep: 1 },
  quarry: { keep: 1 },
  barracks: { keep: 2 },
  forge: { keep: 2 },
  market: { keep: 2 },
  wall: { keep: 2, needs: ['quarry'] },
  gate: { keep: 2, needs: ['quarry'] },
  archer_tower: { keep: 2, needs: ['gate'] },
  mangonel: { keep: 3, needs: ['archer_tower'] },
  oil_trap: { keep: 3, needs: ['archer_tower'] },
};

/** What the keep must have before it can grow to a given level. */
const KEEP_UPGRADE: Record<number, { buildings: BuildingType[]; houses: number }> = {
  2: { buildings: ['farm', 'lumber'], houses: 2 },
  3: { buildings: ['quarry', 'barracks', 'forge'], houses: 4 },
  4: { buildings: ['market'], houses: 8 },
};

/**
 * Returns the reason a structure cannot be built or upgraded right now,
 * or null when the action is allowed (resources are checked separately).
 */
export function getBuildRequirement(state: GameState, s: CastleStructure): string | null {
  const keep = keepLevelOf(state);
  const nameOf = (t: BuildingType) => BUILDING_SPECS[t]?.name ?? t;

  if (s.type === 'keep') {
    const target = s.level + 1;
    if (target > MAX_KEEP_LEVEL) return 'القصبة بلغت أقصى مستوياتها';
    const req = KEEP_UPGRADE[target];
    const missing = req.buildings.filter((t) => !builtOfType(state, t));
    if (missing.length) return `تحتاج ترقية القصبة إلى ${target}: ابنِ ${missing.map(nameOf).join(' و')} أولاً`;
    if (housesBuilt(state) < req.houses) return `تحتاج ترقية القصبة إلى ${target}: ${req.houses} بيوت على الأقل`;
    return null;
  }

  if (!s.built) {
    const req = FIRST_BUILD[s.type];
    if (!req) return null;
    if (keep < req.keep) return `تتطلب القصبة مستوى ${req.keep}`;
    const missing = (req.needs ?? []).filter((t) => !builtOfType(state, t));
    if (missing.length) return `ابنِ ${missing.map(nameOf).join(' و')} أولاً`;
    return null;
  }

  // Upgrades of existing buildings: the keep must be at least the new level
  const target = s.level + 1;
  if (target > s.maxLevel) return null;
  if (keep < Math.min(MAX_KEEP_LEVEL, target)) return `تتطلب القصبة مستوى ${Math.min(MAX_KEEP_LEVEL, target)}`;
  return null;
}

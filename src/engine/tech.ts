import { TECH_BY_ID, TECH_NODES, type TechEffectKey, type TechNode } from '../data/techTree';
import { reserveFactor } from './reserves';
import { isCivicBuilt, popularityProductivity, type CivicId } from './civic';
import { hasDefense, type DefenseId } from './defenses';
import type { GameState, Resources, WorldProductionModifiers } from '../types/game';

export interface ResearchState {
  done: string[];
  active: { id: string; remainingSec: number; totalSec: number } | null;
}

export function ensureResearch(state: GameState): ResearchState {
  if (!state.research) state.research = { done: [], active: null };
  return state.research;
}

/** Sum of all researched bonuses (additive fractions). */
export function getTechBonuses(state: Pick<GameState, 'research'>): Record<TechEffectKey, number> {
  const out: Record<TechEffectKey, number> = {
    food: 0, wood: 0, stone: 0, iron: 0, gold: 0,
    trainSpeed: 0, meleeDmg: 0, archerDmg: 0, towerDmg: 0, repairSpeed: 0,
  };
  for (const id of state.research?.done ?? []) {
    const n = TECH_BY_ID[id];
    if (!n) continue;
    for (const [k, v] of Object.entries(n.effects) as Array<[TechEffectKey, number]>) out[k] += v;
  }
  return out;
}

/** World production modifiers multiplied by researched economy bonuses. */
export function getProductionModifiers(state: GameState): WorldProductionModifiers | undefined {
  const world = state.worldSummary?.modifiers;
  const b = getTechBonuses(state);
  if (!world) return undefined;
  const fStone = reserveFactor(state, 'stone');
  const fIron = reserveFactor(state, 'iron');
  const fWood = reserveFactor(state, 'wood');
  const base: WorldProductionModifiers =
    world;
  const mood = popularityProductivity(state);
  const foodChain = (isCivicBuilt(state, 'mill') ? 1.12 : 1) * (isCivicBuilt(state, 'bakery') ? 1.12 : 1);
  return {
    ...base,
    food: base.food * (1 + b.food) * foodChain * mood,
    wood: base.wood * (1 + b.wood) * fWood * mood,
    stone: base.stone * (1 + b.stone) * fStone * mood,
    // A land with no iron stays without iron even with better furnaces.
    iron: base.iron * (1 + b.iron) * fIron * mood,
    gold: base.gold * (1 + b.gold) * mood,
  };
}

export type TechStatus = 'done' | 'active' | 'available' | 'locked_tier' | 'locked_prereq' | 'locked_building' | 'unaffordable';

export function getKeepLevel(state: GameState): number {
  return state.structures.find((s) => s.id === 'keep_main')?.level ?? 1;
}

export function hasNeededBuilding(state: GameState, node: TechNode): boolean {
  if (!node.needs) return true;
  return node.needs.kind === 'civic'
    ? isCivicBuilt(state, node.needs.id as CivicId)
    : hasDefense(state, node.needs.id as DefenseId);
}

export function getTechStatus(state: GameState, node: TechNode): TechStatus {
  const r = state.research ?? { done: [], active: null };
  if (r.done.includes(node.id)) return 'done';
  if (r.active?.id === node.id) return 'active';
  if (node.requires.some((q) => !r.done.includes(q))) return 'locked_prereq';
  if (getKeepLevel(state) < node.tier) return 'locked_tier';
  if (node.needs && !hasNeededBuilding(state, node)) return 'locked_building';
  const res = state.resources;
  for (const [k, v] of Object.entries(node.cost) as Array<[keyof Resources, number]>) {
    if ((res[k] ?? 0) < v) return 'unaffordable';
  }
  return 'available';
}

export function startResearch(state: GameState, id: string): { ok: boolean; reason?: string } {
  const node = TECH_BY_ID[id];
  if (!node) return { ok: false, reason: 'تقنية غير معروفة' };
  const r = ensureResearch(state);
  if (r.active) return { ok: false, reason: 'هناك بحث جارٍ بالفعل' };
  const status = getTechStatus(state, node);
  if (status === 'done') return { ok: false, reason: 'تم بحثها مسبقاً' };
  if (status === 'locked_prereq') return { ok: false, reason: 'أنهِ التقنيات السابقة أولاً' };
  if (status === 'locked_tier') return { ok: false, reason: `تتطلب قلعة (الحصن) مستوى ${node.tier}` };
  if (status === 'locked_building') return { ok: false, reason: `ابنِ ${node.needs?.label} أولاً` };
  if (status === 'unaffordable') return { ok: false, reason: 'الموارد غير كافية' };
  for (const [k, v] of Object.entries(node.cost) as Array<[keyof Resources, number]>) {
    state.resources[k] -= v;
  }
  r.active = { id, remainingSec: node.researchSec, totalSec: node.researchSec };
  return { ok: true };
}

/** Advance research; returns the node when one just completed. */
export function stepResearch(state: GameState, dt: number): TechNode | null {
  const r = state.research;
  if (!r?.active) return null;
  r.active.remainingSec -= dt;
  if (r.active.remainingSec > 0) return null;
  const node = TECH_BY_ID[r.active.id];
  r.active = null;
  if (node && !r.done.includes(node.id)) r.done.push(node.id);
  return node ?? null;
}

export function describeEffect(node: TechNode): string[] {
  return Object.entries(node.effects).map(([k, v]) => `+${Math.round((v as number) * 100)}% ${k}`);
}

export { TECH_NODES };

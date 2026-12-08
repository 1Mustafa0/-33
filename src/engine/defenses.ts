import type { GameState, Resources } from '../types/game';

export type DefenseId = 'moat' | 'pitch_ditch' | 'stake_pits';

export interface DefenseSpec {
  id: DefenseId;
  name: string;
  desc: string;
  effectText: string;
  cost: Partial<Resources>;
  keepLevel: number;
  requires: DefenseId[];
}

export const DEFENSE_IDS: DefenseId[] = ['stake_pits', 'moat', 'pitch_ditch'];

export const DEFENSE_SPECS: Record<DefenseId, DefenseSpec> = {
  stake_pits: {
    id: 'stake_pits', name: 'حفر الأوتاد',
    desc: 'حفر مموّهة مزروعة بأوتاد مدببة أمام البوابة.',
    effectText: 'تجرح المهاجمين قرب البوابة (حتى 6 ضرر/ثانية تقريباً)',
    cost: { wood: 80, stone: 20 }, keepLevel: 1, requires: [],
  },
  moat: {
    id: 'moat', name: 'الخندق المائي',
    desc: 'خندق عميق مملوء بالماء حول الأسوار يبطئ زحف العدو.',
    effectText: 'العدو أبطأ بنسبة 25% · ضرر الكباش على الأسوار أقل',
    cost: { stone: 160, wood: 60, gold: 80 }, keepLevel: 2, requires: [],
  },
  pitch_ditch: {
    id: 'pitch_ditch', name: 'خندق القطران',
    desc: 'خندق مملوء قطراناً يُشعَل عند اقتراب العدو من البوابة.',
    effectText: 'حرق دوري واسع النطاق عند البوابة (يتطلب الخندق المائي)',
    cost: { stone: 100, wood: 120, gold: 120, iron: 20 }, keepLevel: 3, requires: ['moat'],
  },
};

export function ensureDefenses(state: GameState): DefenseId[] {
  if (!state.defenses) state.defenses = [];
  return state.defenses;
}

export function hasDefense(state: Pick<GameState, 'defenses'>, id: DefenseId): boolean {
  return Boolean(state.defenses?.includes(id));
}

export type DefenseStatus = 'built' | 'locked_keep' | 'locked_prereq' | 'unaffordable' | 'available';

export function getDefenseStatus(state: GameState, id: DefenseId): DefenseStatus {
  const spec = DEFENSE_SPECS[id];
  if (hasDefense(state, id)) return 'built';
  const keep = state.structures.find((s) => s.id === 'keep_main')?.level ?? 1;
  if (spec.requires.some((r) => !hasDefense(state, r))) return 'locked_prereq';
  if (keep < spec.keepLevel) return 'locked_keep';
  for (const [k, v] of Object.entries(spec.cost) as Array<[keyof Resources, number]>) {
    if ((state.resources[k] ?? 0) < v) return 'unaffordable';
  }
  return 'available';
}

export function buildDefense(state: GameState, id: DefenseId): { ok: boolean; reason?: string } {
  const st = getDefenseStatus(state, id);
  if (st === 'built') return { ok: false, reason: 'مبنية بالفعل' };
  if (st === 'locked_prereq') return { ok: false, reason: 'ابنِ الدفاع السابق أولاً' };
  if (st === 'locked_keep') return { ok: false, reason: `تتطلب الحصن مستوى ${DEFENSE_SPECS[id].keepLevel}` };
  if (st === 'unaffordable') return { ok: false, reason: 'الموارد غير كافية' };
  for (const [k, v] of Object.entries(DEFENSE_SPECS[id].cost) as Array<[keyof Resources, number]>) {
    state.resources[k] -= v;
  }
  ensureDefenses(state).push(id);
  return { ok: true };
}

/** Enemy speed multiplier from the moat. */
export function enemySpeedFactor(state: Pick<GameState, 'defenses'>): number {
  return hasDefense(state, 'moat') ? 0.75 : 1;
}

/** Gate-zone damage per second to enemies within the kill zone (sim coords). */
export const GATE_ZONE = { x: 500, y: 500 };

export function stepGateDefenses(
  state: GameState,
  dt: number,
  enemies: Array<{ x: number; y: number; hp: number; hitFlash?: number }>,
  onPitchFire?: () => void,
): void {
  if (enemies.length === 0) return;
  if (hasDefense(state, 'stake_pits')) {
    for (const e of enemies) {
      if (Math.hypot(e.x - GATE_ZONE.x, e.y - GATE_ZONE.y) <= 110) e.hp -= 6 * dt;
    }
  }
  if (hasDefense(state, 'pitch_ditch')) {
    state.pitchCooldown = (state.pitchCooldown ?? 0) - dt;
    if (state.pitchCooldown <= 0) {
      const hit = enemies.filter((e) => Math.hypot(e.x - GATE_ZONE.x, e.y - GATE_ZONE.y) <= 150);
      if (hit.length > 0) {
        state.pitchCooldown = 5;
        for (const e of hit) {
          e.hp -= 55;
          e.hitFlash = 0.25;
        }
        onPitchFire?.();
      } else {
        state.pitchCooldown = 0;
      }
    }
  }
}

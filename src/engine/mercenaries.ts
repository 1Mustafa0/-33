import type { GameState, Resources, SoldierType } from '../types/game';
import { isCivicBuilt } from './civic';

export type MercId = 'slave' | 'slinger' | 'arab_archer' | 'swordsman' | 'assassin' | 'horse_archer' | 'fire_thrower';

export interface MercSpec {
  id: MercId;
  name: string;
  role: string;
  desc: string;
  baseClass: SoldierType;
  cost: Partial<Resources>;
  hp: number;
  damage: number;
  speed: number;
  range?: number;
  attackInterval?: number;
  /** camp tier needed (1 = camp, 2 = after keep level 3). */
  tier: 1 | 2;
  tunic: string;
  hat: string;
}

export const MERC_SPECS: Record<MercId, MercSpec> = {
  slave: {
    id: 'slave', name: 'عبد مقاتل', role: 'وقود حصار رخيص', desc: 'رخيص وسريع لكن هشّ؛ يحمل نيراناً وفؤوساً.',
    baseClass: 'spearman', cost: { gold: 18 }, hp: 70, damage: 11, speed: 62, tier: 1, tunic: '#8B6B3E', hat: '#C9B28A',
  },
  slinger: {
    id: 'slinger', name: 'قاذف مقلاع', role: 'رامٍ رخيص', desc: 'يقذف الحجارة من بعيد ويتخلّص منه بسهولة.',
    baseClass: 'archer', cost: { gold: 28, stone: 4 }, hp: 62, damage: 12, speed: 50, tier: 1, tunic: '#A6784A', hat: '#E7D9B6',
  },
  arab_archer: {
    id: 'arab_archer', name: 'رامٍ عربي', role: 'رامٍ سريع', desc: 'قوس مركّب أسرع في الإطلاق وأدق تصويباً.',
    baseClass: 'archer', cost: { gold: 55 }, hp: 90, damage: 17, speed: 56, attackInterval: 0.9, tier: 1, tunic: '#0F766E', hat: '#F3EAD8',
  },
  swordsman: {
    id: 'swordsman', name: 'سيّاف', role: 'مشاة ثقيلة', desc: 'سيف معقوف ودرع صغير: قاتل في الاشتباك.',
    baseClass: 'spearman', cost: { gold: 90, iron: 5 }, hp: 210, damage: 30, speed: 50, tier: 1, tunic: '#7C2D12', hat: '#CBD5E1',
  },
  assassin: {
    id: 'assassin', name: 'حشّاش', role: 'قاتل خفي', desc: 'سريع جداً وضربته قاتلة، لكن جسده ضعيف.',
    baseClass: 'spearman', cost: { gold: 120 }, hp: 105, damage: 48, speed: 74, tier: 2, tunic: '#1F2937', hat: '#111827',
  },
  horse_archer: {
    id: 'horse_archer', name: 'فارس رامٍ', role: 'غارات سريعة', desc: 'يرمي من على صهوة الجواد ويضرب وينسحب.',
    baseClass: 'cavalry', cost: { gold: 140, food: 8 }, hp: 125, damage: 24, speed: 92, range: 140, attackInterval: 1.2, tier: 2, tunic: '#B45309', hat: '#F3EAD8',
  },
  fire_thrower: {
    id: 'fire_thrower', name: 'قاذف النار', role: 'ضرر مركّز', desc: 'قدور زيت مشتعل تحرق المهاجمين القريبين.',
    baseClass: 'archer', cost: { gold: 165, wood: 10 }, hp: 110, damage: 34, speed: 44, range: 120, attackInterval: 1.6, tier: 2, tunic: '#B91C1C', hat: '#FCA5A5',
  },
};

export const MERC_IDS = Object.keys(MERC_SPECS) as MercId[];

export const MERC_UPKEEP_GOLD_PER_DAY = 0.5;

export function countMercenaries(state: GameState): number {
  return state.units.filter((u) => u.faction === 'player' && u.merc && u.hp > 0).length;
}

export function mercenaryCap(state: GameState): number {
  const keep = state.structures.find((s) => s.id === 'keep_main')?.level ?? 1;
  return 6 + keep * 4;
}

export function canHireMercenary(state: GameState, id: MercId): { ok: boolean; reason?: string } {
  if (!isCivicBuilt(state, 'mercenary_camp')) return { ok: false, reason: 'ابنِ معسكر المرتزقة أولاً' };
  const spec = MERC_SPECS[id];
  const keep = state.structures.find((s) => s.id === 'keep_main')?.level ?? 1;
  if (spec.tier === 2 && keep < 3) return { ok: false, reason: 'تتطلب الحصن مستوى 3' };
  if (countMercenaries(state) >= mercenaryCap(state)) return { ok: false, reason: 'بلغ الحد الأقصى للمرتزقة' };
  for (const [k, v] of Object.entries(spec.cost) as Array<[keyof Resources, number]>) {
    if ((state.resources[k] ?? 0) < v) return { ok: false, reason: 'الموارد غير كافية' };
  }
  return { ok: true };
}

/** Mercenaries arrive at once: no citizens or weapons needed, only gold (and daily upkeep). */
export function hireMercenary(
  state: GameState,
  id: MercId,
  spawn: (cls: SoldierType, index: number) => GameState['units'][number]
): { ok: boolean; reason?: string } {
  const check = canHireMercenary(state, id);
  if (!check.ok) return check;
  const spec = MERC_SPECS[id];
  for (const [k, v] of Object.entries(spec.cost) as Array<[keyof Resources, number]>) state.resources[k] -= v;
  const u = spawn(spec.baseClass, countMercenaries(state) + state.units.length);
  u.merc = id;
  u.hp = u.maxHp = spec.hp;
  u.damage = spec.damage;
  u.speed = spec.speed;
  if (spec.range) u.range = spec.range;
  if (spec.attackInterval) u.attackInterval = spec.attackInterval;
  u.state = spec.baseClass === 'archer' ? 'garrison' : 'patrol';
  state.units.push(u);
  return { ok: true };
}

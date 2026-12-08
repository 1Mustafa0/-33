import { GAME_BALANCE } from '../config/balance';
import type { GameState, Resources } from '../types/game';

export type CivicId =
  | 'mill' | 'bakery' | 'orchard' | 'dairy' | 'brewery' | 'inn' | 'church'
  | 'fletcher' | 'poleturner' | 'mercenary_camp';

export interface CivicSpec {
  id: CivicId;
  name: string;
  chain: string;
  desc: string;
  effectText: string;
  cost: Partial<Resources>;
  requires: CivicId[];
  needsFarm: boolean;
  keepLevel: number;
}

export const CIVIC_IDS: CivicId[] = [
  'mill', 'bakery', 'orchard', 'dairy', 'brewery', 'inn', 'church', 'fletcher', 'poleturner', 'mercenary_camp',
];

export const CIVIC_SPECS: Record<CivicId, CivicSpec> = {
  mill: {
    id: 'mill', name: 'مطحنة الدقيق', chain: 'الخبز',
    desc: 'تطحن القمح دقيقاً يرفع كفاءة المزارع.',
    effectText: '+12% إنتاج الغذاء · تفتح المخبز',
    cost: { wood: 60, stone: 30 }, requires: [], needsFarm: true, keepLevel: 1,
  },
  bakery: {
    id: 'bakery', name: 'المخبز', chain: 'الخبز',
    desc: 'يخبز الدقيق خبزاً: صنف طعام جديد للرعية.',
    effectText: '+12% غذاء · صنف «الخبز»',
    cost: { wood: 50, stone: 40, gold: 30 }, requires: ['mill'], needsFarm: true, keepLevel: 1,
  },
  orchard: {
    id: 'orchard', name: 'بستان التفاح', chain: 'الفاكهة',
    desc: 'أشجار تفاح تطعم الرعية صنفاً منعشاً.',
    effectText: '+3 غذاء/يوم · صنف «الفاكهة»',
    cost: { wood: 70, gold: 40 }, requires: [], needsFarm: false, keepLevel: 1,
  },
  dairy: {
    id: 'dairy', name: 'مزرعة الألبان', chain: 'اللحوم والألبان',
    desc: 'أبقار وأغنام: جبن ولبن ولحم.',
    effectText: '+3 غذاء/يوم · صنف «الألبان»',
    cost: { wood: 80, stone: 20, gold: 50 }, requires: [], needsFarm: false, keepLevel: 2,
  },
  brewery: {
    id: 'brewery', name: 'مصنع الشراب', chain: 'الترفيه',
    desc: 'يخمّر الشعير شراباً للحانة.',
    effectText: 'يغذّي الحانة',
    cost: { wood: 70, stone: 40, gold: 60 }, requires: [], needsFarm: true, keepLevel: 2,
  },
  inn: {
    id: 'inn', name: 'الحانة', chain: 'الترفيه',
    desc: 'تجمّع الرعية بعد العمل فترتفع المعنويات.',
    effectText: '+12 شعبية',
    cost: { wood: 60, stone: 50, gold: 80 }, requires: ['brewery'], needsFarm: false, keepLevel: 2,
  },
  church: {
    id: 'church', name: 'الكنيسة', chain: 'الإيمان',
    desc: 'مكان للعبادة والسكينة يرفع الرضا.',
    effectText: '+10 شعبية',
    cost: { stone: 120, wood: 50, gold: 150 }, requires: [], needsFarm: false, keepLevel: 2,
  },
  fletcher: {
    id: 'fletcher', name: 'صانع الأقواس والسهام', chain: 'الأسلحة',
    desc: 'ورشة تصنع أقواساً وسهاماً من الخشب.',
    effectText: '+2 سلاح/يوم (يستهلك 2 خشب)',
    cost: { wood: 80, stone: 20, gold: 60 }, requires: [], needsFarm: false, keepLevel: 1,
  },
  poleturner: {
    id: 'poleturner', name: 'صانع الرماح', chain: 'الأسلحة',
    desc: 'نجّار يصنع رماحاً وأعمدة دروع.',
    effectText: '+2 سلاح/يوم (يستهلك 2 خشب)',
    cost: { wood: 80, stone: 20, gold: 60 }, requires: [], needsFarm: false, keepLevel: 1,
  },
  mercenary_camp: {
    id: 'mercenary_camp', name: 'معسكر المرتزقة', chain: 'الجيش',
    desc: 'خيمة قادة المرتزقة العرب: يُجنَّدون بالذهب فوراً.',
    effectText: 'يفتح تجنيد 7 أنواع من المرتزقة',
    cost: { wood: 90, stone: 60, gold: 140 }, requires: [], needsFarm: false, keepLevel: 2,
  },
};

export interface TaxLevel {
  level: number;
  name: string;
  popularity: number;
  goldPerCitizen: number;
}

export const TAX_LEVELS: TaxLevel[] = [
  { level: -1, name: 'منح وهدايا', popularity: 16, goldPerCitizen: -0.18 },
  { level: 0, name: 'بلا ضرائب', popularity: 8, goldPerCitizen: 0 },
  { level: 1, name: 'ضرائب خفيفة', popularity: 0, goldPerCitizen: 0.07 },
  { level: 2, name: 'ضرائب عادية', popularity: -10, goldPerCitizen: 0.15 },
  { level: 3, name: 'ضرائب ثقيلة', popularity: -22, goldPerCitizen: 0.25 },
  { level: 4, name: 'ضرائب قاسية', popularity: -36, goldPerCitizen: 0.38 },
];

export interface PopularityState {
  value: number;
  taxLevel: number;
  built: CivicId[];
  /** Latest explained target (for the UI). */
  target: number;
  breakdown: Array<{ label: string; value: number }>;
  foodTypes: string[];
}

export function ensurePopularity(state: GameState): PopularityState {
  if (!state.popularity) {
    state.popularity = { value: 50, taxLevel: 1, built: [], target: 50, breakdown: [], foodTypes: [] };
    refreshPopularityTarget(state);
    state.popularity.value = state.popularity.target;
  }
  return state.popularity;
}

export function isCivicBuilt(state: GameState, id: CivicId): boolean {
  return Boolean(state.popularity?.built.includes(id));
}

function farmBuilt(state: GameState): boolean {
  return Boolean(state.structures.find((s) => s.id === 'farm_1')?.built);
}

export function getFoodTypes(state: GameState): string[] {
  const out: string[] = [];
  if ((state.resources.food ?? 0) > 0) out.push('القمح');
  if (isCivicBuilt(state, 'mill') && isCivicBuilt(state, 'bakery') && farmBuilt(state)) out.push('الخبز');
  if (isCivicBuilt(state, 'orchard')) out.push('الفاكهة');
  if (isCivicBuilt(state, 'dairy')) out.push('الألبان');
  return out;
}

export function refreshPopularityTarget(state: GameState): void {
  const p = state.popularity!;
  const foodTypes = getFoodTypes(state);
  p.foodTypes = foodTypes;
  const rows: Array<{ label: string; value: number }> = [{ label: 'رضا أساسي', value: 55 }];

  const v = foodTypes.length;
  const foodBonus = v === 0 ? -30 : (v - 1) * 8;
  rows.push({ label: v === 0 ? 'لا طعام للرعية' : `تنوع الطعام (${v})`, value: foodBonus });
  if ((state.resources.food ?? 0) < 15) rows.push({ label: 'نقص المؤن', value: -20 });

  if (isCivicBuilt(state, 'inn') && isCivicBuilt(state, 'brewery')) rows.push({ label: 'الحانة', value: 12 });
  if (isCivicBuilt(state, 'church')) rows.push({ label: 'الكنيسة', value: 10 });

  const unhoused = Math.max(
    0,
    (state.civilianPopulation ?? GAME_BALANCE.startingPopulation) -
      (state.builtHouses ?? GAME_BALANCE.demographics.startingBuiltHouses) * GAME_BALANCE.demographics.membersPerHouse
  );
  if (unhoused > 0) rows.push({ label: `رعية بلا مأوى (${unhoused})`, value: -Math.min(24, unhoused * 4) });

  const tax = TAX_LEVELS.find((t) => t.level === p.taxLevel) ?? TAX_LEVELS[2];
  if (tax.popularity !== 0) rows.push({ label: tax.name, value: tax.popularity });

  if (state.units.some((u) => u.faction === 'enemy' && u.hp > 0)) rows.push({ label: 'الحصار', value: -8 });

  p.breakdown = rows;
  p.target = Math.max(0, Math.min(100, rows.reduce((a, r) => a + r.value, 0)));
}

/** Multiplier on all production from the people's mood. */
export function popularityProductivity(state: Pick<GameState, 'popularity'>): number {
  const v = state.popularity?.value ?? 50;
  if (v < 20) return 0.7;
  if (v < 40) return 0.85;
  if (v >= 90) return 1.15;
  if (v >= 70) return 1.08;
  return 1;
}

/** Births multiplier (and emigration below) used by demographics. */
export function popularityBirthFactor(state: Pick<GameState, 'popularity'>): number {
  const v = state.popularity?.value ?? 50;
  if (v >= 70) return 1.25;
  if (v < 25) return 0.25;
  if (v < 40) return 0.6;
  return 1;
}

export function popularityEmigrationFraction(state: Pick<GameState, 'popularity'>): number {
  const v = state.popularity?.value ?? 50;
  return v < 25 ? 0.025 : 0;
}

export function getCivicStatus(
  state: GameState,
  id: CivicId
): 'built' | 'available' | 'locked_prereq' | 'locked_keep' | 'locked_farm' | 'unaffordable' {
  if (isCivicBuilt(state, id)) return 'built';
  const spec = CIVIC_SPECS[id];
  const keep = state.structures.find((s) => s.id === 'keep_main')?.level ?? 1;
  if (keep < spec.keepLevel) return 'locked_keep';
  if (spec.requires.some((r) => !isCivicBuilt(state, r))) return 'locked_prereq';
  if (spec.needsFarm && !farmBuilt(state)) return 'locked_farm';
  for (const [k, v] of Object.entries(spec.cost) as Array<[keyof Resources, number]>) {
    if ((state.resources[k] ?? 0) < v) return 'unaffordable';
  }
  return 'available';
}

export function buildCivic(state: GameState, id: CivicId): { ok: boolean; reason?: string } {
  const p = ensurePopularity(state);
  const status = getCivicStatus(state, id);
  const spec = CIVIC_SPECS[id];
  if (status === 'built') return { ok: false, reason: 'مبني بالفعل' };
  if (status === 'locked_keep') return { ok: false, reason: `يتطلب الحصن مستوى ${spec.keepLevel}` };
  if (status === 'locked_prereq')
    return { ok: false, reason: `يتطلب أولاً: ${spec.requires.map((r) => CIVIC_SPECS[r].name).join('، ')}` };
  if (status === 'locked_farm') return { ok: false, reason: 'ابنِ المزرعة أولاً' };
  if (status === 'unaffordable') return { ok: false, reason: 'الموارد غير كافية' };
  for (const [k, v] of Object.entries(spec.cost) as Array<[keyof Resources, number]>) state.resources[k] -= v;
  p.built.push(id);
  refreshPopularityTarget(state);
  return { ok: true };
}

export function setTaxLevel(state: GameState, level: number): void {
  const p = ensurePopularity(state);
  if (!TAX_LEVELS.some((t) => t.level === level)) return;
  p.taxLevel = level;
  refreshPopularityTarget(state);
}

/** Once per game day: drift mood toward target, collect taxes, flat food from orchards/dairies. */
export function stepDailyPopularity(state: GameState, onChronicle?: (text: string) => void): void {
  const p = ensurePopularity(state);
  const before = p.value;
  refreshPopularityTarget(state);
  const step = 6;
  if (p.value < p.target) p.value = Math.min(p.target, p.value + step);
  else if (p.value > p.target) p.value = Math.max(p.target, p.value - step);

  const pop = state.civilianPopulation ?? GAME_BALANCE.startingPopulation;
  const tax = TAX_LEVELS.find((t) => t.level === p.taxLevel) ?? TAX_LEVELS[2];
  const goldDelta = pop * tax.goldPerCitizen;
  state.resources.gold = Math.max(0, state.resources.gold + goldDelta);

  // Weapon workshops turn wood into spears/bows for the barracks
  const inv = state.workshopInventory;
  if (inv) {
    for (const id of ['fletcher', 'poleturner'] as const) {
      if (isCivicBuilt(state, id) && state.resources.wood >= 2) {
        state.resources.wood -= 2;
        inv.forgedWeapons += 2;
      }
    }
  }
  // Mercenary wages
  const mercs = state.units.filter((u) => u.faction === 'player' && u.merc && u.hp > 0).length;
  if (mercs > 0) {
    const wages = mercs * 0.5;
    if (state.resources.gold >= wages) state.resources.gold -= wages;
    else {
      state.resources.gold = 0;
      state.morale = Math.max(0, state.morale - 2);
      onChronicle?.('المرتزقة لم يتقاضوا أجورهم وبدأ التذمّر في صفوفهم!');
    }
  }

  if (isCivicBuilt(state, 'orchard')) state.resources.food += 3;
  if (isCivicBuilt(state, 'dairy')) state.resources.food += 3;

  if (before >= 25 && p.value < 25) onChronicle?.('الرعية غاضبة وبعضهم يفكّر في الرحيل! خفّض الضرائب أو حسّن الطعام.');
  else if (before < 70 && p.value >= 70) onChronicle?.('الرعية سعيدة بحكمك: المواليد والإنتاج في ازدياد.');
}

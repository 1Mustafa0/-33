import type { Resources } from '../types/game';

export type TechBranch = 'economy' | 'military' | 'defense';

export type TechEffectKey =
  | 'food'
  | 'wood'
  | 'stone'
  | 'iron'
  | 'gold'
  | 'trainSpeed'
  | 'meleeDmg'
  | 'archerDmg'
  | 'towerDmg'
  | 'repairSpeed';

export type TechEffects = Partial<Record<TechEffectKey, number>>;

export interface TechBuildingNeed {
  kind: 'civic' | 'defense';
  id: string;
  label: string;
}

export interface TechNode {
  id: string;
  branch: TechBranch;
  /** 1..4 — needs the keep at this level before research can start. */
  tier: 1 | 2 | 3 | 4;
  /** Column inside the branch (0..2) used for layout. */
  col: number;
  name: string;
  desc: string;
  icon: string;
  requires: string[];
  /** A building that must be standing before this can be researched. */
  needs?: TechBuildingNeed;
  cost: Partial<Resources>;
  researchSec: number;
  /** Fractional bonuses, e.g. 0.15 = +15%. */
  effects: TechEffects;
}

export const TECH_BRANCHES: Record<TechBranch, { name: string; color: string; blurb: string }> = {
  economy: { name: 'الاقتصاد', color: '#34D399', blurb: 'إنتاج أعلى للموارد' },
  military: { name: 'الجيش', color: '#F87171', blurb: 'جنود أسرع تدريباً وأقوى ضرباً' },
  defense: { name: 'التحصين', color: '#60A5FA', blurb: 'أبراج وأسوار أصلب' },
};

export const TECH_EFFECT_LABELS: Record<TechEffectKey, string> = {
  food: 'إنتاج الغذاء',
  wood: 'إنتاج الخشب',
  stone: 'إنتاج الحجر',
  iron: 'إنتاج الحديد',
  gold: 'إيراد الذهب',
  trainSpeed: 'سرعة التدريب',
  meleeDmg: 'ضرر المشاة والفرسان',
  archerDmg: 'ضرر الرماة',
  towerDmg: 'ضرر الأبراج والمنجنيق',
  repairSpeed: 'سرعة الترميم',
};

export const TECH_NODES: TechNode[] = [
  // ───── الاقتصاد ─────
  { id: 'eco_plow', branch: 'economy', tier: 1, col: 0, name: 'المحراث الحديدي', icon: 'wheat',
    desc: 'محاريث أعمق تضاعف غلة الحقول.', requires: [], cost: { wood: 60, stone: 20, gold: 40 }, researchSec: 35,
    effects: { food: 0.15 } },
  { id: 'eco_saw', branch: 'economy', tier: 1, col: 1, name: 'المنشار الإطاري', icon: 'axe',
    desc: 'قطع الأخشاب أسرع بجهد أقل.', requires: [], cost: { wood: 40, stone: 30, gold: 40 }, researchSec: 35,
    effects: { wood: 0.15 } },
  { id: 'eco_rotation', branch: 'economy', tier: 2, col: 0, name: 'الدورة الزراعية', icon: 'sprout',
    desc: 'تناوب المحاصيل مع مخبز يستهلك الفائض يحفظ الخصوبة.', requires: ['eco_plow'],
    needs: { kind: 'civic', id: 'bakery', label: 'المخبز' },
    cost: { wood: 90, stone: 60, gold: 90 }, researchSec: 55,
    effects: { food: 0.2 } },
  { id: 'eco_crane', branch: 'economy', tier: 2, col: 1, name: 'رافعة المحجر', icon: 'pickaxe',
    desc: 'رافعات خشبية لنقل الكتل الحجرية والخامات.', requires: ['eco_saw'],
    cost: { wood: 110, stone: 40, gold: 90 }, researchSec: 55,
    effects: { stone: 0.2, iron: 0.15 } },
  { id: 'eco_guild', branch: 'economy', tier: 4, col: 1, name: 'نقابات الحرفيين', icon: 'crown',
    desc: 'تجتمع النقابات في الحانة وترفع كل إنتاج المملكة.', requires: ['eco_rotation', 'eco_crane'],
    needs: { kind: 'civic', id: 'inn', label: 'الحانة' },
    cost: { wood: 220, stone: 200, gold: 300, iron: 40 }, researchSec: 110,
    effects: { food: 0.1, wood: 0.1, stone: 0.1, iron: 0.1, gold: 0.2 } },

  // ───── الجيش ─────
  { id: 'mil_drill', branch: 'military', tier: 1, col: 0, name: 'التدريب الأساسي', icon: 'drum',
    desc: 'طوابير وتمارين يومية تسرّع الإعداد.', requires: [], cost: { wood: 30, stone: 20, gold: 60 }, researchSec: 35,
    effects: { trainSpeed: 0.25 } },
  { id: 'mil_whet', branch: 'military', tier: 1, col: 1, name: 'رماح ونصال مشحوذة', icon: 'sword',
    desc: 'صانع الرماح يمدّ الجيش بأسلحة أحدّ وأفتك.', requires: [],
    needs: { kind: 'civic', id: 'poleturner', label: 'صانع الرماح' },
    cost: { wood: 20, stone: 10, gold: 70, iron: 5 }, researchSec: 35,
    effects: { meleeDmg: 0.15 } },
  { id: 'mil_bow', branch: 'military', tier: 2, col: 2, name: 'الأقواس المركّبة', icon: 'bow',
    desc: 'صانع الأقواس يصنع أقواساً قرنية أبعد مدىً وأقوى اختراقاً.', requires: ['mil_drill'],
    needs: { kind: 'civic', id: 'fletcher', label: 'صانع الأقواس' },
    cost: { wood: 90, stone: 20, gold: 120, iron: 10 }, researchSec: 55,
    effects: { archerDmg: 0.25 } },
  { id: 'mil_plate', branch: 'military', tier: 3, col: 1, name: 'دروع الصفائح', icon: 'shield',
    desc: 'خبرة قادة المرتزقة تمنح المشاة دروعاً فولاذية.', requires: ['mil_whet', 'mil_drill'],
    needs: { kind: 'civic', id: 'mercenary_camp', label: 'معسكر المرتزقة' },
    cost: { wood: 80, stone: 60, gold: 180, iron: 40 }, researchSec: 80,
    effects: { meleeDmg: 0.2, trainSpeed: 0.1 } },
  { id: 'mil_guard', branch: 'military', tier: 4, col: 1, name: 'الحرس الملكي', icon: 'crown',
    desc: 'نخبة مقاتلة ترفع قوة الجيش كله.', requires: ['mil_plate', 'mil_bow'],
    cost: { wood: 160, stone: 120, gold: 320, iron: 80 }, researchSec: 110,
    effects: { meleeDmg: 0.25, archerDmg: 0.25, trainSpeed: 0.25 } },

  // ───── التحصين ─────
  { id: 'def_mason', branch: 'defense', tier: 1, col: 1, name: 'فرق الترميم', icon: 'hammer',
    desc: 'بنّاؤون جاهزون لإصلاح الأسوار بعد كل هجوم.', requires: [], cost: { wood: 60, stone: 60, gold: 40 }, researchSec: 35,
    effects: { repairSpeed: 0.25 } },
  { id: 'def_tower', branch: 'defense', tier: 2, col: 0, name: 'أبراج معزّزة', icon: 'tower',
    desc: 'منصات أصلب وحوامل أدق، مع حفر أوتاد تعطّل المهاجمين.', requires: ['def_mason'],
    needs: { kind: 'defense', id: 'stake_pits', label: 'حفر الأوتاد' },
    cost: { wood: 110, stone: 130, gold: 110 }, researchSec: 55,
    effects: { towerDmg: 0.2 } },
  { id: 'def_siege', branch: 'defense', tier: 2, col: 2, name: 'هندسة الحصار', icon: 'gear',
    desc: 'الخندق المائي يتيح ورش ترميم أسرع تحت النار.', requires: ['def_mason'],
    needs: { kind: 'defense', id: 'moat', label: 'الخندق المائي' },
    cost: { wood: 100, stone: 140, gold: 100 }, researchSec: 55,
    effects: { repairSpeed: 0.4 } },
  { id: 'def_oil', branch: 'defense', tier: 3, col: 0, name: 'ذخائر محسّنة', icon: 'flask',
    desc: 'قطران وزيت وقذائف أشد فتكاً بالمهاجمين.', requires: ['def_tower'],
    needs: { kind: 'defense', id: 'pitch_ditch', label: 'خندق القطران' },
    cost: { wood: 120, stone: 150, gold: 180, iron: 30 }, researchSec: 80,
    effects: { towerDmg: 0.25 } },
  { id: 'def_fortress', branch: 'defense', tier: 4, col: 1, name: 'الحصن المنيع', icon: 'castle',
    desc: 'بصلوات الكنيسة وتحصين شامل: أبراج أقوى وترميم فوري.', requires: ['def_oil', 'def_siege'],
    needs: { kind: 'civic', id: 'church', label: 'الكنيسة' },
    cost: { wood: 200, stone: 300, gold: 300, iron: 60 }, researchSec: 110,
    effects: { towerDmg: 0.3, repairSpeed: 0.5 } },
];

export const TECH_BY_ID: Record<string, TechNode> = Object.fromEntries(TECH_NODES.map((n) => [n.id, n]));

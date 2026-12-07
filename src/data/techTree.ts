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
    desc: 'تناوب المحاصيل يحفظ خصوبة التربة.', requires: ['eco_plow'], cost: { wood: 90, stone: 60, gold: 90 }, researchSec: 55,
    effects: { food: 0.2 } },
  { id: 'eco_crane', branch: 'economy', tier: 2, col: 1, name: 'رافعة المحجر', icon: 'pickaxe',
    desc: 'رافعات خشبية لنقل الكتل الحجرية.', requires: ['eco_saw'], cost: { wood: 110, stone: 40, gold: 90 }, researchSec: 55,
    effects: { stone: 0.2 } },
  { id: 'eco_bank', branch: 'economy', tier: 2, col: 2, name: 'بيوت الصرافة', icon: 'coins',
    desc: 'تجار الصرافة يرفعون عوائد السوق.', requires: ['eco_saw'], cost: { wood: 60, stone: 60, gold: 130 }, researchSec: 55,
    effects: { gold: 0.2 } },
  { id: 'eco_blast', branch: 'economy', tier: 3, col: 1, name: 'الأفران العالية', icon: 'flame',
    desc: 'أفران ضخمة تصهر الحديد بكفاءة.', requires: ['eco_crane'], cost: { wood: 140, stone: 120, gold: 160, iron: 20 }, researchSec: 80,
    effects: { iron: 0.3 } },
  { id: 'eco_guild', branch: 'economy', tier: 4, col: 1, name: 'نقابات الحرفيين', icon: 'crown',
    desc: 'نقابات منظمة ترفع كل إنتاج المملكة.', requires: ['eco_blast', 'eco_rotation'], cost: { wood: 220, stone: 200, gold: 300, iron: 40 }, researchSec: 110,
    effects: { food: 0.1, wood: 0.1, stone: 0.1, iron: 0.1, gold: 0.1 } },

  // ───── الجيش ─────
  { id: 'mil_drill', branch: 'military', tier: 1, col: 0, name: 'التدريب الأساسي', icon: 'drum',
    desc: 'طوابير وتمارين يومية تسرّع الإعداد.', requires: [], cost: { wood: 30, stone: 20, gold: 60 }, researchSec: 35,
    effects: { trainSpeed: 0.2 } },
  { id: 'mil_whet', branch: 'military', tier: 1, col: 1, name: 'نصال مشحوذة', icon: 'sword',
    desc: 'سيوف ورماح أحدّ وأفتك.', requires: [], cost: { wood: 20, stone: 10, gold: 70, iron: 5 }, researchSec: 35,
    effects: { meleeDmg: 0.15 } },
  { id: 'mil_barracks', branch: 'military', tier: 2, col: 0, name: 'ثكنات منظّمة', icon: 'tent',
    desc: 'مهاجع ومخازن عتاد تختصر وقت التدريب.', requires: ['mil_drill'], cost: { wood: 100, stone: 70, gold: 120 }, researchSec: 55,
    effects: { trainSpeed: 0.25 } },
  { id: 'mil_bow', branch: 'military', tier: 2, col: 2, name: 'الأقواس المركّبة', icon: 'bow',
    desc: 'أقواس قرنية أبعد مدىً وأقوى اختراقاً.', requires: ['mil_whet'], cost: { wood: 90, stone: 20, gold: 120, iron: 10 }, researchSec: 55,
    effects: { archerDmg: 0.2 } },
  { id: 'mil_plate', branch: 'military', tier: 3, col: 1, name: 'دروع الصفائح', icon: 'shield',
    desc: 'دروع فولاذية تمنح المشاة صلابة أعلى.', requires: ['mil_barracks', 'mil_whet'], cost: { wood: 80, stone: 60, gold: 180, iron: 40 }, researchSec: 80,
    effects: { meleeDmg: 0.2 } },
  { id: 'mil_marksman', branch: 'military', tier: 3, col: 2, name: 'فن الرماية الملكي', icon: 'target',
    desc: 'رماة مدرّبون على الإصابة من أبعد مدى.', requires: ['mil_bow'], cost: { wood: 110, stone: 40, gold: 170, iron: 30 }, researchSec: 80,
    effects: { archerDmg: 0.25 } },
  { id: 'mil_guard', branch: 'military', tier: 4, col: 1, name: 'الحرس الملكي', icon: 'crown',
    desc: 'نخبة مقاتلة ترفع قوة الجيش كله.', requires: ['mil_plate', 'mil_marksman'], cost: { wood: 160, stone: 120, gold: 320, iron: 80 }, researchSec: 110,
    effects: { meleeDmg: 0.25, archerDmg: 0.25, trainSpeed: 0.25 } },

  // ───── التحصين ─────
  { id: 'def_mason', branch: 'defense', tier: 1, col: 1, name: 'فرق الترميم', icon: 'hammer',
    desc: 'بنّاؤون جاهزون لإصلاح الأسوار بعد كل هجوم.', requires: [], cost: { wood: 60, stone: 60, gold: 40 }, researchSec: 35,
    effects: { repairSpeed: 0.25 } },
  { id: 'def_tower', branch: 'defense', tier: 2, col: 0, name: 'أبراج معزّزة', icon: 'tower',
    desc: 'منصات أصلب وحوامل أدق للأبراج.', requires: ['def_mason'], cost: { wood: 110, stone: 130, gold: 110 }, researchSec: 55,
    effects: { towerDmg: 0.15 } },
  { id: 'def_siege', branch: 'defense', tier: 2, col: 2, name: 'هندسة الحصار', icon: 'gear',
    desc: 'ورش هندسية تسرّع الإصلاح تحت النار.', requires: ['def_mason'], cost: { wood: 100, stone: 140, gold: 100 }, researchSec: 55,
    effects: { repairSpeed: 0.35 } },
  { id: 'def_oil', branch: 'defense', tier: 3, col: 0, name: 'ذخائر محسّنة', icon: 'flask',
    desc: 'زيت وقذائف أشد فتكاً بالمهاجمين.', requires: ['def_tower'], cost: { wood: 120, stone: 150, gold: 180, iron: 30 }, researchSec: 80,
    effects: { towerDmg: 0.2 } },
  { id: 'def_fortress', branch: 'defense', tier: 4, col: 1, name: 'الحصن المنيع', icon: 'castle',
    desc: 'تحصين شامل: أبراج أقوى وترميم فوري.', requires: ['def_oil', 'def_siege'], cost: { wood: 200, stone: 300, gold: 300, iron: 60 }, researchSec: 110,
    effects: { towerDmg: 0.3, repairSpeed: 0.5 } },
];

export const TECH_BY_ID: Record<string, TechNode> = Object.fromEntries(TECH_NODES.map((n) => [n.id, n]));

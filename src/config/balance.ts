import type { BuildingType, ResourceKey, Resources, SoldierType } from '../types/game';

export const GAME_BALANCE = {
  // Timing
  dayDurationSec: 10, // يوم اللعبة = 10 ثوانٍ
  combatStepSec: 1, // القتال يُحسب كل ثانية

  // Workers, Population, Families & Housing Equations
  totalWorkers: 40,
  startingPopulation: 44, // 40 assigned workers + 4 free townsfolk ready for work or recruitment
  basePopulationCap: 48,
  populationCapPerKeepLevel: 8,
  demographics: {
    membersPerHouse: 6, // كل 6 أفراد من الرعية يحتاجون بيتاً واحداً: بيوت مطلوبة = ceil(رعية / 6)
    startingBuiltHouses: 7, // 7 × 6 = 42 سعة أولية مقابل 44 من الرعية (عجز مبدئي بيت واحد لتوضيح الحاجة)
    maxHouses: 14, // أقصى عدد مخططات بيوت في الساحة الموسعة (سعة 84 فرداً)
    houseBuildCost: { wood: 45, stone: 20 } satisfies Partial<Resources>, // البناء بالمواد فقط؛ الذهب للتجارة
    royalFamilyCount: 5, // أفراد العائلة الحاكمة المقيمة في القصبة الملكية
    baseDailyBirthFraction: 0.024, // معدل التكاثر الأساسي اليومي لكل فرد
    naturalDeathFraction: 0.006, // معدل الوفاة الطبيعية اليومي
    exposureDeathPerUnhoused: 0.045, // وفيات يومية إضافية لكل فرد بلا مأوى
    unhousedBirthPenaltyEach: 0.1, // كل فرد بلا مأوى يُنقص المواليد 10%
    unhousedBirthFloor: 0.25, // لا تقل المواليد عن 25% حتى لا يحدث انهيار سكاني حلزوني
    famineDeathFraction: 0.055, // وفيات يومية عند انعدام المؤن تماماً
    lowFoodDeathFraction: 0.015, // وفيات سوء التغذية عند انخفاض المؤن دون 15
    siegeStressDeathFraction: 0.008, // إجهاد الحصار اليومي
    lowMoraleDeathFraction: 0.012, // وفيات الإهمال عند انهيار المعنويات دون 35
    wellSanitationFactor: 0.7, // بئر الساحة يقلص الوفيات الطبيعية والعراء بنسبة 30%
  },
  workerFoodPerDay: 0.5,
  facilityBaseCapacity: 30,
  facilityCapacityPerLevel: 10,
  facilityOutputBonusPerLevel: 0.15, // كل مستوى فوق الأول يزيد إنتاج عمال المنشأة 15%

  // Starting Resources (Section 3)
  startingResources: {
    food: 300,
    wood: 250,
    stone: 200,
    iron: 40,
    gold: 200,
  } satisfies Resources,

  // Starting Worker Distribution (Section 3)
  startingWorkers: {
    farm: 20,
    market: 12,
    lumber: 5,
    quarry: 3,
    forge: 0,
  } as Record<'farm' | 'market' | 'lumber' | 'quarry' | 'forge', number>,

  // Production per worker per game day (Section 3)
  productionPerWorkerPerDay: {
    farm: { resource: 'food' as ResourceKey, amount: 3, woodCostPerUnit: 0 },
    quarry: { resource: 'stone' as ResourceKey, amount: 1.5, woodCostPerUnit: 0 },
    lumber: { resource: 'wood' as ResourceKey, amount: 2, woodCostPerUnit: 0 },
    forge: { resource: 'iron' as ResourceKey, amount: 1, woodCostPerUnit: 1 },
    market: { resource: 'gold' as ResourceKey, amount: 2, woodCostPerUnit: 0 },
  },

  // Morale & Shortage (Section 3)
  startingMorale: 100,
  shortageMoraleDropPerDay: 10,
  recoveryMoraleGainPerDay: 4,
  moraleWarningThreshold: 55,
  moraleDesertionThreshold: 40,
  desertionSoldiersPerDay: 1, // soldiers who leave per game day while morale is under the threshold

  // Top Bar Resource Safety Alerts
  resourceSafety: {
    dailyConsumptionRatio: 0.2, // 20% من الاستهلاك اليومي
    minimumFloors: {
      food: 10,
      gold: 5,
      wood: 15,
      stone: 15,
      iron: 8,
    } satisfies Record<ResourceKey, number>,
  },

  // Building stats (HP, build/upgrade costs, max level) are defined once, in data/gameData.ts BUILDING_SPECS.
  // A second, unused copy used to live here with different numbers and was removed to avoid confusion.

  // Soldiers (Section 4) — logically linked to manpower, forged weapons/tools, gold, materials & provisions
  soldiers: {
    spearman: {
      name: 'حرس الرماح',
      startingCount: 15,
      trainCost: { gold: 25, wood: 5, food: 5 } satisfies Partial<Resources>,
      weaponsRequired: 1,
      toolsRequired: 0,
      populationCost: 1,
      dailyUpkeep: { food: 1, gold: 0.5 },
      hp: 150,
      attack: 18,
      speed: 48,
      range: 28,
      attackIntervalSec: 1,
      counterTarget: 'cavalry',
      weakAgainst: 'archer',
    },
    archer: {
      name: 'رماة الأسهم',
      startingCount: 10,
      trainCost: { gold: 25, wood: 15, food: 5 } satisfies Partial<Resources>,
      weaponsRequired: 1,
      toolsRequired: 0,
      populationCost: 1,
      dailyUpkeep: { food: 1, gold: 0.6 },
      hp: 95,
      attack: 20,
      speed: 44,
      range: 220,
      attackIntervalSec: 1.2,
      counterTarget: 'infantry',
      weakAgainst: 'melee',
    },
    cavalry: {
      name: 'الفرسان',
      startingCount: 3,
      trainCost: { gold: 80, iron: 5, food: 10 } satisfies Partial<Resources>,
      weaponsRequired: 2,
      toolsRequired: 0,
      populationCost: 1,
      dailyUpkeep: { food: 2, gold: 1.5 },
      hp: 230,
      attack: 34,
      speed: 86,
      range: 34,
      attackIntervalSec: 1,
      counterTarget: 'battering_ram',
      weakAgainst: 'spearman',
    },
    engineer: {
      name: 'المهندسون',
      startingCount: 3,
      trainCost: { gold: 35, wood: 10, food: 5 } satisfies Partial<Resources>,
      weaponsRequired: 0,
      toolsRequired: 2,
      populationCost: 1,
      dailyUpkeep: { food: 1, gold: 1 },
      hp: 110,
      attack: 5,
      speed: 52,
      range: 36,
      attackIntervalSec: 1,
      repairHpPerSec: 4,
      repairHpUnderFirePerSec: 2,
      hpPerStone: 20,
      counterTarget: 'none',
      weakAgainst: 'all',
    },
  } satisfies Record<
    SoldierType,
    {
      name: string;
      startingCount: number;
      trainCost: Partial<Resources>;
      weaponsRequired: number;
      toolsRequired: number;
      populationCost: number;
      dailyUpkeep: { food: number; gold: number };
      hp: number;
      attack: number;
      speed: number;
      range: number;
      attackIntervalSec: number;
      counterTarget: string;
      weakAgainst: string;
      repairHpPerSec?: number;
      repairHpUnderFirePerSec?: number;
      hpPerStone?: number;
    }
  >,

  // Combat & Counter Multipliers (Section 4)
  combat: {
    advantageMultiplier: 1.5,
    disadvantageMultiplier: 0.75,
    neutralMultiplier: 1.0,
    wallArcherCoverReduction: 0.5,
    sallyGateOpenSec: 8,
    enemyRetreatLossRatio: 0.5,
  },

  // Trade Base Prices (Section 6)
  trade: {
    baseGoldPrices: {
      food: 1,
      wood: 1.5,
      stone: 2,
      iron: 4,
      gold: 1,
    } satisfies Record<ResourceKey, number>,
    // Caravans pay back a share of the cargo's gold value (see engine/trade.ts). The best possible
    // rate is capped at 1.0 so that no chain of caravans can ever create resources from nothing.
    caravan: {
      baseRate: 0.7,
      tradeTreatyBonus: 0.05,
      allianceBonus: 0.05,
      scarceGiveBonus: 0.1, // the partner is short of what you send
      specialtyReceiveBonus: 0.1, // you take the partner's specialty
      maxRate: 1.0,
    },
  },

  // Diplomacy Thresholds (Section 7)
  diplomacy: {
    thresholds: {
      peace: 0,
      trade: 20,
      tech: 40,
      alliance: 60,
    },
    breachPenalties: {
      peace: -50,
      trade: -20,
      tech: -30,
      alliance: -60,
    },
    betrayalPenalty: -30,
    counterOfferWindow: 15,
    maxGiftBonus: 15,
    giftGoldPerPoint: 10,
  },

  // Section 9: Military Power Page & Army Index (comparison index only, never drives combat outcomes)
  militaryPower: {
    soldierPoints: {
      spearman: 5,
      archer: 6,
      cavalry: 15,
      engineer: 0,
    } satisfies Record<SoldierType, number>,
    upgradePointMultiplier: 1.4,
    moraleBase: 0.5,
    moraleDivisor: 200,
    scoutRangeUncertainty: {
      baseRatio: 0.25, // ±25% default estimate band
      perAllyReduction: 0.08, // narrows with allied kingdoms / shared scouts
      minRatio: 0.08,
    },
    threatThresholds: {
      mediumRatio: 1.0, // >= 1x Army Index => متوسط
      highRatio: 2.0, // > 2x Army Index => مرتفع
    },
    enemyStrengthToIndexFactor: 2.2, // maps kingdom raid strength onto the same Army Index comparison scale
  },

  // Offensive Military Campaigns against Neighboring Castles
  campaign: {
    travelDurationSec: 8, // زمن المسير ذهاباً ومثله إياباً
    provisionsPerSoldier: {
      food: 2.5,
      gold: 1.2,
    },
    carryCapacity: {
      spearman: 14,
      archer: 9,
      cavalry: 24,
      engineer: 12,
    } satisfies Record<SoldierType, number>,
    warDeclarationRelationPenalty: -35,
    retreatPenaltyRatio: 0.12, // خسارة محدودة عند الانسحاب المنظم تحت النار
    conquestLootCooldownDays: 3,
    occupationGarrisonRatio: 0.2,
    occupyImmediateLootRatio: 0.4,
    dailyTributeGold: 18,
    dailyTributeSpecialty: 12,
    // كل جندي مرابط في قلعة محتلة يأكل ويتقاضى راتباً من خزينتك (سابقاً كانت الحامية تُكلّف 0)
    garrisonUpkeepPerSoldier: { food: 1, gold: 0.5 },
  },
} as const;

export type EconomicBuildingType = Extract<
  BuildingType,
  'farm' | 'quarry' | 'lumber' | 'forge' | 'market'
>;

import { GAME_BALANCE, type EconomicBuildingType } from '../config/balance';
import type {
  Kingdom,
  ResourceKey,
  Resources,
  SoldierType,
  WorldProductionModifiers,
  WorldSummary,
} from '../types/game';

export interface FacilityWorkerState {
  id: string;
  type: EconomicBuildingType;
  level: number;
  built: boolean;
  hp: number;
  workers: number;
  lockedByPlayer: boolean;
}

export interface EconomyBreakdown {
  grossIncomePerDay: Resources;
  workerFoodUpkeepPerDay: number;
  armyFoodUpkeepPerDay: number;
  armyGoldUpkeepPerDay: number;
  /** Upkeep of soldiers stationed in occupied castles (kingdom.garrisonAssigned). */
  garrisonFoodUpkeepPerDay: number;
  garrisonGoldUpkeepPerDay: number;
  woodConsumedByForgePerDay: number;
  netPerDay: Resources;
  totalAssignedWorkers: number;
  idleWorkers: number;
}

export function getFacilityCapacity(level: number): number {
  return (
    GAME_BALANCE.facilityBaseCapacity +
    Math.max(0, level - 1) * GAME_BALANCE.facilityCapacityPerLevel
  );
}

/** Output multiplier earned by upgrading an economic facility (level 1 = ×1). */
export function getFacilityOutputMultiplier(level: number): number {
  return 1 + Math.max(0, level - 1) * GAME_BALANCE.facilityOutputBonusPerLevel;
}

export interface FacilitySourceStatus {
  canExtractRaw: boolean;
  canOperate: boolean;
  multiplier: number;
  mode: 'active_extraction' | 'imported_smithing' | 'no_source';
  sourceSummaryAr: string;
  warningAr?: string;
}

export function getFacilitySourceStatus(
  type: EconomicBuildingType,
  worldSummary?: WorldSummary,
  resources?: Resources
): FacilitySourceStatus {
  const k = worldSummary?.nearbyCounts;
  const mods = worldSummary?.modifiers;

  if (type === 'farm') {
    if (!worldSummary || !k || !mods) {
      return {
        canExtractRaw: true,
        canOperate: true,
        multiplier: 1,
        mode: 'active_extraction',
        sourceSummaryAr: 'سهول القمح ومصائد السمك المحيطة',
      };
    }
    const wheat = k.wheat ?? 0;
    const fish = k.fish ?? 0;
    const hasSource = wheat > 0 || fish > 0;
    return hasSource
      ? {
          canExtractRaw: true,
          canOperate: true,
          multiplier: mods.food,
          mode: 'active_extraction',
          sourceSummaryAr: `سهول القمح (${wheat}) · مصائد السمك (${fish})`,
        }
      : {
          canExtractRaw: false,
          canOperate: false,
          multiplier: 0,
          mode: 'no_source',
          sourceSummaryAr: 'لا توجد سهول قمح أو مصائد سمك بأرض قلعتك',
          warningAr: 'استخراج الغذاء متوقف لغياب القمح والسمك محلياً؛ استورد المؤن عبر التجارة.',
        };
  }

  if (type === 'lumber') {
    if (!worldSummary || !k || !mods) {
      return {
        canExtractRaw: true,
        canOperate: true,
        multiplier: 1,
        mode: 'active_extraction',
        sourceSummaryAr: 'الغابات المحيطة بالقلعة',
      };
    }
    const wood = k.wood ?? 0;
    return wood > 0
      ? {
          canExtractRaw: true,
          canOperate: true,
          multiplier: mods.wood,
          mode: 'active_extraction',
          sourceSummaryAr: `مواقع الغابات (${wood} موقع)`,
        }
      : {
          canExtractRaw: false,
          canOperate: false,
          multiplier: 0,
          mode: 'no_source',
          sourceSummaryAr: 'لا توجد غابات أخشاب بأرض قلعتك',
          warningAr: 'التحطيب متوقف لعدم وجود غابات في نطاق قلعتك؛ استورد الخشب بالتجارة.',
        };
  }

  if (type === 'quarry') {
    if (!worldSummary || !k || !mods) {
      return {
        canExtractRaw: true,
        canOperate: true,
        multiplier: 1,
        mode: 'active_extraction',
        sourceSummaryAr: 'تلال الحجر وضفاف الطين المحيطة',
      };
    }
    const stone = k.stone ?? 0;
    const clay = k.clay ?? 0;
    const hasSource = stone > 0 || clay > 0;
    return hasSource
      ? {
          canExtractRaw: true,
          canOperate: true,
          multiplier: mods.stone,
          mode: 'active_extraction',
          sourceSummaryAr: `تلال الحجر (${stone}) · ضفاف الطين (${clay})`,
        }
      : {
          canExtractRaw: false,
          canOperate: false,
          multiplier: 0,
          mode: 'no_source',
          sourceSummaryAr: 'لا توجد تلال صخرية أو طين بأرض قلعتك',
          warningAr: 'التعدين الحجري متوقف لعدم وجود تلال صخرية أو طين؛ استورد الحجر بالتجارة.',
        };
  }

  if (type === 'forge') {
    const ironStock = resources?.iron ?? 0;
    if (!worldSummary || !k || !mods) {
      return {
        canExtractRaw: true,
        canOperate: true,
        multiplier: 1,
        mode: 'active_extraction',
        sourceSummaryAr: 'عروق الحديد الجبلية + فحم الخشب',
      };
    }
    const iron = k.iron ?? 0;
    if (iron > 0) {
      return {
        canExtractRaw: true,
        canOperate: true,
        multiplier: mods.iron,
        mode: 'active_extraction',
        sourceSummaryAr: `عروق الحديد الجبلية (${iron} موقع) + فحم الخشب`,
      };
    }
    const hasImported = ironStock >= 0.5;
    return {
      canExtractRaw: false,
      canOperate: hasImported,
      multiplier: 0,
      mode: hasImported ? 'imported_smithing' : 'no_source',
      sourceSummaryAr: hasImported
        ? `حدادة من الحديد المستورد بالمخزن (${Math.floor(ironStock)} سبيكة) + الخشب`
        : 'لا توجد عروق حديد جبلية بأرض قلعتك (0 موقع)',
      warningAr: hasImported
        ? 'لا توجد مناجم حديد محلية؛ المسبك يطرق السبائك المستوردة إلى أسلحة وأدوات فقط ولا ينتج حديداً خاماً.'
        : 'استخراج الحديد متوقف: لا توجد عروق حديد بأرضك ولا سبائك مستوردة بالمخزن. استورد الحديد بالتجارة أو اغزُ قلعة غنية بالحديد.',
    };
  }

  // market
  if (!worldSummary || !k || !mods) {
    return {
      canExtractRaw: true,
      canOperate: true,
      multiplier: 1,
      mode: 'active_extraction',
      sourceSummaryAr: 'مكوس السوق والقوافل الإقليمية',
    };
  }
  const gold = k.gold ?? 0;
  const salt = k.salt ?? 0;
  return {
    canExtractRaw: true,
    canOperate: true,
    multiplier: mods.gold,
    mode: 'active_extraction',
    sourceSummaryAr: `مكوس السوق والقوافل · ذهب (${gold}) وملح (${salt})`,
  };
}

/** Per idle citizen per day. Keeps a bare castle from starving before its first building. */
export const HAND_LABOUR = { food: 0.6, wood: 0.5, stone: 0.3, gold: 0.3 };

export function computeDailyEconomyBreakdown(
  facilities: FacilityWorkerState[],
  soldierCounts: Record<SoldierType, number>,
  availableWoodStock = Infinity,
  totalWorkers: number = GAME_BALANCE.totalWorkers,
  occupiedKingdoms: Kingdom[] = [],
  worldModifiers?: WorldProductionModifiers
): EconomyBreakdown {
  const gross: Resources = { food: 0, stone: 0, wood: 0, iron: 0, gold: 0 };
  let totalAssignedWorkers = 0;

  // First pass: calculate non-forge output so we know daily wood supply
  for (const f of facilities) {
    if (!f.built || f.hp <= 0) continue;
    totalAssignedWorkers += f.workers;
    if (f.type === 'forge') continue;
    const rule = GAME_BALANCE.productionPerWorkerPerDay[f.type];
    const mod = worldModifiers ? worldModifiers[rule.resource] ?? 1 : 1;
    gross[rule.resource] += f.workers * rule.amount * mod * getFacilityOutputMultiplier(f.level);
  }

  // Hand labour: citizens without a workplace forage, gather stone and pay what they can
  const idleCitizens = Math.max(0, totalWorkers - totalAssignedWorkers);
  gross.food += idleCitizens * HAND_LABOUR.food;
  gross.wood += idleCitizens * HAND_LABOUR.wood;
  gross.stone += idleCitizens * HAND_LABOUR.stone;
  gross.gold += idleCitizens * HAND_LABOUR.gold;

  // Forge pass: each 1 iron consumes 1 wood; cannot consume more wood than stock + daily wood income
  let woodConsumedByForgePerDay = 0;
  const forge = facilities.find((f) => f.type === 'forge' && f.built && f.hp > 0);
  if (forge && forge.workers > 0) {
    const ironMod = worldModifiers ? worldModifiers.iron ?? 1 : 1;
    const desiredIron =
      forge.workers *
      GAME_BALANCE.productionPerWorkerPerDay.forge.amount *
      ironMod *
      getFacilityOutputMultiplier(forge.level);
    const maxSmeltable = Math.max(0, availableWoodStock + gross.wood);
    const actualIron = Math.min(desiredIron, maxSmeltable);
    gross.iron += actualIron;
    woodConsumedByForgePerDay = actualIron * GAME_BALANCE.productionPerWorkerPerDay.forge.woodCostPerUnit;
  }

  // Daily tribute from occupied castles
  for (const k of occupiedKingdoms) {
    if (!k.occupied) continue;
    gross.gold += GAME_BALANCE.campaign.dailyTributeGold;
    gross[k.specialtyKey] += GAME_BALANCE.campaign.dailyTributeSpecialty;
  }

  const workerFoodUpkeepPerDay = totalWorkers * GAME_BALANCE.workerFoodPerDay;

  let armyFoodUpkeepPerDay = 0;
  let armyGoldUpkeepPerDay = 0;
  (Object.keys(GAME_BALANCE.soldiers) as SoldierType[]).forEach((sType) => {
    const count = soldierCounts[sType] ?? 0;
    const upkeep = GAME_BALANCE.soldiers[sType].dailyUpkeep;
    armyFoodUpkeepPerDay += count * upkeep.food;
    armyGoldUpkeepPerDay += count * upkeep.gold;
  });

  // Soldiers left behind in conquered castles still eat and get paid
  const garrisonSoldiers = occupiedKingdoms.reduce(
    (sum, k) => sum + (k.occupied ? Math.max(0, k.garrisonAssigned ?? 0) : 0),
    0
  );
  const garrisonFoodUpkeepPerDay =
    garrisonSoldiers * GAME_BALANCE.campaign.garrisonUpkeepPerSoldier.food;
  const garrisonGoldUpkeepPerDay =
    garrisonSoldiers * GAME_BALANCE.campaign.garrisonUpkeepPerSoldier.gold;

  const netPerDay: Resources = {
    food: Number(
      (gross.food - workerFoodUpkeepPerDay - armyFoodUpkeepPerDay - garrisonFoodUpkeepPerDay).toFixed(2)
    ),
    stone: Number(gross.stone.toFixed(2)),
    wood: Number((gross.wood - woodConsumedByForgePerDay).toFixed(2)),
    iron: Number(gross.iron.toFixed(2)),
    gold: Number((gross.gold - armyGoldUpkeepPerDay - garrisonGoldUpkeepPerDay).toFixed(2)),
  };

  return {
    grossIncomePerDay: gross,
    workerFoodUpkeepPerDay,
    armyFoodUpkeepPerDay,
    armyGoldUpkeepPerDay,
    garrisonFoodUpkeepPerDay,
    garrisonGoldUpkeepPerDay,
    woodConsumedByForgePerDay,
    netPerDay,
    totalAssignedWorkers,
    idleWorkers: Math.max(0, totalWorkers - totalAssignedWorkers),
  };
}

export function setFacilityWorkers(
  facilities: FacilityWorkerState[],
  facilityId: string,
  requestedWorkers: number,
  totalWorkers: number = GAME_BALANCE.totalWorkers,
  manualLock = true
): boolean {
  const target = facilities.find((f) => f.id === facilityId);
  if (!target || !target.built) return false;

  const otherWorkers = facilities
    .filter((f) => f.id !== facilityId && f.built)
    .reduce((sum, f) => sum + f.workers, 0);

  const maxAllowedByPool = Math.max(0, totalWorkers - otherWorkers);
  const maxAllowedByCapacity = getFacilityCapacity(target.level);
  const clamped = Math.max(
    0,
    Math.min(Math.round(requestedWorkers), maxAllowedByPool, maxAllowedByCapacity)
  );

  target.workers = clamped;
  if (manualLock) {
    target.lockedByPlayer = true;
  }
  return true;
}

export interface EconomyTickResult {
  resources: Resources;
  morale: number;
  shortageActive: boolean;
  desertionWarning: boolean;
  desertedSoldiers: Partial<Record<SoldierType, number>>;
  /** Fraction of the next desertion already accumulated; feed it back into the next tick. */
  desertionProgress: number;
}

/**
 * Advances economy and morale by dtSeconds (where 1 game day = GAME_BALANCE.dayDurationSec).
 * Guarantees no resource ever becomes negative.
 */
export function stepEconomyAndMorale(
  resources: Resources,
  morale: number,
  facilities: FacilityWorkerState[],
  soldierCounts: Record<SoldierType, number>,
  dtSeconds: number,
  options?: {
    includeProduction?: boolean;
    totalWorkers?: number;
    worldModifiers?: WorldProductionModifiers;
    desertionProgress?: number;
    /** Occupied castles whose garrisons must be fed. Their tribute is NOT credited here (it arrives once per day). */
    occupiedKingdoms?: Kingdom[];
  }
): EconomyTickResult {
  const includeProduction = options?.includeProduction ?? true;
  const totalPopulation = options?.totalWorkers ?? GAME_BALANCE.totalWorkers;
  const dayFraction = Math.max(0, dtSeconds) / GAME_BALANCE.dayDurationSec;
  const breakdown = computeDailyEconomyBreakdown(
    facilities,
    soldierCounts,
    resources.wood,
    totalPopulation,
    options?.occupiedKingdoms ?? [],
    options?.worldModifiers
  );

  const deltaPerDay: Resources = includeProduction
    ? breakdown.netPerDay
    : {
        food: -(
          breakdown.workerFoodUpkeepPerDay +
          breakdown.armyFoodUpkeepPerDay +
          breakdown.garrisonFoodUpkeepPerDay
        ),
        gold: -(breakdown.armyGoldUpkeepPerDay + breakdown.garrisonGoldUpkeepPerDay),
        stone: 0,
        wood: 0,
        iron: 0,
      };

  const nextResources: Resources = { ...resources };
  let shortageActive = false;

  (Object.keys(nextResources) as ResourceKey[]).forEach((key) => {
    const rawNext = nextResources[key] + deltaPerDay[key] * dayFraction;
    if (
      rawNext <= 0 &&
      (key === 'food' || key === 'gold') &&
      breakdown.netPerDay[key] < 0
    ) {
      shortageActive = true;
    }
    nextResources[key] = Math.max(0, rawNext);
  });

  // Also shortage if stock was already 0 with negative net
  if (
    (nextResources.food <= 0 && breakdown.netPerDay.food < 0) ||
    (nextResources.gold <= 0 && breakdown.netPerDay.gold < 0)
  ) {
    shortageActive = true;
  }

  let nextMorale = morale;
  if (shortageActive) {
    nextMorale = Math.max(0, nextMorale - GAME_BALANCE.shortageMoraleDropPerDay * dayFraction);
  } else if (nextResources.food > 0 && nextResources.gold > 0) {
    nextMorale = Math.min(100, nextMorale + GAME_BALANCE.recoveryMoraleGainPerDay * dayFraction);
  }

  const desertionWarning =
    nextMorale < GAME_BALANCE.moraleWarningThreshold &&
    nextMorale >= GAME_BALANCE.moraleDesertionThreshold;

  // Desertion: while morale stays under the threshold, soldiers leave at a fixed rate per game day.
  // The game advances in tiny steps (a fraction of a day each), so the elapsed time is accumulated
  // across ticks and the caller stores `desertionProgress` between them.
  const desertedSoldiers: Partial<Record<SoldierType, number>> = {};
  let desertionProgress = options?.desertionProgress ?? 0;
  if (nextMorale < GAME_BALANCE.moraleDesertionThreshold) {
    desertionProgress += dayFraction * GAME_BALANCE.desertionSoldiersPerDay;
    const leaving = Math.floor(desertionProgress);
    if (leaving > 0) {
      desertionProgress -= leaving;
      const order: SoldierType[] = ['cavalry', 'archer', 'spearman', 'engineer'];
      const remaining: Record<SoldierType, number> = {
        spearman: soldierCounts.spearman ?? 0,
        archer: soldierCounts.archer ?? 0,
        cavalry: soldierCounts.cavalry ?? 0,
        engineer: soldierCounts.engineer ?? 0,
      };
      for (let n = 0; n < leaving; n++) {
        const sType = order.find((t) => remaining[t] > 0);
        if (!sType) {
          desertionProgress = 0; // nobody left to desert
          break;
        }
        remaining[sType] -= 1;
        desertedSoldiers[sType] = (desertedSoldiers[sType] ?? 0) + 1;
      }
    }
  } else {
    desertionProgress = 0;
  }

  return {
    resources: nextResources,
    morale: Number(nextMorale.toFixed(2)),
    shortageActive,
    desertionWarning,
    desertedSoldiers,
    desertionProgress,
  };
}

export type ResourceAlertSeverity = 'ok' | 'low' | 'critical';

export interface ResourceAlertInfo {
  threshold: number;
  dailyConsumption: number;
  severity: ResourceAlertSeverity;
}

export function getResourceAlerts(
  resources: Resources,
  breakdown: EconomyBreakdown
): Record<ResourceKey, ResourceAlertInfo> {
  const dailyConsumptionMap: Record<ResourceKey, number> = {
    food:
      breakdown.workerFoodUpkeepPerDay +
      breakdown.armyFoodUpkeepPerDay +
      breakdown.garrisonFoodUpkeepPerDay,
    gold: breakdown.armyGoldUpkeepPerDay + breakdown.garrisonGoldUpkeepPerDay,
    wood: breakdown.woodConsumedByForgePerDay,
    stone: 0,
    iron: 0,
  };

  const result = {} as Record<ResourceKey, ResourceAlertInfo>;
  (Object.keys(GAME_BALANCE.resourceSafety.minimumFloors) as ResourceKey[]).forEach((key) => {
    const consumption = dailyConsumptionMap[key];
    const ratioThreshold = Math.ceil(
      consumption * GAME_BALANCE.resourceSafety.dailyConsumptionRatio
    );
    const threshold = Math.max(
      GAME_BALANCE.resourceSafety.minimumFloors[key],
      ratioThreshold
    );
    const current = resources[key];
    let severity: ResourceAlertSeverity = 'ok';
    if (current <= 0 || current <= threshold * 0.5) {
      severity = 'critical';
    } else if (current <= threshold) {
      severity = 'low';
    }
    result[key] = {
      threshold,
      dailyConsumption: consumption,
      severity,
    };
  });

  return result;
}

export interface ResourceFlowLine {
  label: string;
  amount: number;
}

export interface ResourceFlowDetails {
  incomeLines: ResourceFlowLine[];
  consumptionLines: ResourceFlowLine[];
  totalIncome: number;
  totalConsumption: number;
  net: number;
  emptyConsumptionNote?: string;
  emptyIncomeNote?: string;
}

export function getResourceFlowDetails(
  key: ResourceKey,
  facilities: FacilityWorkerState[],
  soldierCounts: Record<SoldierType, number>,
  breakdown: EconomyBreakdown,
  occupiedKingdoms: Kingdom[] = [],
  totalWorkers: number = GAME_BALANCE.totalWorkers,
  worldModifiers?: WorldProductionModifiers
): ResourceFlowDetails {
  const incomeLines: ResourceFlowLine[] = [];
  const consumptionLines: ResourceFlowLine[] = [];

  const getWorkers = (type: EconomicBuildingType) =>
    facilities
      .filter((f) => f.type === type && f.built && f.hp > 0)
      .reduce((sum, f) => sum + f.workers, 0);

  const worldMult = worldModifiers ? worldModifiers[key] ?? 1 : 1;
  const multSuffix =
    Math.abs(worldMult - 1) >= 0.01 ? ` · ثروة الأرض ×${worldMult}` : '';

  // Workers weighted by their facility's upgrade level, so the lines add up to the real output
  const getEffectiveWorkers = (type: EconomicBuildingType) =>
    facilities
      .filter((f) => f.type === type && f.built && f.hp > 0)
      .reduce((sum, f) => sum + f.workers * getFacilityOutputMultiplier(f.level), 0);

  const facilityIncomeForKey =
    key === 'food'
      ? getEffectiveWorkers('farm') * GAME_BALANCE.productionPerWorkerPerDay.farm.amount * worldMult
      : key === 'gold'
      ? getEffectiveWorkers('market') * GAME_BALANCE.productionPerWorkerPerDay.market.amount * worldMult
      : key === 'wood'
      ? getEffectiveWorkers('lumber') * GAME_BALANCE.productionPerWorkerPerDay.lumber.amount * worldMult
      : key === 'stone'
      ? getEffectiveWorkers('quarry') * GAME_BALANCE.productionPerWorkerPerDay.quarry.amount * worldMult
      : (() => {
          const tributeIron = occupiedKingdoms
            .filter((k) => k.occupied && k.specialtyKey === 'iron')
            .reduce((s) => s + GAME_BALANCE.campaign.dailyTributeSpecialty, 0);
          return Math.max(0, breakdown.grossIncomePerDay.iron - tributeIron);
        })();

  if (key === 'food') {
    const w = getWorkers('farm');
    if (facilityIncomeForKey > 0) {
      incomeLines.push({
        label: `الحقول والمزارع (${w} عامل${multSuffix})`,
        amount: Number(facilityIncomeForKey.toFixed(1)),
      });
    }
    consumptionLines.push({
      label: `إطعام الرعية والعمال (${totalWorkers})`,
      amount: Number(breakdown.workerFoodUpkeepPerDay.toFixed(1)),
    });
    for (const sType of ['spearman', 'archer', 'cavalry', 'engineer'] as SoldierType[]) {
      const cnt = soldierCounts[sType] ?? 0;
      if (cnt > 0) {
        const amt = Number((cnt * GAME_BALANCE.soldiers[sType].dailyUpkeep.food).toFixed(1));
        consumptionLines.push({
          label: `${GAME_BALANCE.soldiers[sType].name} (${cnt})`,
          amount: amt,
        });
      }
    }
    if (breakdown.garrisonFoodUpkeepPerDay > 0) {
      consumptionLines.push({
        label: 'إعاشة حاميات القلاع المحتلة',
        amount: Number(breakdown.garrisonFoodUpkeepPerDay.toFixed(1)),
      });
    }
  } else if (key === 'gold') {
    const w = getWorkers('market');
    if (facilityIncomeForKey > 0) {
      incomeLines.push({
        label: `سوق القوافل (${w} عامل${multSuffix})`,
        amount: Number(facilityIncomeForKey.toFixed(1)),
      });
    }
    for (const sType of ['spearman', 'archer', 'cavalry', 'engineer'] as SoldierType[]) {
      const cnt = soldierCounts[sType] ?? 0;
      if (cnt > 0) {
        const amt = Number((cnt * GAME_BALANCE.soldiers[sType].dailyUpkeep.gold).toFixed(1));
        consumptionLines.push({
          label: `رواتب ${GAME_BALANCE.soldiers[sType].name} (${cnt})`,
          amount: amt,
        });
      }
    }
    if (breakdown.garrisonGoldUpkeepPerDay > 0) {
      consumptionLines.push({
        label: 'رواتب حاميات القلاع المحتلة',
        amount: Number(breakdown.garrisonGoldUpkeepPerDay.toFixed(1)),
      });
    }
  } else if (key === 'wood') {
    const w = getWorkers('lumber');
    if (facilityIncomeForKey > 0) {
      incomeLines.push({
        label: `معسكر الأخشاب (${w} عامل${multSuffix})`,
        amount: Number(facilityIncomeForKey.toFixed(1)),
      });
    }
    if (breakdown.woodConsumedByForgePerDay > 0) {
      const fw = getWorkers('forge');
      consumptionLines.push({
        label: `فحم المسبك والحدادة (${fw} عامل)`,
        amount: Number(breakdown.woodConsumedByForgePerDay.toFixed(1)),
      });
    }
  } else if (key === 'stone') {
    const w = getWorkers('quarry');
    if (facilityIncomeForKey > 0) {
      incomeLines.push({
        label: `محجر الصخور (${w} عامل${multSuffix})`,
        amount: Number(facilityIncomeForKey.toFixed(1)),
      });
    }
  } else if (key === 'iron') {
    const w = getWorkers('forge');
    if (facilityIncomeForKey > 0) {
      incomeLines.push({
        label: `المسبك والحدادة (${w} عامل${multSuffix})`,
        amount: Number(facilityIncomeForKey.toFixed(1)),
      });
    }
  }

  for (const k of occupiedKingdoms) {
    if (!k.occupied) continue;
    let amt = 0;
    if (key === 'gold') amt += GAME_BALANCE.campaign.dailyTributeGold;
    if (key === k.specialtyKey) amt += GAME_BALANCE.campaign.dailyTributeSpecialty;
    if (amt > 0) {
      incomeLines.push({
        label: `خراج ${k.name}`,
        amount: amt,
      });
    }
  }

  const totalIncome = Number(
    incomeLines.reduce((sum, l) => sum + l.amount, 0).toFixed(1)
  );
  const totalConsumption = Number(
    consumptionLines.reduce((sum, l) => sum + l.amount, 0).toFixed(1)
  );

  const emptyIncomeNote =
    incomeLines.length === 0
      ? key === 'iron'
        ? worldModifiers && worldModifiers.iron <= 0
          ? getWorkers('forge') > 0
            ? 'لا توجد عروق حديد بأرض قلعتك (استخراج الخام 0 — يُطرق المخزون المستورد فقط)'
            : 'لا توجد عروق حديد بأرض قلعتك (استورده بالتجارة أو اغزُ قلعة غنية بالحديد)'
          : 'لا يوجد إنتاج حديد حالياً (وجّه عمالاً إلى المسبك)'
        : worldModifiers && worldMult <= 0
        ? 'لا يتوفر مصدر طبيعي لهذا المورد بأرض قلعتك حالياً'
        : 'لا يوجد عمال موجهون للإنتاج حالياً'
      : undefined;

  const emptyConsumptionNote =
    consumptionLines.length === 0
      ? key === 'wood'
        ? 'لا يوجد استهلاك يومي مستمر (يُستهلك عند الصهر أو البناء)'
        : 'لا يوجد استهلاك يومي مستمر (يُصرف في البناء والتدريب)'
      : undefined;

  return {
    incomeLines,
    consumptionLines,
    totalIncome,
    totalConsumption,
    net: breakdown.netPerDay[key],
    emptyIncomeNote,
    emptyConsumptionNote,
  };
}



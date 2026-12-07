import { GAME_BALANCE } from '../config/balance';
import { SOLDIER_SPECS } from '../data/gameData';
import { getProductionModifiers } from './tech';
import type { GameState, MilitaryTechId, SoldierType } from '../types/game';
import { computeDailyEconomyBreakdown } from './economy';
import { computeSoldierCounts, extractFacilityStates } from './simulation';

export type ThreatLevel = 'low' | 'medium' | 'high';

export interface SoldierPowerDetail {
  type: SoldierType;
  name: string;
  count: number;
  basePointPerUnit: number;
  upgradeMultiplier: number;
  totalPoints: number;
  trainCost: Partial<Record<'food' | 'wood' | 'stone' | 'iron' | 'gold', number>>;
  dailyFoodUpkeep: number;
  dailyGoldUpkeep: number;
  counterTargetLabel: string;
  weaknessLabel: string;
  stationLabel: string;
}

export interface FortificationStatus {
  wallsPct: number;
  wallsHp: number;
  wallsMaxHp: number;
  gatePct: number;
  gateHp: number;
  gateMaxHp: number;
}

export interface EnemyThreatEstimate {
  sourceKingdomName: string;
  stanceLabel: string;
  minEstimate: number;
  maxEstimate: number;
  uncertaintyPct: number;
  scoutNote: string;
  threatLevel: ThreatLevel;
  threatLabel: string;
}

export interface MilitaryPowerReport {
  armyIndex: number;
  rawPoints: number;
  moraleFactor: number;
  moralePct: number;
  barracksLevel: number;
  combatUpgradeStages: number;
  soldierDetails: SoldierPowerDetail[];
  engineerCount: number;
  engineerRepairPerSec: number;
  engineerRepairUnderFirePerSec: number;
  engineerHpPerStone: number;
  fortifications: FortificationStatus;
  upkeep: {
    dailyFoodUpkeep: number;
    dailyGoldUpkeep: number;
    dailyFoodProduced: number;
    dailyGoldProduced: number;
    netFoodPerDay: number;
    netGoldPerDay: number;
    sustainable: boolean;
    statusLabel: string;
  };
  threat: EnemyThreatEstimate;
}

const WEAKNESS_ARABIC: Record<SoldierType, string> = {
  spearman: 'ضعيف أمام رماة العدو من المسافات البعيدة',
  archer: 'ضعيف في الاشتباك القريب إذا سقط السور',
  cavalry: 'ضعيف أمام صفوف الرماح المتماسكة',
  engineer: 'وحدة غير قتالية تحتاج حماية خلف السور',
};

const COUNTER_ARABIC: Record<SoldierType, string> = {
  spearman: 'فعّال ضد الفرسان واقتحام البوابة',
  archer: 'فعّال ضد المشاة وحملة السلالم',
  cavalry: 'فعّال لتحطيم الدكاكات والرمي بالخارج',
  engineer: 'يرمم السور والبوابة أثناء وبعد الحصار',
};

const STATION_ARABIC: Record<SoldierType, string> = {
  spearman: 'عند البوابة الرئيسية والثغرات',
  archer: 'فوق السور الحجري وأبراج البوابة',
  cavalry: 'ساحة الفرسان الداخلية (جاهز للخروج)',
  engineer: 'خلف السور والبوابة للترميم الفوري',
};

export function computeThreatLevel(
  highestEnemyEstimate: number,
  armyIndex: number
): ThreatLevel {
  if (armyIndex <= 0) return highestEnemyEstimate > 0 ? 'high' : 'low';
  const ratio = highestEnemyEstimate / armyIndex;
  if (ratio < GAME_BALANCE.militaryPower.threatThresholds.mediumRatio) {
    return 'low';
  }
  if (ratio <= GAME_BALANCE.militaryPower.threatThresholds.highRatio) {
    return 'medium';
  }
  return 'high';
}

export function getCombatUpgradeStages(
  barracksLevel: number,
  unlockedTechs: MilitaryTechId[]
): number {
  const barracksStages = Math.max(0, barracksLevel - 1);
  const combatTechCount = unlockedTechs.filter(
    (t) => t === 'steel_arrows' || t === 'cavalry_shock'
  ).length;
  return barracksStages + combatTechCount;
}

export function computeMilitaryPowerReport(state: GameState): MilitaryPowerReport {
  const counts = computeSoldierCounts(state.units);
  const barracks = state.structures.find((s) => s.type === 'barracks');
  const barracksLevel = barracks?.level ?? 1;
  const combatUpgradeStages = getCombatUpgradeStages(barracksLevel, state.unlockedTechs);
  const upgradeMultiplier = Math.pow(
    GAME_BALANCE.militaryPower.upgradePointMultiplier,
    combatUpgradeStages
  );

  const combatTypes: SoldierType[] = ['spearman', 'archer', 'cavalry', 'engineer'];
  let rawPoints = 0;

  const soldierDetails: SoldierPowerDetail[] = combatTypes.map((type) => {
    const spec = SOLDIER_SPECS[type];
    const count = counts[type];
    const basePts = GAME_BALANCE.militaryPower.soldierPoints[type];
    const unitMult = type === 'engineer' ? 1 : upgradeMultiplier;
    const totalPoints =
      type === 'engineer' ? 0 : Math.round(count * basePts * unitMult);
    rawPoints += totalPoints;

    return {
      type,
      name: spec.name,
      count,
      basePointPerUnit: basePts,
      upgradeMultiplier: unitMult,
      totalPoints,
      trainCost: spec.cost,
      dailyFoodUpkeep: Number((count * spec.foodUpkeepPerMin).toFixed(1)),
      dailyGoldUpkeep: Number((count * spec.goldUpkeepPerMin).toFixed(1)),
      counterTargetLabel: COUNTER_ARABIC[type],
      weaknessLabel: WEAKNESS_ARABIC[type],
      stationLabel: STATION_ARABIC[type],
    };
  });

  const moralePct = Math.round(state.morale);
  const moraleFactor =
    GAME_BALANCE.militaryPower.moraleBase +
    moralePct / GAME_BALANCE.militaryPower.moraleDivisor;
  const armyIndex = Math.round(rawPoints * moraleFactor);

  // Engineer repair capability shown separately (not part of Army Index)
  const engineerCount = counts.engineer;
  const repairPerUnit = GAME_BALANCE.soldiers.engineer.repairHpPerSec ?? 4;
  const repairUnderFirePerUnit =
    GAME_BALANCE.soldiers.engineer.repairHpUnderFirePerSec ?? 2;
  const engineerHpPerStone = GAME_BALANCE.soldiers.engineer.hpPerStone ?? 20;

  // Fortifications separated from Army Index
  const walls = state.structures.filter((s) => s.built && s.zone === 'wall');
  const gate = state.structures.find((s) => s.built && s.zone === 'gate');
  const wallsHp = Math.round(walls.reduce((sum, w) => sum + w.hp, 0));
  const wallsMaxHp = Math.max(
    1,
    Math.round(walls.reduce((sum, w) => sum + w.maxHp, 0))
  );
  const gateHp = Math.round(gate?.hp ?? 0);
  const gateMaxHp = Math.max(1, Math.round(gate?.maxHp ?? 1));

  const fortifications: FortificationStatus = {
    wallsPct: Math.round((wallsHp / wallsMaxHp) * 100),
    wallsHp,
    wallsMaxHp,
    gatePct: Math.round((gateHp / gateMaxHp) * 100),
    gateHp,
    gateMaxHp,
  };

  // Upkeep check directly from live economy breakdown
  const facilities = extractFacilityStates(state.structures);
  const eco = computeDailyEconomyBreakdown(
    facilities,
    counts,
    state.resources.wood,
    state.civilianPopulation ?? GAME_BALANCE.totalWorkers,
    state.kingdoms,
    getProductionModifiers(state)
  );
  const sustainable = eco.netPerDay.food >= 0 && eco.netPerDay.gold >= 0;
  const statusLabel = sustainable
    ? 'مستقر — الإنتاج يغطي الإعاشة بالكامل'
    : eco.netPerDay.food < 0
    ? 'تحذير — عجز يومي في المؤن يهدد المعنويات'
    : 'تحذير — عجز يومي في الذهب يبطئ التدريب';

  // Enemy threat range & scouting precision
  const alliedCount = state.kingdoms.filter((k) => k.treaties.alliance || k.occupied).length;
  const peaceTradeCount = state.kingdoms.filter(
    (k) => !k.treaties.alliance && !k.occupied && (k.treaties.peace || k.treaties.trade)
  ).length;
  const uncertaintyRatio = Math.max(
    GAME_BALANCE.militaryPower.scoutRangeUncertainty.minRatio,
    GAME_BALANCE.militaryPower.scoutRangeUncertainty.baseRatio -
      alliedCount * GAME_BALANCE.militaryPower.scoutRangeUncertainty.perAllyReduction -
      peaceTradeCount * 0.03
  );

  // Pick active hostile/war kingdom or highest-power non-allied/non-occupied kingdom
  const incomingRaids = state.expeditions.filter((e) => e.kind === 'enemy_raid');
  const nonAllied = state.kingdoms.filter((k) => !k.treaties.alliance && !k.occupied);
  const hostileCandidates = nonAllied.filter(
    (k) => k.stance === 'hostile' || k.stance === 'war' || !k.treaties.peace
  );
  const pool = hostileCandidates.length > 0 ? hostileCandidates : nonAllied;
  const topThreatKingdom = [...pool].sort(
    (a, b) => b.militaryPower - a.militaryPower
  )[0];

  const raidBaseStrength =
    incomingRaids.length > 0
      ? Math.max(...incomingRaids.map((r) => r.payload?.armyStrength ?? 0))
      : topThreatKingdom?.militaryPower ?? 0;

  const estimatedEnemyIndex = Math.round(
    raidBaseStrength * GAME_BALANCE.militaryPower.enemyStrengthToIndexFactor
  );
  const minEstimate = Math.max(
    0,
    Math.round(estimatedEnemyIndex * (1 - uncertaintyRatio))
  );
  const maxEstimate = Math.round(estimatedEnemyIndex * (1 + uncertaintyRatio));
  const threatLevel = computeThreatLevel(maxEstimate, armyIndex);

  const threatLabel =
    threatLevel === 'low'
      ? 'منخفض'
      : threatLevel === 'medium'
      ? 'متوسط'
      : 'مرتفع';

  const stanceMap: Record<string, string> = {
    war: 'حرب مفتوحة',
    hostile: 'عدائي',
    neutral: 'مترقب',
    peace: 'سلام',
    allied: 'حليف',
  };

  const scoutNote =
    alliedCount > 0
      ? `نطاق أدق بفضل استخبارات الحلفاء (±${Math.round(uncertaintyRatio * 100)}%)`
      : 'نطاق تقديري أولي (±' + Math.round(uncertaintyRatio * 100) + '%) — يضيق بالتحالفات';

  return {
    armyIndex,
    rawPoints,
    moraleFactor,
    moralePct,
    barracksLevel,
    combatUpgradeStages,
    soldierDetails,
    engineerCount,
    engineerRepairPerSec: engineerCount * repairPerUnit,
    engineerRepairUnderFirePerSec: engineerCount * repairUnderFirePerUnit,
    engineerHpPerStone,
    fortifications,
    upkeep: {
      dailyFoodUpkeep: eco.armyFoodUpkeepPerDay,
      dailyGoldUpkeep: eco.armyGoldUpkeepPerDay,
      dailyFoodProduced: eco.grossIncomePerDay.food,
      dailyGoldProduced: eco.grossIncomePerDay.gold,
      netFoodPerDay: eco.netPerDay.food,
      netGoldPerDay: eco.netPerDay.gold,
      sustainable,
      statusLabel,
    },
    threat: {
      sourceKingdomName: topThreatKingdom?.name ?? 'لا توجد تهديدات نشطة',
      stanceLabel: topThreatKingdom
        ? stanceMap[topThreatKingdom.stance] ?? topThreatKingdom.stance
        : 'آمن',
      minEstimate,
      maxEstimate,
      uncertaintyPct: Math.round(uncertaintyRatio * 100),
      scoutNote,
      threatLevel,
      threatLabel,
    },
  };
}

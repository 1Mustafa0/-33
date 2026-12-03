import { soundEngine } from '../audio/soundEngine';
import { GAME_BALANCE } from '../config/balance';
import { SOLDIER_SPECS } from '../data/gameData';
import type {
  ActiveCampaign,
  CampaignBattleReport,
  CampaignTargetPriority,
  CampaignVictoryDecision,
  GameState,
  Kingdom,
  Resources,
  SoldierType,
} from '../types/game';
import { getCombatUpgradeStages } from './military';
import {
  addChronicle,
  clamp,
  computeRatesPerMin,
  computeSoldierCounts,
  spawnPlayerUnit,
  uid,
} from './simulation';

export interface KingdomDefenseProfile {
  gateMaxHp: number;
  archersMaxHp: number;
  garrisonMaxHp: number;
  lootPool: Resources;
  estimatedDifficultyLabel: string;
}

export function totalTroopCount(counts: Record<SoldierType, number>): number {
  return counts.spearman + counts.archer + counts.cavalry + counts.engineer;
}

export function combatTroopCount(counts: Record<SoldierType, number>): number {
  return counts.spearman + counts.archer + counts.cavalry;
}

export function computeCarryCapacity(counts: Record<SoldierType, number>): number {
  return (
    counts.spearman * GAME_BALANCE.campaign.carryCapacity.spearman +
    counts.archer * GAME_BALANCE.campaign.carryCapacity.archer +
    counts.cavalry * GAME_BALANCE.campaign.carryCapacity.cavalry +
    counts.engineer * GAME_BALANCE.campaign.carryCapacity.engineer
  );
}

export function computeCampaignCost(dispatched: Record<SoldierType, number>): {
  food: number;
  gold: number;
} {
  const total = totalTroopCount(dispatched);
  return {
    food: Math.ceil(total * GAME_BALANCE.campaign.provisionsPerSoldier.food),
    gold: Math.ceil(total * GAME_BALANCE.campaign.provisionsPerSoldier.gold),
  };
}

export function computeKingdomDefenseProfile(
  kingdom: Kingdom,
  day: number,
  lastRaidedDay?: number
): KingdomDefenseProfile {
  const power = kingdom.militaryPower + Math.min(25, Math.floor(day * 1.2));
  const gateMult =
    kingdom.id === 'iron_valley'
      ? 1.25
      : kingdom.id === 'ash_citadel'
      ? 1.15
      : kingdom.id === 'coral_port'
      ? 0.9
      : 1.0;
  const archerMult =
    kingdom.id === 'green_plains'
      ? 1.25
      : kingdom.id === 'coral_port'
      ? 0.95
      : 1.0;

  const gateMaxHp = Math.round((320 + power * 4.5) * gateMult);
  const archersMaxHp = Math.round((210 + power * 3.1) * archerMult);
  const garrisonMaxHp = Math.round(360 + power * 5.2);

  // Cooldown recovery if recently raided
  const daysSinceRaid =
    lastRaidedDay !== undefined ? Math.max(0, day - lastRaidedDay) : 99;
  const lootFactor =
    daysSinceRaid < GAME_BALANCE.campaign.conquestLootCooldownDays
      ? 0.35 + (daysSinceRaid / GAME_BALANCE.campaign.conquestLootCooldownDays) * 0.65
      : 1.0;

  const baseGold = kingdom.id === 'coral_port' ? 190 : 120;
  const baseFood = kingdom.id === 'green_plains' ? 180 : 95;
  const baseIron = kingdom.id === 'iron_valley' || kingdom.id === 'ash_citadel' ? 75 : 35;
  const baseStone = kingdom.id === 'iron_valley' ? 130 : 85;
  const baseWood = kingdom.id === 'coral_port' || kingdom.id === 'green_plains' ? 120 : 75;

  const lootPool: Resources = {
    gold: Math.round(baseGold * lootFactor),
    stone: Math.round(baseStone * lootFactor),
    wood: Math.round(baseWood * lootFactor),
    iron: Math.round(baseIron * lootFactor),
    food: Math.round(baseFood * lootFactor),
  };

  const estimatedDifficultyLabel =
    power >= 80 ? 'حصن منيع' : power >= 65 ? 'دفاعات متماسكة' : 'تحصين متوسط';

  return {
    gateMaxHp,
    archersMaxHp,
    garrisonMaxHp,
    lootPool,
    estimatedDifficultyLabel,
  };
}

export function previewDiplomaticImpact(kingdom: Kingdom): {
  totalRelationDrop: number;
  brokenTreaties: string[];
  willDeclareWar: boolean;
} {
  let drop = GAME_BALANCE.campaign.warDeclarationRelationPenalty;
  const brokenTreaties: string[] = [];

  if (kingdom.treaties.peace) {
    drop += GAME_BALANCE.diplomacy.breachPenalties.peace;
    brokenTreaties.push('معاهدة السلام');
  }
  if (kingdom.treaties.trade) {
    drop += GAME_BALANCE.diplomacy.breachPenalties.trade;
    brokenTreaties.push('اتفاقية التجارة');
  }
  if (kingdom.treaties.techShared) {
    drop += GAME_BALANCE.diplomacy.breachPenalties.tech;
    brokenTreaties.push('التبادل العسكري');
  }
  if (kingdom.treaties.alliance) {
    drop += GAME_BALANCE.diplomacy.breachPenalties.alliance;
    brokenTreaties.push('التحالف الاستراتيجي');
  }

  return {
    totalRelationDrop: drop,
    brokenTreaties,
    willDeclareWar: true,
  };
}

export function computeRemainingHomeProjection(
  state: GameState,
  dispatched: Record<SoldierType, number>
): {
  remainingSoldiers: Record<SoldierType, number>;
  remainingTotal: number;
  remainingArmyIndex: number;
} {
  const current = computeSoldierCounts(state.units);
  const remainingSoldiers: Record<SoldierType, number> = {
    spearman: Math.max(0, current.spearman - dispatched.spearman),
    archer: Math.max(0, current.archer - dispatched.archer),
    cavalry: Math.max(0, current.cavalry - dispatched.cavalry),
    engineer: Math.max(0, current.engineer - dispatched.engineer),
  };

  const barracks = state.structures.find((s) => s.type === 'barracks');
  const upgradeStages = getCombatUpgradeStages(barracks?.level ?? 1, state.unlockedTechs);
  const upgradeMult = Math.pow(GAME_BALANCE.militaryPower.upgradePointMultiplier, upgradeStages);
  const rawPoints =
    (remainingSoldiers.spearman * GAME_BALANCE.militaryPower.soldierPoints.spearman +
      remainingSoldiers.archer * GAME_BALANCE.militaryPower.soldierPoints.archer +
      remainingSoldiers.cavalry * GAME_BALANCE.militaryPower.soldierPoints.cavalry) *
    upgradeMult;
  const moraleFactor =
    GAME_BALANCE.militaryPower.moraleBase +
    Math.round(state.morale) / GAME_BALANCE.militaryPower.moraleDivisor;

  return {
    remainingSoldiers,
    remainingTotal: totalTroopCount(remainingSoldiers),
    remainingArmyIndex: Math.round(rawPoints * moraleFactor),
  };
}

export function launchOffensiveCampaign(
  state: GameState,
  kingdomId: string,
  dispatched: Record<SoldierType, number>
): { ok: boolean; error?: string } {
  if (state.activeCampaign) {
    return { ok: false, error: 'توجد حملة عسكرية نشطة بالفعل في الميدان.' };
  }

  const kingdom = state.kingdoms.find((k) => k.id === kingdomId);
  if (!kingdom) {
    return { ok: false, error: 'المملكة المستهدفة غير موجودة.' };
  }
  if (kingdom.occupied) {
    return { ok: false, error: 'هذه القلعة محتلة وتخضع لرايتك بالفعل.' };
  }

  if (combatTroopCount(dispatched) <= 0) {
    return { ok: false, error: 'اختر جندياً مقاتلاً واحداً على الأقل لقيادة الهجوم.' };
  }

  const available = computeSoldierCounts(state.units);
  for (const sType of ['spearman', 'archer', 'cavalry', 'engineer'] as SoldierType[]) {
    if (dispatched[sType] < 0 || dispatched[sType] > available[sType]) {
      return { ok: false, error: 'العدد المختار يتجاوز القوات المتاحة في الحامية.' };
    }
  }

  const cost = computeCampaignCost(dispatched);
  if (state.resources.food < cost.food || state.resources.gold < cost.gold) {
    return { ok: false, error: 'المؤن أو الذهب لا تكفي لتموين مسير الحملة.' };
  }

  // 1. Deduct provisions
  state.resources.food -= cost.food;
  state.resources.gold -= cost.gold;

  // 2. Remove dispatched soldiers from home castle garrison (real trade-off!)
  for (const sType of ['spearman', 'archer', 'cavalry', 'engineer'] as SoldierType[]) {
    let toRemove = dispatched[sType];
    for (let i = state.units.length - 1; i >= 0 && toRemove > 0; i--) {
      const u = state.units[i];
      if (u.faction === 'player' && u.unitClass === sType && u.hp > 0) {
        state.units.splice(i, 1);
        toRemove -= 1;
      }
    }
  }
  state.ratesPerMin = computeRatesPerMin(state);

  // 3. Apply diplomatic consequences (breaking treaties hurts severely!)
  const impact = previewDiplomaticImpact(kingdom);
  kingdom.relation = clamp(kingdom.relation + impact.totalRelationDrop, -100, 100);
  kingdom.stance = 'war';
  kingdom.treaties = {
    peace: false,
    trade: false,
    alliance: false,
    techShared: false,
  };
  kingdom.raidTimer = Math.min(kingdom.raidTimer, 22);
  kingdom.chatHistory.push({
    id: uid('msg'),
    sender: 'system',
    text:
      impact.brokenTreaties.length > 0
        ? `أعلنت الحرب على ${kingdom.name} ونقضت (${impact.brokenTreaties.join('، ')})!`
        : `تحرك جيشك نحو أسوار ${kingdom.name} معلناً الحرب المفتوحة!`,
    timestampDay: state.day,
  });

  // 4. Build ActiveCampaign & World Map expedition marker
  const profile = computeKingdomDefenseProfile(
    kingdom,
    state.day,
    state.kingdomRaidedAtDay?.[kingdom.id]
  );
  const campaignId = uid('camp');
  const durationSec = GAME_BALANCE.campaign.travelDurationSec;

  const campaign: ActiveCampaign = {
    id: campaignId,
    kingdomId: kingdom.id,
    phase: 'marching',
    priority: 'gate',
    retreating: false,
    marchProgress: 0,
    marchDurationSec: durationSec,
    troopsInitial: { ...dispatched },
    troopsAlive: { ...dispatched },
    enemyGateHp: profile.gateMaxHp,
    enemyGateMaxHp: profile.gateMaxHp,
    enemyArchersHp: profile.archersMaxHp,
    enemyArchersMaxHp: profile.archersMaxHp,
    enemyGarrisonHp: profile.garrisonMaxHp,
    enemyGarrisonMaxHp: profile.garrisonMaxHp,
    battleTickAccum: 0,
    battleElapsedSec: 0,
    battleLog: [`خرجت الحملة نحو أسوار ${kingdom.name} (${totalTroopCount(dispatched)} مقاتلاً).`],
    lootCaptured: { gold: 0, stone: 0, wood: 0, iron: 0, food: 0 },
  };

  state.activeCampaign = campaign;
  state.expeditions.push({
    id: uid('exp_camp'),
    kind: 'player_campaign',
    kingdomId: kingdom.id,
    direction: 'outbound',
    progress: 0,
    durationSec,
    label: `جيشك يزحف على ${kingdom.name}`,
    payload: {
      campaignId,
      armyStrength: totalTroopCount(dispatched),
    },
  });

  soundEngine.playFanfare();
  addChronicle(
    state,
    'combat',
    `زحف جيشك (${totalTroopCount(dispatched)} جندياً) لمحاصرة ${kingdom.name}!`
  );

  return { ok: true };
}

export function setCampaignPriority(
  state: GameState,
  priority: CampaignTargetPriority
): void {
  if (!state.activeCampaign || state.activeCampaign.phase !== 'engaging') return;
  if (state.activeCampaign.priority === priority) return;
  state.activeCampaign.priority = priority;
  state.activeCampaign.battleLog.unshift(
    priority === 'gate'
      ? 'أمر القائد: تركيز الصدم والدك على البوابة الرئيسية.'
      : 'أمر القائد: تركيز السهام لإخماد رماة العدو فوق الأسوار.'
  );
  if (state.activeCampaign.battleLog.length > 8) {
    state.activeCampaign.battleLog.length = 8;
  }
}

function allocateCappedLoot(
  pool: Resources,
  captureRatio: number,
  carryCap: number
): Resources {
  const desired: Resources = {
    gold: Math.round(pool.gold * captureRatio),
    iron: Math.round(pool.iron * captureRatio),
    stone: Math.round(pool.stone * captureRatio),
    wood: Math.round(pool.wood * captureRatio),
    food: Math.round(pool.food * captureRatio),
  };

  const totalDesired =
    desired.gold + desired.iron + desired.stone + desired.wood + desired.food;
  if (totalDesired <= carryCap || totalDesired === 0) {
    return desired;
  }

  // Scale down proportionally to fit surviving troops' carry capacity (prioritize gold/iron slightly)
  const ratio = carryCap / totalDesired;
  return {
    gold: Math.floor(desired.gold * ratio),
    iron: Math.floor(desired.iron * ratio),
    stone: Math.floor(desired.stone * ratio),
    wood: Math.floor(desired.wood * ratio),
    food: Math.floor(desired.food * ratio),
  };
}

export function computeOccupationGarrisonPlan(troopsAlive: Record<SoldierType, number>): {
  stay: Record<SoldierType, number>;
  returning: Record<SoldierType, number>;
  stayCount: number;
  returningCount: number;
} {
  const total = totalTroopCount(troopsAlive);
  const stay: Record<SoldierType, number> = {
    spearman: 0,
    archer: 0,
    cavalry: 0,
    engineer: 0,
  };
  const returning: Record<SoldierType, number> = { ...troopsAlive };

  if (total < 2) {
    return { stay, returning, stayCount: 0, returningCount: total };
  }

  let needed = Math.min(
    total - 1,
    Math.max(1, Math.round(total * GAME_BALANCE.campaign.occupationGarrisonRatio))
  );
  // Prefer spearmen then archers to hold the captured fortress walls
  const order: SoldierType[] = ['spearman', 'archer', 'engineer', 'cavalry'];
  for (const sType of order) {
    if (needed <= 0) break;
    const take = Math.min(needed, returning[sType]);
    if (take > 0) {
      stay[sType] += take;
      returning[sType] -= take;
      needed -= take;
    }
  }

  const stayCount = totalTroopCount(stay);
  return {
    stay,
    returning,
    stayCount,
    returningCount: totalTroopCount(returning),
  };
}

export function previewVictoryChoices(
  state: GameState,
  campaign: ActiveCampaign,
  kingdom: Kingdom
): {
  lootChoice: {
    loot: Resources;
    returningCount: number;
    carryCap: number;
  };
  occupyChoice: {
    immediateLoot: Resources;
    garrisonStay: Record<SoldierType, number>;
    garrisonStayCount: number;
    returningCount: number;
    dailyGoldTribute: number;
    dailySpecialtyTribute: number;
    specialtyKey: Kingdom['specialtyKey'];
    techUnlockName: string | null;
  };
} {
  const profile = computeKingdomDefenseProfile(
    kingdom,
    state.day,
    state.kingdomRaidedAtDay?.[kingdom.id]
  );

  const fullCarryCap = computeCarryCapacity(campaign.troopsAlive);
  const fullLoot = allocateCappedLoot(profile.lootPool, 1.0, fullCarryCap);

  const garrisonPlan = computeOccupationGarrisonPlan(campaign.troopsAlive);
  const occCarryCap = computeCarryCapacity(garrisonPlan.returning);
  const immediateLoot = allocateCappedLoot(
    profile.lootPool,
    GAME_BALANCE.campaign.occupyImmediateLootRatio,
    occCarryCap
  );

  return {
    lootChoice: {
      loot: fullLoot,
      returningCount: totalTroopCount(campaign.troopsAlive),
      carryCap: fullCarryCap,
    },
    occupyChoice: {
      immediateLoot,
      garrisonStay: garrisonPlan.stay,
      garrisonStayCount: garrisonPlan.stayCount,
      returningCount: garrisonPlan.returningCount,
      dailyGoldTribute: GAME_BALANCE.campaign.dailyTributeGold,
      dailySpecialtyTribute: GAME_BALANCE.campaign.dailyTributeSpecialty,
      specialtyKey: kingdom.specialtyKey,
      techUnlockName: !state.unlockedTechs.includes(kingdom.techBonusId)
        ? kingdom.techBonusName
        : null,
    },
  };
}

function transitionToReturning(
  state: GameState,
  campaign: ActiveCampaign,
  kingdom: Kingdom,
  outcome: 'victory' | 'retreat',
  lootScale = 1.0
): void {
  campaign.phase = 'returning';
  campaign.marchProgress = 0;

  const profile = computeKingdomDefenseProfile(
    kingdom,
    state.day,
    state.kingdomRaidedAtDay?.[kingdom.id]
  );
  const carryCap = computeCarryCapacity(campaign.troopsAlive);
  const damageRatio =
    outcome === 'victory'
      ? lootScale
      : campaign.enemyGateHp <= 0
      ? 0.45
      : Math.max(0, (1 - campaign.enemyGateHp / campaign.enemyGateMaxHp) * 0.25);

  campaign.lootCaptured = allocateCappedLoot(profile.lootPool, damageRatio, carryCap);

  if (outcome === 'victory') {
    if (!state.kingdomRaidedAtDay) state.kingdomRaidedAtDay = {};
    state.kingdomRaidedAtDay[kingdom.id] = state.day;
    if (!kingdom.occupied) {
      kingdom.militaryPower = Math.max(32, Math.round(kingdom.militaryPower * 0.78));
      state.score += 220;
      campaign.battleLog.unshift(
        `نهب الجيش خزائن ${kingdom.name} وعاد محملاً بالغنائم (سعة ${carryCap}).`
      );
      addChronicle(
        state,
        'combat',
        `انتصار وغنيمة عند ${kingdom.name}! الجيش عائد محملاً بكامل الغنائم.`
      );
    } else {
      campaign.battleLog.unshift(
        `رُفعت رايتك فوق ${kingdom.name}! بقيت حامية من ${totalTroopCount(campaign.garrisonDetached ?? { spearman: 0, archer: 0, cavalry: 0, engineer: 0 })} جندياً وعاد الباقون.`
      );
      addChronicle(
        state,
        'combat',
        `تم احتلال ${kingdom.name} وضمّها تحت رايتك مع خراج يومي دائم!`
      );
    }
    soundEngine.playFanfare();
  } else {
    campaign.battleLog.unshift(`انسحب الجيش بنظام عائداً إلى قلعة الصمود.`);
    addChronicle(state, 'combat', `انسحبت قواتك من حصار ${kingdom.name} لحفظ الأرواح.`);
  }

  // Remove any outbound map expedition for this campaign and push inbound return expedition
  state.expeditions = state.expeditions.filter(
    (e) => !(e.kind === 'player_campaign' && e.payload?.campaignId === campaign.id)
  );
  state.expeditions.push({
    id: uid('exp_camp_ret'),
    kind: 'player_campaign',
    kingdomId: kingdom.id,
    direction: 'inbound',
    progress: 0,
    durationSec: campaign.marchDurationSec,
    label: `عودة الجيش من ${kingdom.name}`,
    payload: {
      campaignId: campaign.id,
      armyStrength: totalTroopCount(campaign.troopsAlive),
    },
  });
}

export function resolveCampaignVictoryDecision(
  state: GameState,
  decision: CampaignVictoryDecision
): { ok: boolean; error?: string } {
  const campaign = state.activeCampaign;
  if (!campaign || campaign.phase !== 'awaiting_decision') {
    return { ok: false, error: 'لا توجد قلعة مهزومة بانتظار القرار الآن.' };
  }
  const kingdom = state.kingdoms.find((k) => k.id === campaign.kingdomId);
  if (!kingdom) {
    return { ok: false, error: 'المملكة المستهدفة غير موجودة.' };
  }

  campaign.victoryDecision = decision;

  if (decision === 'occupy') {
    const plan = computeOccupationGarrisonPlan(campaign.troopsAlive);
    campaign.garrisonDetached = { ...plan.stay };
    campaign.troopsAlive = { ...plan.returning };

    kingdom.occupied = true;
    kingdom.occupiedAtDay = state.day;
    kingdom.garrisonAssigned = plan.stayCount;
    kingdom.relation = 100;
    kingdom.stance = 'allied';
    kingdom.treaties = {
      peace: true,
      trade: true,
      alliance: false,
      techShared: true,
    };

    // Cancel any incoming enemy raids from this newly conquered fortress
    state.expeditions = state.expeditions.filter(
      (e) => !(e.kind === 'enemy_raid' && e.kingdomId === kingdom.id)
    );

    // Grant conquered kingdom's military technology if not yet unlocked
    if (!state.unlockedTechs.includes(kingdom.techBonusId)) {
      state.unlockedTechs.push(kingdom.techBonusId);
      if (kingdom.techBonusId === 'reinforced_masonry') {
        state.structures.forEach((st) => {
          if (st.zone === 'wall' || st.zone === 'gate' || st.zone === 'tower') {
            st.maxHp = Math.round(st.maxHp * 1.25);
            st.hp = Math.round(st.hp * 1.25);
          }
        });
      }
      addChronicle(
        state,
        'diplomacy',
        `بفتح ${kingdom.name} اكتسبتم تقنية: ${kingdom.techBonusName}!`
      );
    }

    kingdom.chatHistory.push({
      id: uid('msg'),
      sender: 'system',
      text: `سقطت القلعة وتم إخضاعها تحت راية قلعة الصمود، وتلتزم بدفع الخراج اليومي.`,
      timestampDay: state.day,
    });

    state.score += 400;
    transitionToReturning(
      state,
      campaign,
      kingdom,
      'victory',
      GAME_BALANCE.campaign.occupyImmediateLootRatio
    );
    return { ok: true };
  }

  // Decision: 'loot'
  transitionToReturning(state, campaign, kingdom, 'victory', 1.0);
  return { ok: true };
}

export function orderCampaignRetreat(state: GameState): void {
  const campaign = state.activeCampaign;
  if (!campaign || campaign.phase !== 'engaging' || campaign.retreating) return;
  const kingdom = state.kingdoms.find((k) => k.id === campaign.kingdomId);
  if (!kingdom) return;

  campaign.retreating = true;

  // Small orderly disengagement attrition (~12% rounded down only if archers remain alive)
  if (campaign.enemyArchersHp > 0) {
    const coverFactor = clamp(campaign.enemyArchersHp / campaign.enemyArchersMaxHp, 0.2, 1);
    for (const sType of ['spearman', 'cavalry', 'archer', 'engineer'] as SoldierType[]) {
      const alive = campaign.troopsAlive[sType];
      if (alive > 1) {
        const lost = Math.min(
          alive - 1,
          Math.floor(alive * GAME_BALANCE.campaign.retreatPenaltyRatio * coverFactor)
        );
        campaign.troopsAlive[sType] -= lost;
      }
    }
  }

  transitionToReturning(state, campaign, kingdom, 'retreat');
}

function finalizeCampaignArrival(state: GameState, campaign: ActiveCampaign): void {
  const kingdom = state.kingdoms.find((k) => k.id === campaign.kingdomId);
  const kingdomName = kingdom?.name ?? 'المملكة المجاورة';

  // Return surviving soldiers back to home castle units!
  let spawnIdx = state.units.filter((u) => u.faction === 'player').length;
  for (const sType of ['spearman', 'archer', 'cavalry', 'engineer'] as SoldierType[]) {
    const count = campaign.troopsAlive[sType];
    for (let i = 0; i < count; i++) {
      state.units.push(spawnPlayerUnit(sType, state.unlockedTechs, spawnIdx));
      spawnIdx += 1;
    }
  }

  // Deposit captured loot into castle treasury
  const loot = campaign.lootCaptured;
  state.resources.gold += loot.gold;
  state.resources.stone += loot.stone;
  state.resources.wood += loot.wood;
  state.resources.iron += loot.iron;
  state.resources.food += loot.food;
  state.ratesPerMin = computeRatesPerMin(state);

  const detached = campaign.garrisonDetached ?? {
    spearman: 0,
    archer: 0,
    cavalry: 0,
    engineer: 0,
  };
  const garrisonDetachedCount = totalTroopCount(detached);

  const troopsLost: Record<SoldierType, number> = {
    spearman: Math.max(
      0,
      campaign.troopsInitial.spearman - campaign.troopsAlive.spearman - detached.spearman
    ),
    archer: Math.max(
      0,
      campaign.troopsInitial.archer - campaign.troopsAlive.archer - detached.archer
    ),
    cavalry: Math.max(
      0,
      campaign.troopsInitial.cavalry - campaign.troopsAlive.cavalry - detached.cavalry
    ),
    engineer: Math.max(
      0,
      campaign.troopsInitial.engineer - campaign.troopsAlive.engineer - detached.engineer
    ),
  };

  const outcome = campaign.retreating ? 'retreat' : 'victory';
  const totalSurvivors = totalTroopCount(campaign.troopsAlive);
  const totalLost = totalTroopCount(troopsLost);

  const report: CampaignBattleReport = {
    id: campaign.id,
    kingdomId: campaign.kingdomId,
    kingdomName,
    outcome,
    decision: campaign.victoryDecision,
    garrisonDetachedCount,
    day: state.day,
    troopsSent: { ...campaign.troopsInitial },
    troopsSurvived: { ...campaign.troopsAlive },
    troopsLost,
    lootCaptured: { ...loot },
    carryCapacity: computeCarryCapacity(campaign.troopsAlive),
    summary:
      outcome === 'victory'
        ? campaign.victoryDecision === 'occupy'
          ? `تم فتح واحتلال ${kingdomName}! بقيت حامية من ${garrisonDetachedCount} جندياً لحفظها وعاد ${totalSurvivors} مقاتلاً (الخسائر: ${totalLost}).`
          : `اقتحمت قواتك حصن ${kingdomName} ونهبت خزائنه، وعاد ${totalSurvivors} مقاتلاً بالغنائم (الخسائر: ${totalLost}).`
        : `انسحبت قواتك من ${kingdomName} وعاد ${totalSurvivors} مقاتلاً إلى القلعة سالمين.`,
  };

  state.lastCampaignReport = report;
  state.activeCampaign = null;
  state.expeditions = state.expeditions.filter(
    (e) => !(e.kind === 'player_campaign' && e.payload?.campaignId === campaign.id)
  );

  soundEngine.playTradeChime();
  addChronicle(
    state,
    'combat',
    `عاد الجيش إلى القلعة من ${kingdomName} محمّلاً بـ ${loot.gold} ذهب و${loot.iron} حديد و${loot.food} مؤن.`
  );
}

function applyPlayerCasualties(
  troopsAlive: Record<SoldierType, number>,
  damagePool: number
): number {
  // Frontline order: spearmen absorb first, then cavalry, then archers, then engineers
  const order: SoldierType[] = ['spearman', 'cavalry', 'archer', 'engineer'];
  let remainingDmg = damagePool;
  let totalLost = 0;

  for (const sType of order) {
    if (remainingDmg <= 0) break;
    const count = troopsAlive[sType];
    if (count <= 0) continue;
    const unitHp = SOLDIER_SPECS[sType].hp;
    const kills = Math.min(count, Math.floor(remainingDmg / unitHp));
    if (kills > 0) {
      troopsAlive[sType] -= kills;
      totalLost += kills;
      remainingDmg -= kills * unitHp;
    }
  }
  return totalLost;
}

export function stepOffensiveCampaign(state: GameState, dt: number): void {
  const campaign = state.activeCampaign;
  if (!campaign) return;

  const kingdom = state.kingdoms.find((k) => k.id === campaign.kingdomId);
  if (!kingdom) {
    state.activeCampaign = null;
    return;
  }

  if (campaign.phase === 'marching') {
    campaign.marchProgress = Math.min(
      1,
      campaign.marchProgress + dt / campaign.marchDurationSec
    );
    if (campaign.marchProgress >= 1) {
      campaign.phase = 'engaging';
      campaign.battleTickAccum = 0.5;
      campaign.battleLog.unshift(`وصلت الطلائع أمام بوابة ${kingdom.name}! بدأ الحصار.`);
      soundEngine.playAlarm();
      addChronicle(state, 'combat', `بدأت معركة حصار ${kingdom.name}!`);
      state.expeditions = state.expeditions.filter(
        (e) => !(e.kind === 'player_campaign' && e.payload?.campaignId === campaign.id)
      );
    }
    return;
  }

  if (campaign.phase === 'awaiting_decision') {
    return;
  }

  if (campaign.phase === 'returning') {
    campaign.marchProgress = Math.min(
      1,
      campaign.marchProgress + dt / campaign.marchDurationSec
    );
    if (campaign.marchProgress >= 1) {
      finalizeCampaignArrival(state, campaign);
    }
    return;
  }

  // Phase === 'engaging' (1-second tactical combat ticks)
  campaign.battleElapsedSec += dt;
  campaign.battleTickAccum += dt;
  if (campaign.battleTickAccum < 1) return;
  campaign.battleTickAccum -= 1;

  const alive = campaign.troopsAlive;
  const barracks = state.structures.find((s) => s.type === 'barracks');
  const upgradeStages = getCombatUpgradeStages(barracks?.level ?? 1, state.unlockedTechs);
  const upgradeMult = Math.pow(1.18, upgradeStages);
  const moraleMult = 0.75 + (state.morale / 100) * 0.25;
  const hasSteelArrows = state.unlockedTechs.includes('steel_arrows');
  const hasCavalryShock = state.unlockedTechs.includes('cavalry_shock');

  const spearPower = alive.spearman * SOLDIER_SPECS.spearman.damage * upgradeMult * moraleMult;
  const archerPower =
    alive.archer *
    SOLDIER_SPECS.archer.damage *
    (hasSteelArrows ? 1.25 : 1) *
    upgradeMult *
    moraleMult;
  const cavalryPower =
    alive.cavalry *
    SOLDIER_SPECS.cavalry.damage *
    (hasCavalryShock ? 1.25 : 1) *
    upgradeMult *
    moraleMult;
  const engineerSiegePower = alive.engineer * 28; // المهندسون يصنعون سُلّم/كبش ميداني لتحطيم البوابة

  // Player army damage allocation based on priority & gate breach state
  if (campaign.enemyGateHp > 0) {
    if (campaign.priority === 'gate') {
      const gateDmg = spearPower * 0.95 + cavalryPower * 1.1 + archerPower * 0.3 + engineerSiegePower;
      const archerSuppressDmg = archerPower * 0.75;
      campaign.enemyGateHp = Math.max(0, campaign.enemyGateHp - Math.round(gateDmg));
      campaign.enemyArchersHp = Math.max(0, campaign.enemyArchersHp - Math.round(archerSuppressDmg));
    } else {
      const archerFocusDmg = archerPower * 1.25 + spearPower * 0.25 + cavalryPower * 0.25;
      const gateChipDmg = spearPower * 0.55 + cavalryPower * 0.65 + engineerSiegePower * 0.8;
      campaign.enemyArchersHp = Math.max(0, campaign.enemyArchersHp - Math.round(archerFocusDmg));
      campaign.enemyGateHp = Math.max(0, campaign.enemyGateHp - Math.round(gateChipDmg));
    }

    if (campaign.enemyGateHp <= 0) {
      campaign.battleLog.unshift(`تحطمت بوابة ${kingdom.name}! الفرسان والرماح يقتحمون الساحة!`);
      soundEngine.playSiegeImpact();
    }
  } else {
    // Gate is breached -> all forces storm the garrison & remaining archers
    const stormDmg =
      spearPower * 1.05 + cavalryPower * 1.25 + archerPower * 1.0 + alive.engineer * 8;
    campaign.enemyGarrisonHp = Math.max(0, campaign.enemyGarrisonHp - Math.round(stormDmg));
    if (campaign.enemyArchersHp > 0) {
      campaign.enemyArchersHp = Math.max(
        0,
        campaign.enemyArchersHp - Math.round(archerPower * 0.5)
      );
    }
  }

  // Enemy retaliation damage against player troops
  const archerFireRatio =
    campaign.enemyArchersMaxHp > 0
      ? campaign.enemyArchersHp / campaign.enemyArchersMaxHp
      : 0;
  const garrisonRatio =
    campaign.enemyGarrisonMaxHp > 0
      ? campaign.enemyGarrisonHp / campaign.enemyGarrisonMaxHp
      : 0;

  // Shield cover from spearmen reduces incoming arrow damage
  const shieldMitigation = clamp(1 - alive.spearman * 0.025, 0.55, 1.0);
  const incomingArchersDmg =
    campaign.enemyArchersHp > 0
      ? (65 + kingdom.militaryPower * 1.35) * (0.4 + 0.6 * archerFireRatio) * shieldMitigation
      : 0;
  const incomingGarrisonDmg =
    campaign.enemyGateHp <= 0 && campaign.enemyGarrisonHp > 0
      ? (95 + kingdom.militaryPower * 1.8) * (0.45 + 0.55 * garrisonRatio)
      : 0;

  const totalEnemyDmg = incomingArchersDmg + incomingGarrisonDmg;
  const lostCount = applyPlayerCasualties(campaign.troopsAlive, totalEnemyDmg);
  if (lostCount > 0) {
    campaign.battleLog.unshift(`استشهد ${lostCount} من جنودك تحت نيران الحصن.`);
  }

  if (campaign.battleLog.length > 8) {
    campaign.battleLog.length = 8;
  }

  // Check end-of-engagement conditions
  if (totalTroopCount(campaign.troopsAlive) <= 0) {
    // Total Defeat
    const lost: Record<SoldierType, number> = { ...campaign.troopsInitial };
    state.lastCampaignReport = {
      id: campaign.id,
      kingdomId: campaign.kingdomId,
      kingdomName: kingdom.name,
      outcome: 'defeat',
      day: state.day,
      troopsSent: { ...campaign.troopsInitial },
      troopsSurvived: { spearman: 0, archer: 0, cavalry: 0, engineer: 0 },
      troopsLost: lost,
      lootCaptured: { gold: 0, stone: 0, wood: 0, iron: 0, food: 0 },
      carryCapacity: 0,
      summary: `صمدت دفاعات ${kingdom.name} وأبادت حملتك بالكامل؛ تراجعت المعنويات في القلعة.`,
    };
    state.morale = Math.max(25, state.morale - 8);
    state.activeCampaign = null;
    soundEngine.playAlarm();
    addChronicle(state, 'combat', `كارثة عسكرية: هُزمت حملتك أمام أسوار ${kingdom.name}!`);
    return;
  }

  if (campaign.enemyGateHp <= 0 && campaign.enemyGarrisonHp <= 0) {
    campaign.phase = 'awaiting_decision';
    campaign.battleLog.unshift(
      `سقطت دفاعات ${kingdom.name} بالكامل! اختر قراركم: احتلال القلعة أم نهبها.`
    );
    soundEngine.playFanfare();
    addChronicle(
      state,
      'combat',
      `انتصرت قواتك عند ${kingdom.name}! بانتظار قراركم: احتلال القلعة أم نهبها.`
    );
  }
}

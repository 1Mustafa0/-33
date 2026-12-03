import { GAME_BALANCE, type EconomicBuildingType } from '../config/balance';
import {
  BUILDING_SPECS,
  createInitialKingdoms,
  createInitialStructures,
  SOLDIER_SPECS,
} from '../data/gameData';
import { soundEngine } from '../audio/soundEngine';
import {
  computeDailyEconomyBreakdown,
  stepEconomyAndMorale,
  type FacilityWorkerState,
} from './economy';
import {
  createInitialLogisticsState,
  stepCastleLogistics,
} from './logistics';
import { stepOffensiveCampaign } from './campaign';
import type {
  AIDoctrine,
  CastleStructure,
  DifficultyLevel,
  GameState,
  Kingdom,
  MilitaryTechId,
  ResourceKey,
  Resources,
  SoldierType,
  UnitEntity,
} from '../types/game';

let nextUid = 1;
export function uid(prefix: string): string {
  nextUid += 1;
  return `${prefix}_${nextUid}_${Math.floor(Math.random() * 1000)}`;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function canAfford(resources: Resources, cost: Partial<Resources>): boolean {
  return (Object.keys(cost) as ResourceKey[]).every(
    (k) => (resources[k] ?? 0) >= (cost[k] ?? 0)
  );
}

export function spendResources(resources: Resources, cost: Partial<Resources>): Resources {
  const next = { ...resources };
  for (const k of Object.keys(cost) as ResourceKey[]) {
    next[k] = Math.max(0, next[k] - (cost[k] ?? 0));
  }
  return next;
}

export function getStructureActionCost(structure: CastleStructure): Partial<Resources> {
  const base = BUILDING_SPECS[structure.type].baseCost;
  const mult = structure.built ? 1 + structure.level * 0.55 : 1;
  const result: Partial<Resources> = {};
  for (const k of Object.keys(base) as ResourceKey[]) {
    result[k] = Math.round((base[k] ?? 0) * mult);
  }
  return result;
}

export function getRepairCost(structure: CastleStructure): Partial<Resources> {
  const missing = Math.max(0, structure.maxHp - structure.hp);
  return {
    stone: Math.max(8, Math.round(missing * 0.06)),
    wood: Math.max(4, Math.round(missing * 0.025)),
  };
}

export function computeWallIntegrityPct(structures: CastleStructure[]): number {
  const walls = structures.filter(
    (s) => s.built && (s.zone === 'wall' || s.zone === 'gate' || s.zone === 'tower')
  );
  if (walls.length === 0) return 100;
  const cur = walls.reduce((sum, s) => sum + s.hp, 0);
  const max = walls.reduce((sum, s) => sum + s.maxHp, 0);
  return max > 0 ? Math.round((cur / max) * 100) : 100;
}

export function computeSoldierCounts(units: UnitEntity[]): Record<SoldierType, number> {
  const counts: Record<SoldierType, number> = {
    spearman: 0,
    archer: 0,
    cavalry: 0,
    engineer: 0,
  };
  for (const u of units) {
    if (u.faction === 'player' && u.hp > 0) {
      counts[u.unitClass as SoldierType] += 1;
    }
  }
  return counts;
}

export function computeDefenseRating(state: GameState): number {
  const builtDefense = state.structures
    .filter((s) => s.built && (s.zone === 'wall' || s.zone === 'gate' || s.zone === 'tower'))
    .reduce((acc, s) => acc + s.level * 14 + (s.hp / Math.max(1, s.maxHp)) * 10, 0);
  const counts = computeSoldierCounts(state.units);
  const armyPower =
    counts.spearman * 6 + counts.archer * 7 + counts.cavalry * 12 + counts.engineer * 5;
  const techBonus = state.unlockedTechs.length * 14;
  return Math.round(builtDefense + armyPower + techBonus);
}

export function spawnPlayerUnit(
  soldierType: SoldierType,
  unlockedTechs: MilitaryTechId[],
  indexOffset = 0
): UnitEntity {
  const spec = SOLDIER_SPECS[soldierType];
  const hasSteelArrows = unlockedTechs.includes('steel_arrows');
  const hasCavalryShock = unlockedTechs.includes('cavalry_shock');

  let spawnX = 500 + ((indexOffset % 5) - 2) * 26;
  let spawnY = 395 + Math.floor(indexOffset / 5) * 18;
  let state: UnitEntity['state'] = 'patrol';

  if (soldierType === 'archer') {
    spawnX = indexOffset % 2 === 0 ? 310 + (indexOffset % 3) * 40 : 620 + (indexOffset % 3) * 40;
    spawnY = 462;
    state = 'garrison';
  } else if (soldierType === 'spearman') {
    spawnX = 460 + (indexOffset % 4) * 26;
    spawnY = 442;
    state = 'garrison';
  } else if (soldierType === 'cavalry') {
    spawnX = 415 + (indexOffset % 3) * 35;
    spawnY = 375;
    state = 'patrol';
  } else if (soldierType === 'engineer') {
    spawnX = 535 + (indexOffset % 3) * 24;
    spawnY = 405;
    state = 'repair';
  }

  const dmgMult =
    soldierType === 'archer' && hasSteelArrows
      ? 1.25
      : soldierType === 'cavalry' && hasCavalryShock
      ? 1.25
      : 1;
  const spdMult = soldierType === 'cavalry' && hasCavalryShock ? 1.2 : 1;

  return {
    id: uid('unit'),
    faction: 'player',
    unitClass: soldierType,
    x: spawnX,
    y: spawnY,
    vx: 0,
    vy: 0,
    hp: spec.hp,
    maxHp: spec.hp,
    damage: Math.round(spec.damage * dmgMult),
    speed: Math.round(spec.speed * spdMult),
    range: spec.range,
    attackCooldown: 0,
    attackInterval: spec.attackInterval,
    morale: 100,
    stamina: 100,
    state,
    hitFlash: 0,
  };
}

export function createInitialGameState(
  difficulty: DifficultyLevel = 'normal',
  seed = 104729
): GameState {
  const structures = createInitialStructures();
  const kingdoms = createInitialKingdoms();
  if (difficulty === 'hard') {
    kingdoms.forEach((k) => {
      k.raidTimer = Math.round(k.raidTimer * 0.72);
      k.militaryPower = Math.round(k.militaryPower * 1.18);
    });
  }

  const initialUnits: UnitEntity[] = [];
  (Object.keys(GAME_BALANCE.soldiers) as SoldierType[]).forEach((sType) => {
    const count = GAME_BALANCE.soldiers[sType].startingCount;
    for (let i = 0; i < count; i++) {
      initialUnits.push(spawnPlayerUnit(sType, [], i));
    }
  });

  const startingResources: Resources =
    difficulty === 'hard'
      ? { food: 240, wood: 200, stone: 160, iron: 30, gold: 160 }
      : { ...GAME_BALANCE.startingResources };

  const initialLogistics = createInitialLogisticsState();

  const initialState: GameState = {
    phase: 'TITLE',
    seed,
    difficulty,
    activeView: 'CASTLE',
    day: 1,
    dayProgress: 0,
    score: 0,
    resources: startingResources,
    ratesPerMin: { gold: 3, stone: 4.5, wood: 10, iron: 0, food: 6 },
    morale: GAME_BALANCE.startingMorale,
    desertionWarning: false,
    sallyActive: false,
    aiDoctrine: 'balanced_defense',
    aiActionCooldown: 3.5,
    structures,
    selectedStructureId: 'gate_south',
    units: initialUnits,
    projectiles: [],
    particles: [],
    floatingTexts: [],
    trainingQueue: [],
    unlockedTechs: [],
    kingdoms,
    selectedKingdomId: 'ash_citadel',
    expeditions: [],
    activeCampaign: null,
    lastCampaignReport: null,
    kingdomRaidedAtDay: {},
    chronicle: [
      {
        id: uid('log'),
        day: 1,
        category: 'ai_steward',
        text: 'توليت قيادة قلعة الصمود. توزيع البداية يحقق +6 غذاء و+3 ذهب يومياً.',
      },
    ],
    screenShake: 0,
    hitstopTimer: 0,
    wavesRepelled: 0,
    treatiesSigned: 2,
    caravansCompleted: 0,
    facilityBuffers: initialLogistics.facilityBuffers,
    logisticsCarriers: initialLogistics.logisticsCarriers,
    logisticsDeliveriesCount: initialLogistics.logisticsDeliveriesCount,
  };

  initialState.ratesPerMin = computeRatesPerMin(initialState);
  return initialState;
}

export function addChronicle(
  state: GameState,
  category: GameState['chronicle'][number]['category'],
  text: string
) {
  state.chronicle.unshift({
    id: uid('log'),
    day: state.day,
    category,
    text,
  });
  if (state.chronicle.length > 35) {
    state.chronicle.length = 35;
  }
}

export function extractFacilityStates(structures: CastleStructure[]): FacilityWorkerState[] {
  const ecoTypes: Set<string> = new Set(['farm', 'quarry', 'lumber', 'forge', 'market']);
  return structures
    .filter((s) => ecoTypes.has(s.type))
    .map((s) => ({
      id: s.id,
      type: s.type as EconomicBuildingType,
      level: s.level,
      built: s.built,
      hp: s.hp,
      workers: s.workersAssigned,
      lockedByPlayer: Boolean(s.lockedByPlayer),
    }));
}

export function computeRatesPerMin(state: GameState): Resources {
  const facilities = extractFacilityStates(state.structures);
  const soldierCounts = computeSoldierCounts(state.units);
  const breakdown = computeDailyEconomyBreakdown(
    facilities,
    soldierCounts,
    state.resources.wood,
    GAME_BALANCE.totalWorkers,
    state.kingdoms
  );
  return breakdown.netPerDay;
}

export function stanceFromRelation(relation: number, current: Kingdom['stance']): Kingdom['stance'] {
  if (current === 'war' && relation < -25) return 'war';
  if (relation >= 55) return 'allied';
  if (relation >= 15) return 'peace';
  if (relation <= -35) return 'hostile';
  return 'neutral';
}

function spawnSiegeWave(state: GameState, kingdom: Kingdom, strength: number) {
  const scale = state.difficulty === 'hard' ? 1.2 : 1.0;
  const countBase = Math.max(4, Math.round((strength / 14) * scale));
  const newEnemies: UnitEntity[] = [];

  for (let i = 0; i < countBase; i++) {
    const laneOffset = ((i % 5) - 2) * 44;
    const spawnY = 675 + Math.floor(i / 5) * 32;
    const roll = i % 5;
    let enemyClass: UnitEntity['unitClass'] = 'raider';
    let hp = 120 + state.day * 6;
    let damage = 14 + state.day * 0.6;
    let speed = 44;
    let range = 28;
    let attackInterval = 1.1;

    if (roll === 2) {
      enemyClass = 'battering_ram';
      hp = 360 + state.day * 18;
      damage = 46 + state.day * 2.2;
      speed = 27;
      range = 34;
      attackInterval = 1.9;
    } else if (roll === 1) {
      enemyClass = 'shieldbearer';
      hp = 210 + state.day * 9;
      damage = 13 + state.day * 0.5;
      speed = 36;
      range = 28;
      attackInterval = 1.25;
    } else if (roll === 4) {
      enemyClass = 'siege_archer';
      hp = 92 + state.day * 4;
      damage = 15 + state.day * 0.5;
      speed = 38;
      range = 190;
      attackInterval = 1.5;
    }

    newEnemies.push({
      id: uid('enemy'),
      faction: 'enemy',
      unitClass: enemyClass,
      x: 500 + laneOffset,
      y: spawnY,
      vx: 0,
      vy: 0,
      hp,
      maxHp: hp,
      damage,
      speed,
      range,
      attackCooldown: 0.4 + Math.random() * 0.5,
      attackInterval,
      morale: 100,
      stamina: 100,
      state: 'march',
      hitFlash: 0,
      kingdomId: kingdom.id,
    });
  }

  state.units.push(...newEnemies);
  state.screenShake = Math.max(state.screenShake, 7);
  soundEngine.playAlarm();
  addChronicle(
    state,
    'combat',
    `بدأت قوات ${kingdom.name} حصار الأسوار الجنوبية بقوة ${newEnemies.length} مقاتلاً وآلات دك!`
  );
}

function runAIQuartermaster(state: GameState) {
  if (state.aiDoctrine === 'off') return;
  const doctrine: AIDoctrine = state.aiDoctrine;

  const counts = computeSoldierCounts(state.units);
  const totalSoldiers = counts.spearman + counts.archer + counts.cavalry + counts.engineer;
  const wallPct = computeWallIntegrityPct(state.structures);
  const incomingRaids = state.expeditions.filter((e) => e.kind === 'enemy_raid').length;
  const activeEnemies = state.units.filter((u) => u.faction === 'enemy' && u.hp > 0).length;

  // 1. Dynamic Worker Allocation based on food balance & doctrine
  const farm = state.structures.find((s) => s.type === 'farm' && s.built);
  const quarry = state.structures.find((s) => s.type === 'quarry' && s.built);
  const lumber = state.structures.find((s) => s.type === 'lumber' && s.built);
  const market = state.structures.find((s) => s.type === 'market' && s.built);

  if (state.ratesPerMin.food < 4 && farm && farm.workersAssigned < 7) {
    farm.workersAssigned += 1;
    if (quarry && quarry.workersAssigned > 1) quarry.workersAssigned -= 1;
    addChronicle(state, 'ai_steward', 'المستشار الذكي: تم توجيه عمال إضافيين للحقول لتأمين المؤن.');
    return;
  }

  // 2. Emergency wall repair
  if (wallPct < 78) {
    const damaged = state.structures
      .filter((s) => s.built && (s.zone === 'wall' || s.zone === 'gate' || s.zone === 'tower') && s.hp < s.maxHp * 0.85)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (damaged) {
      const repairCost = getRepairCost(damaged);
      if (canAfford(state.resources, repairCost)) {
        state.resources = spendResources(state.resources, repairCost);
        damaged.hp = Math.min(damaged.maxHp, damaged.hp + Math.round(damaged.maxHp * 0.45));
        addChronicle(state, 'ai_steward', `المستشار الذكي: رمّم ${damaged.name} لحماية خط الدفاع.`);
        return;
      }
    }
  }

  // 3. Auto-train soldiers if queue has room and food economy supports it
  const canSustainMoreTroops = state.ratesPerMin.food > 2 && state.resources.food > 70;
  if (state.trainingQueue.length < 2 && canSustainMoreTroops) {
    let targetType: SoldierType | null = null;

    if (counts.engineer < 2 && (wallPct < 95 || totalSoldiers >= 6)) {
      targetType = 'engineer';
    } else if (doctrine === 'total_war' || incomingRaids > 0 || activeEnemies > 0 || doctrine === 'adaptive') {
      if (counts.archer < Math.max(4, counts.spearman)) {
        targetType = 'archer';
      } else if (counts.spearman < 6) {
        targetType = 'spearman';
      } else if (counts.cavalry < 3 && state.resources.gold > 140) {
        targetType = 'cavalry';
      }
    } else if (doctrine === 'balanced_defense' && totalSoldiers < 12) {
      targetType = counts.archer <= counts.spearman ? 'archer' : 'spearman';
    }

    if (targetType) {
      const cost = SOLDIER_SPECS[targetType].cost;
      if (canAfford(state.resources, cost)) {
        state.resources = spendResources(state.resources, cost);
        state.trainingQueue.push({
          id: uid('train'),
          soldierType: targetType,
          remainingSec: SOLDIER_SPECS[targetType].trainTimeSec,
          totalSec: SOLDIER_SPECS[targetType].trainTimeSec,
        });
        addChronicle(
          state,
          'ai_steward',
          `المستشار الذكي: أدرج تدريب (${SOLDIER_SPECS[targetType].name}) في الثكنات.`
        );
        return;
      }
    }
  }

  // 4. Smart construction / upgrades when surpluses exist
  if (doctrine === 'economic_boom' && farm && farm.level < 3 && state.resources.food < 160) {
    const cost = getStructureActionCost(farm);
    if (canAfford(state.resources, cost)) {
      state.resources = spendResources(state.resources, cost);
      farm.level += 1;
      farm.maxHp = Math.round(farm.maxHp * 1.25);
      farm.hp = farm.maxHp;
      addChronicle(state, 'ai_steward', 'المستشار الذكي: وسّع الحقول والمخازن لرفع إنتاج الغذاء.');
      return;
    }
  }

  if (doctrine === 'economic_boom' && market && market.level < 3 && state.resources.wood > 130) {
    const cost = getStructureActionCost(market);
    if (canAfford(state.resources, cost)) {
      state.resources = spendResources(state.resources, cost);
      market.level += 1;
      addChronicle(state, 'ai_steward', 'المستشار الذكي: طوّر سوق القوافل لزيادة عائد الذهب.');
      return;
    }
  }
  void incomingRaids;
  void activeEnemies;
  void lumber;
}

export function stepGameSimulation(state: GameState, rawDt: number): void {
  if (state.phase !== 'PLAYING') return;
  const dt = Math.min(rawDt, 0.05);

  if (state.screenShake > 0) {
    state.screenShake = Math.max(0, state.screenShake - dt * 18);
  }

  if (state.hitstopTimer > 0) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
    return;
  }

  // Day clock (10 seconds per strategic day)
  state.dayProgress += dt / GAME_BALANCE.dayDurationSec;
  if (state.dayProgress >= 1) {
    state.dayProgress -= 1;
    state.day += 1;
    state.score += 45;

    // Collect daily tribute from all occupied castles
    const occupiedCastles = state.kingdoms.filter((k) => k.occupied);
    if (occupiedCastles.length > 0) {
      let tributeGold = 0;
      for (const k of occupiedCastles) {
        state.resources.gold += GAME_BALANCE.campaign.dailyTributeGold;
        state.resources[k.specialtyKey] += GAME_BALANCE.campaign.dailyTributeSpecialty;
        tributeGold += GAME_BALANCE.campaign.dailyTributeGold;
      }
      addChronicle(
        state,
        'economy',
        `وصل خراج القلاع المحتلة (${occupiedCastles.length}): +${tributeGold} ذهب وموارد استراتيجية.`
      );
    }
  }

  // Stage 1 Economy & Morale Tick
  const facilities = extractFacilityStates(state.structures);
  const soldierCounts = computeSoldierCounts(state.units);
  state.ratesPerMin = computeDailyEconomyBreakdown(
    facilities,
    soldierCounts,
    state.resources.wood,
    GAME_BALANCE.totalWorkers,
    state.kingdoms
  ).netPerDay;

  const ecoResult = stepEconomyAndMorale(
    state.resources,
    state.morale,
    facilities,
    soldierCounts,
    dt,
    { includeProduction: false }
  );
  state.resources = ecoResult.resources;
  state.morale = ecoResult.morale;
  state.desertionWarning = ecoResult.desertionWarning;

  // Step logistics carriers: stockpiles ONLY rise when cargo arrives at depot/keep
  stepCastleLogistics(state, dt);

  // Apply desertion if morale < 40
  for (const [sType, count] of Object.entries(ecoResult.desertedSoldiers) as Array<[SoldierType, number]>) {
    for (let d = 0; d < count; d++) {
      const idx = state.units.findIndex((u) => u.faction === 'player' && u.unitClass === sType && u.hp > 0);
      if (idx !== -1) {
        state.units.splice(idx, 1);
        addChronicle(state, 'combat', `فرّ أحد ${SOLDIER_SPECS[sType].name} بسبب انخفاض المعنويات دون 40!`);
      }
    }
  }

  // Barracks training queue
  const barracks = state.structures.find((s) => s.type === 'barracks');
  const trainSpeed = barracks && barracks.built ? 1 + (barracks.level - 1) * 0.25 : 1;
  if (state.trainingQueue.length > 0 && state.resources.gold > 0) {
    const currentOrder = state.trainingQueue[0];
    currentOrder.remainingSec -= dt * trainSpeed;
    if (currentOrder.remainingSec <= 0) {
      state.trainingQueue.shift();
      const playerCount = state.units.filter((u) => u.faction === 'player').length;
      const newUnit = spawnPlayerUnit(currentOrder.soldierType, state.unlockedTechs, playerCount);
      state.units.push(newUnit);
      soundEngine.playBuild();
      state.floatingTexts.push({
        id: uid('ft'),
        x: newUnit.x,
        y: newUnit.y - 16,
        text: `+ ${SOLDIER_SPECS[currentOrder.soldierType].name}`,
        color: '#E8C57B',
        life: 1.5,
      });
    }
  }

  // AI Royal Quartermaster tick
  state.aiActionCooldown -= dt;
  if (state.aiActionCooldown <= 0) {
    state.aiActionCooldown = state.aiDoctrine === 'adaptive' ? 3.2 : 4.5;
    runAIQuartermaster(state);
  }

  // Kingdoms raid timers & diplomatic expedition ticks
  const playerDefense = computeDefenseRating(state);
  for (const k of state.kingdoms) {
    if (k.occupied) continue;
    const canAttack = !k.treaties.peace && !k.treaties.alliance && (k.stance === 'hostile' || k.stance === 'war' || k.relation < -15);
    if (canAttack) {
      k.raidTimer -= dt;
      if (k.raidTimer <= 0) {
        // Deterrence check: if player's defense is vastly superior and not at war, delay/cancel raid
        if (k.stance !== 'war' && playerDefense > k.militaryPower * 1.65 && Math.random() < 0.45) {
          k.raidTimer = 55;
          addChronicle(
            state,
            'diplomacy',
            `ترددت ${k.name} عن غزوكم بعد رصد قوة أسواركم وحاميتكم.`
          );
        } else {
          const nextCooldown = state.difficulty === 'hard' ? 52 : 68;
          k.raidTimer = nextCooldown + Math.random() * 20;
          const alreadyMarching = state.expeditions.some(
            (e) => e.kind === 'enemy_raid' && e.kingdomId === k.id
          );
          if (!alreadyMarching) {
            state.expeditions.push({
              id: uid('exp'),
              kind: 'enemy_raid',
              kingdomId: k.id,
              direction: 'inbound',
              progress: 0,
              durationSec: 18,
              label: `حملة حصار من ${k.name}`,
              payload: { armyStrength: k.militaryPower + state.day * 2 },
            });
            addChronicle(
              state,
              'combat',
              `تحذير استخباراتي: تحركت قوات ${k.name} نحو قلعتكم (تصل خلال 18 ثانية).`
            );
          }
        }
      }
    }
  }

  // Update map expeditions
  for (let i = state.expeditions.length - 1; i >= 0; i--) {
    const exp = state.expeditions[i];
    exp.progress += dt / exp.durationSec;
    if (exp.progress >= 1) {
      const k = state.kingdoms.find((item) => item.id === exp.kingdomId);
      if (exp.kind === 'trade_caravan' && k && exp.payload) {
        const rx = exp.payload.receiveResource ?? 'gold';
        const amt = exp.payload.receiveAmount ?? 0;
        state.resources[rx] += amt;
        state.caravansCompleted += 1;
        state.score += 35;
        k.relation = clamp(k.relation + 4, -100, 100);
        k.stance = stanceFromRelation(k.relation, k.stance);
        soundEngine.playTradeChime();
        addChronicle(
          state,
          'economy',
          `وصلت قافلة التجارة من ${k.name} وتحمل ${amt} من الموارد.`
        );
      } else if (exp.kind === 'envoy' && k && exp.payload) {
        const giftGold = exp.payload.giftGold ?? 0;
        const giftFood = exp.payload.giftFood ?? 0;
        const boost = Math.min(22, Math.round(giftGold / 12 + giftFood / 15 + 6));
        k.relation = clamp(k.relation + boost, -100, 100);
        k.stance = stanceFromRelation(k.relation, k.stance);
        if (k.stance !== 'war' && k.relation >= 0 && !k.treaties.peace) {
          k.treaties.peace = true;
          state.treatiesSigned += 1;
        }
        soundEngine.playFanfare();
        addChronicle(
          state,
          'diplomacy',
          `وصل مبعوثكم إلى ${k.name} وتحسّنت العلاقات (+${boost}).`
        );
      } else if (exp.kind === 'enemy_raid' && k) {
        if (k.treaties.peace || k.treaties.alliance) {
          addChronicle(
            state,
            'diplomacy',
            `انسحبت قوات ${k.name} عند الحدود احتراماً لمعاهدة السلام الموقعة.`
          );
        } else {
          spawnSiegeWave(state, k, exp.payload?.armyStrength ?? k.militaryPower);
        }
      }
      state.expeditions.splice(i, 1);
    }
  }

  // Update active offensive military campaign against neighboring castle
  stepOffensiveCampaign(state, dt);

  // Defensive Structures firing (Archer Towers, Mangonels, Boiling Oil)
  const enemies = state.units.filter((u) => u.faction === 'enemy' && u.hp > 0);
  const hadEnemiesBefore = enemies.length > 0;
  const hasSteelArrows = state.unlockedTechs.includes('steel_arrows');
  const hasHeavyCounterweight = state.unlockedTechs.includes('heavy_counterweight');
  const engineersAlive = state.units.filter(
    (u) => u.faction === 'player' && u.unitClass === 'engineer' && u.hp > 0
  ).length;
  const moraleFactor = 0.65 + (state.morale / 100) * 0.35;

  for (const s of state.structures) {
    if (!s.built || s.hp <= 0 || !s.range || !s.fireRate) continue;
    s.cooldown = Math.max(0, (s.cooldown ?? 0) - dt);
    if (s.cooldown > 0 || enemies.length === 0) continue;

    if (s.type === 'oil_trap') {
      const gateTargets = enemies.filter(
        (e) => Math.hypot(e.x - 500, e.y - 500) <= (s.range ?? 105)
      );
      if (gateTargets.length > 0) {
        s.cooldown = s.fireRate;
        const dmg = (s.damage ?? 65) * (1 + (s.level - 1) * 0.35);
        for (const t of gateTargets) {
          t.hp -= dmg;
          t.hitFlash = 0.2;
        }
        for (let p = 0; p < 14; p++) {
          state.particles.push({
            x: 500 + (Math.random() - 0.5) * 56,
            y: 495 + (Math.random() - 0.5) * 20,
            vx: (Math.random() - 0.5) * 70,
            vy: 20 + Math.random() * 55,
            life: 0.55,
            maxLife: 0.55,
            size: 4 + Math.random() * 4,
            color: p % 2 === 0 ? '#F97316' : '#FACC15',
          });
        }
        state.floatingTexts.push({
          id: uid('ft'),
          x: 500,
          y: 465,
          text: `زيت مغلي -${Math.round(dmg)}`,
          color: '#FB923C',
          life: 1.1,
        });
        soundEngine.playSiegeImpact();
      }
      continue;
    }

    const effectiveRange =
      s.type === 'mangonel' && hasHeavyCounterweight ? s.range * 1.25 : s.range;

    let closestEnemy: UnitEntity | null = null;
    let closestDist = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - s.x, e.y - s.y);
      if (d <= effectiveRange && d < closestDist) {
        closestDist = d;
        closestEnemy = e;
      }
    }

    if (closestEnemy) {
      const engBoost = s.type === 'mangonel' && engineersAlive > 0 ? 0.8 : 1;
      s.cooldown = (s.fireRate / moraleFactor) * engBoost;
      if (s.type === 'archer_tower') {
        const dmg =
          (s.damage ?? 24) *
          (1 + (s.level - 1) * 0.35) *
          (hasSteelArrows ? 1.25 : 1) *
          moraleFactor;
        state.projectiles.push({
          id: uid('proj'),
          kind: 'arrow',
          faction: 'player',
          startX: s.x,
          startY: s.y - 12,
          x: s.x,
          y: s.y - 12,
          targetX: closestEnemy.x + closestEnemy.vx * 0.18,
          targetY: closestEnemy.y + closestEnemy.vy * 0.18,
          progress: 0,
          duration: Math.max(0.18, closestDist / 480),
          arcHeight: 28,
          damage: dmg,
          splashRadius: 0,
        });
        soundEngine.playArrow();
      } else if (s.type === 'mangonel') {
        const dmg =
          (s.damage ?? 78) *
          (1 + (s.level - 1) * 0.35) *
          (hasHeavyCounterweight ? 1.3 : 1);
        state.projectiles.push({
          id: uid('proj'),
          kind: 'boulder',
          faction: 'player',
          startX: s.x,
          startY: s.y - 10,
          x: s.x,
          y: s.y - 10,
          targetX: closestEnemy.x,
          targetY: closestEnemy.y,
          progress: 0,
          duration: Math.max(0.45, closestDist / 260),
          arcHeight: 82,
          damage: dmg,
          splashRadius: hasHeavyCounterweight ? 68 : 52,
        });
      }
    }
  }

  // Update Units (Player + Enemy)
  const gate = state.structures.find((s) => s.id === 'gate_south');
  const keep = state.structures.find((s) => s.id === 'keep_main');
  const southWalls = state.structures.filter(
    (s) => s.built && (s.zone === 'wall' || s.zone === 'gate')
  );
  const gateBreached = !gate || gate.hp <= 0 || southWalls.some((w) => w.hp <= 0);
  const repairSpeedBonus = state.unlockedTechs.includes('reinforced_masonry') ? 1.35 : 1;

  for (const u of state.units) {
    if (u.hp <= 0) continue;
    u.hitFlash = Math.max(0, u.hitFlash - dt);
    u.attackCooldown = Math.max(0, u.attackCooldown - dt);

    if (u.faction === 'player') {
      // Friendly unit AI
      if (u.unitClass === 'engineer') {
        const damagedStructure = state.structures
          .filter((s) => s.built && s.hp > 0 && s.hp < s.maxHp)
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (damagedStructure) {
          const targetY = Math.min(460, damagedStructure.y - 16);
          const dx = damagedStructure.x - u.x;
          const dy = targetY - u.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 28) {
            u.vx = (dx / dist) * u.speed;
            u.vy = (dy / dist) * u.speed;
            u.x += u.vx * dt;
            u.y += u.vy * dt;
          } else {
            u.vx = 0;
            u.vy = 0;
            if (u.attackCooldown <= 0) {
              u.attackCooldown = 1.0;
              const healAmt = Math.round(14 * repairSpeedBonus * moraleFactor);
              damagedStructure.hp = Math.min(damagedStructure.maxHp, damagedStructure.hp + healAmt);
              state.particles.push({
                x: damagedStructure.x + (Math.random() - 0.5) * 24,
                y: damagedStructure.y,
                vx: (Math.random() - 0.5) * 35,
                vy: -25 - Math.random() * 20,
                life: 0.35,
                maxLife: 0.35,
                size: 3,
                color: '#FBBF24',
              });
            }
          }
          continue;
        }
      }

      // Archers fire from walls/towers
      if (u.unitClass === 'archer') {
        let target: UnitEntity | null = null;
        let minDist = Infinity;
        for (const e of enemies) {
          const d = Math.hypot(e.x - u.x, e.y - u.y);
          if (d <= u.range && d < minDist) {
            minDist = d;
            target = e;
          }
        }
        if (target && u.attackCooldown <= 0) {
          u.attackCooldown = u.attackInterval / moraleFactor;
          state.projectiles.push({
            id: uid('proj'),
            kind: 'arrow',
            faction: 'player',
            startX: u.x,
            startY: u.y - 6,
            x: u.x,
            y: u.y - 6,
            targetX: target.x,
            targetY: target.y,
            progress: 0,
            duration: Math.max(0.18, minDist / 450),
            arcHeight: 24,
            damage: u.damage * moraleFactor,
            splashRadius: 0,
          });
          soundEngine.playArrow();
        }
        continue;
      }

      // Spearmen & Cavalry combat
      let nearestEnemy: UnitEntity | null = null;
      let nearestDist = Infinity;
      for (const e of enemies) {
        const d = Math.hypot(e.x - u.x, e.y - u.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearestEnemy = e;
        }
      }

      const canEngageOutside =
        (u.unitClass === 'cavalry' && state.sallyActive && u.hp > u.maxHp * 0.3) ||
        gateBreached;

      if (nearestEnemy && (nearestEnemy.y <= 515 || canEngageOutside)) {
        if (nearestDist > u.range) {
          const dx = nearestEnemy.x - u.x;
          const dy = nearestEnemy.y - u.y;
          u.vx = (dx / nearestDist) * u.speed;
          u.vy = (dy / nearestDist) * u.speed;
          u.x += u.vx * dt;
          u.y += u.vy * dt;
        } else {
          u.vx = 0;
          u.vy = 0;
          if (u.attackCooldown <= 0) {
            u.attackCooldown = u.attackInterval / moraleFactor;
            const bonusVsRam =
              u.unitClass === 'cavalry' && nearestEnemy.unitClass === 'battering_ram' ? 1.45 : 1;
            nearestEnemy.hp -= u.damage * moraleFactor * bonusVsRam;
            nearestEnemy.hitFlash = 0.14;
            soundEngine.playSwordClink();
          }
        }
      } else {
        // Return to defensive post inside courtyard
        const homeX = u.unitClass === 'cavalry' ? 430 : 500;
        const homeY = u.unitClass === 'cavalry' ? 385 : 445;
        const dx = homeX - u.x;
        const dy = homeY - u.y;
        const d = Math.hypot(dx, dy);
        if (d > 26) {
          u.vx = (dx / d) * u.speed;
          u.vy = (dy / d) * u.speed;
          u.x += u.vx * dt;
          u.y += u.vy * dt;
        } else {
          u.vx = 0;
          u.vy = 0;
        }
      }
    } else {
      // Enemy AI: advance toward gate/walls or through breach to Keep
      const defenders = state.units.filter((f) => f.faction === 'player' && f.hp > 0);
      let nearestDefender: UnitEntity | null = null;
      let defenderDist = Infinity;
      for (const f of defenders) {
        if (f.unitClass === 'archer' && !gateBreached) continue;
        const d = Math.hypot(f.x - u.x, f.y - u.y);
        if (d < defenderDist) {
          defenderDist = d;
          nearestDefender = f;
        }
      }

      if (u.unitClass === 'siege_archer' && nearestDefender && defenderDist <= u.range) {
        u.vx = 0;
        u.vy = 0;
        if (u.attackCooldown <= 0) {
          u.attackCooldown = u.attackInterval;
          state.projectiles.push({
            id: uid('proj'),
            kind: 'arrow',
            faction: 'enemy',
            startX: u.x,
            startY: u.y - 6,
            x: u.x,
            y: u.y - 6,
            targetX: nearestDefender.x,
            targetY: nearestDefender.y,
            progress: 0,
            duration: Math.max(0.22, defenderDist / 420),
            arcHeight: 24,
            damage: u.damage,
            splashRadius: 0,
          });
        }
        continue;
      }

      if (nearestDefender && defenderDist <= Math.max(u.range, 48) && u.unitClass !== 'battering_ram') {
        if (defenderDist > u.range) {
          const dx = nearestDefender.x - u.x;
          const dy = nearestDefender.y - u.y;
          u.vx = (dx / defenderDist) * u.speed;
          u.vy = (dy / defenderDist) * u.speed;
          u.x += u.vx * dt;
          u.y += u.vy * dt;
        } else {
          u.vx = 0;
          u.vy = 0;
          if (u.attackCooldown <= 0) {
            u.attackCooldown = u.attackInterval;
            nearestDefender.hp -= u.damage;
            nearestDefender.hitFlash = 0.14;
            soundEngine.playSwordClink();
          }
        }
        continue;
      }

      // Target gate or keep
      let targetStructure: CastleStructure | undefined = gate && gate.hp > 0 ? gate : undefined;
      if (!targetStructure) {
        const intactSouthWall = southWalls.find((w) => w.hp > 0);
        if (!gateBreached && intactSouthWall) {
          targetStructure = intactSouthWall;
        } else {
          targetStructure = keep;
        }
      }

      if (targetStructure) {
        const contactY = targetStructure.y + targetStructure.height * 0.5 + 14;
        const targetX = clamp(u.x, targetStructure.x - targetStructure.width * 0.38, targetStructure.x + targetStructure.width * 0.38);
        const dx = targetX - u.x;
        const dy = (gateBreached && targetStructure.type === 'keep' ? targetStructure.y + 35 : contactY) - u.y;
        const d = Math.hypot(dx, dy);

        if (d > u.range) {
          u.vx = (dx / d) * u.speed;
          u.vy = (dy / d) * u.speed;
          u.x += u.vx * dt;
          u.y += u.vy * dt;
        } else {
          u.vx = 0;
          u.vy = 0;
          if (u.attackCooldown <= 0) {
            u.attackCooldown = u.attackInterval;
            targetStructure.hp = Math.max(0, targetStructure.hp - u.damage);
            if (u.unitClass === 'battering_ram') {
              state.screenShake = Math.max(state.screenShake, 3.5);
              soundEngine.playSiegeImpact();
            }
            state.particles.push({
              x: targetX + (Math.random() - 0.5) * 16,
              y: targetStructure.y + targetStructure.height * 0.4,
              vx: (Math.random() - 0.5) * 45,
              vy: (Math.random() - 0.5) * 45,
              life: 0.4,
              maxLife: 0.4,
              size: 3.5,
              color: '#A8A29E',
            });
            if (targetStructure.hp <= 0 && targetStructure.type === 'gate') {
              state.screenShake = Math.max(state.screenShake, 10);
              state.hitstopTimer = 0.06;
              soundEngine.playAlarm();
              addChronicle(state, 'combat', 'تحطمت البوابة الرئيسية! المهاجمون يتدفقون إلى الساحة الداخلية!');
            }
          }
        }
      }
    }
  }

  // Update Projectiles
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.progress += dt / p.duration;
    p.x = p.startX + (p.targetX - p.startX) * p.progress;
    p.y = p.startY + (p.targetY - p.startY) * p.progress;

    if (p.progress >= 1) {
      if (p.kind === 'boulder') {
        state.screenShake = Math.max(state.screenShake, 5.5);
        state.hitstopTimer = 0.04;
        soundEngine.playSiegeImpact();
        for (const u of state.units) {
          if (u.faction !== p.faction && u.hp > 0) {
            const d = Math.hypot(u.x - p.targetX, u.y - p.targetY);
            if (d <= p.splashRadius) {
              const falloff = 1 - (d / p.splashRadius) * 0.45;
              u.hp -= p.damage * falloff;
              u.hitFlash = 0.18;
            }
          }
        }
        for (let k = 0; k < 12; k++) {
          state.particles.push({
            x: p.targetX,
            y: p.targetY,
            vx: (Math.random() - 0.5) * 110,
            vy: (Math.random() - 0.5) * 110,
            life: 0.5,
            maxLife: 0.5,
            size: 3 + Math.random() * 4,
            color: k % 2 === 0 ? '#D6D3D1' : '#EA580C',
          });
        }
      } else {
        // Arrow hit closest opposing unit near impact
        let hitUnit: UnitEntity | null = null;
        let hitDist = 28;
        for (const u of state.units) {
          if (u.faction !== p.faction && u.hp > 0) {
            const d = Math.hypot(u.x - p.targetX, u.y - p.targetY);
            if (d < hitDist) {
              hitDist = d;
              hitUnit = u;
            }
          }
        }
        if (hitUnit) {
          hitUnit.hp -= p.damage;
          hitUnit.hitFlash = 0.12;
        }
      }
      state.projectiles.splice(i, 1);
    }
  }

  // Cleanup dead units & check wave completion
  for (let i = state.units.length - 1; i >= 0; i--) {
    const u = state.units[i];
    if (u.hp <= 0) {
      if (u.faction === 'enemy') {
        state.score += 18;
        state.resources.gold += 8;
        state.resources.iron += u.unitClass === 'battering_ram' ? 6 : 2;
      }
      for (let p = 0; p < 6; p++) {
        state.particles.push({
          x: u.x,
          y: u.y,
          vx: (Math.random() - 0.5) * 65,
          vy: (Math.random() - 0.5) * 65,
          life: 0.45,
          maxLife: 0.45,
          size: 3,
          color: u.faction === 'enemy' ? '#DC2626' : '#EAB308',
        });
      }
      state.units.splice(i, 1);
    }
  }

  const remainingEnemies = state.units.some((u) => u.faction === 'enemy' && u.hp > 0);
  if (hadEnemiesBefore && !remainingEnemies) {
    state.wavesRepelled += 1;
    state.score += 150;
    state.sallyActive = false;
    soundEngine.playFanfare();
    addChronicle(
      state,
      'combat',
      `انتصار باهر! تم صد موجة الحصار رقم ${state.wavesRepelled} بنجاح وغنمتم 40 ذهباً.`
    );
    state.resources.gold += 40;
  }

  // Update particles & floating texts
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }
  for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
    const ft = state.floatingTexts[i];
    ft.y -= dt * 22;
    ft.life -= dt;
    if (ft.life <= 0) state.floatingTexts.splice(i, 1);
  }

  // Victory / Defeat Checks
  if (keep && keep.hp <= 0) {
    state.phase = 'DEFEAT';
    state.defeatReason = 'سقطت القصبة الملكية تحت وطأة الحصار بعد انهيار التحصينات.';
    soundEngine.playAlarm();
    return;
  }

  const occupiedCount = state.kingdoms.filter((k) => k.occupied).length;
  const allianceCount = state.kingdoms.filter((k) => k.treaties.alliance).length;
  const unitedCount = state.kingdoms.filter((k) => k.occupied || k.treaties.alliance).length;
  const peaceCount = state.kingdoms.filter((k) => k.occupied || k.treaties.peace || k.treaties.alliance).length;
  if (
    !state.victoryReason &&
    (occupiedCount === state.kingdoms.length ||
      unitedCount >= 3 ||
      (peaceCount === 4 && state.wavesRepelled >= 2))
  ) {
    state.phase = 'VICTORY';
    state.victoryReason =
      occupiedCount === state.kingdoms.length
        ? 'أخضعت قلاع الإقليم الأربع ورفعت رايتك فوق كل حصن في انتصار عسكري كاسح!'
        : allianceCount >= 3
        ? 'وحّدت الممالك المجاورة تحت 3 تحالفات استراتيجية راسخة مع حصن منيع لا يُقهر!'
        : unitedCount >= 3
        ? 'بسطت هيبتك على الإقليم عبر الفتح والتحالف لتصبح قلعتك سيدة الممالك!'
        : 'حققت السلام الشامل في الإقليم وأثبتت هيبة قلعتك أمام جميع الغزاة!';
    soundEngine.playFanfare();
  }
}

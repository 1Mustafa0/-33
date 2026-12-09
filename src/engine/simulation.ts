import { GAME_BALANCE, type EconomicBuildingType } from '../config/balance';
import {
  BUILDING_SPECS,
  createInitialKingdoms,
  createInitialStructures,
  SOLDIER_SPECS,
} from '../data/gameData';
import { soundEngine } from '../audio/soundEngine';
import { getProductionModifiers, getTechBonuses, stepResearch } from './tech';
import { regenerateReserves } from './reserves';
import { hireMercenary, type MercId } from './mercenaries';
import { stepDailyPopularity } from './civic';
import { stepDiplomacyEvents } from './diplomacy';
import { housesAllowedForKeep } from './castleLevels';
import { applyPlacedOrigins, defaultAnchorOf, STAGE1_BLUEPRINTS } from '../config/architecture';
import { buildDefense, enemySpeedFactor, stepGateDefenses, type DefenseId } from './defenses';
import {
  computeDailyEconomyBreakdown,
  stepEconomyAndMorale,
  setFacilityWorkers,
  type FacilityWorkerState,
} from './economy';
import {
  CITADEL_RING,
  findBlueprintAtTile,
  isInsideCitadelWalls,
  isoGridToSimPoint,
  simPointToIsoGrid,
} from './isoGrid';
import {
  createInitialCitizenFamilies,
  createInitialRoyalFamily,
  ensureDemographicsState,
  recordFamilyCasualty,
  stepDailyDemographics,
} from './demographics';
import {
  createInitialLogisticsState,
  ensureLogisticsState,
  stepCastleLogistics,
} from './logistics';
import { stepOffensiveCampaign } from './campaign';
import {
  assignWorldCastlesToKingdoms,
  createWorldSummary,
  newWorld,
} from './worldGen';
import type {
  AIDoctrine,
  BattlefieldCorpse,
  CastleStructure,
  CivilianEntity,
  DestructionDebris,
  DifficultyLevel,
  GameState,
  GateEmergencyMode,
  Kingdom,
  MilitaryTechId,
  ParticleEntity,
  ProjectileEntity,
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

const MAX_BATTLE_PARTICLES = 280;
const LOW_PRIORITY_PARTICLE_CAP = 200;

function pushBattleParticle(
  state: GameState,
  particle: ParticleEntity,
  highPriority = true
): void {
  if (!highPriority && state.particles.length >= LOW_PRIORITY_PARTICLE_CAP) {
    return;
  }
  if (state.particles.length >= MAX_BATTLE_PARTICLES) {
    state.particles.shift();
  }
  state.particles.push(particle);
}

function emitSoldierMovementParticles(
  state: GameState,
  u: UnitEntity,
  dt: number,
  inBattle: boolean
): void {
  const speedMag = Math.hypot(u.vx, u.vy);
  if (speedMag < 6 || u.unitClass === 'archer') return;

  const isCavalry = u.unitClass === 'cavalry';
  const isRam = u.unitClass === 'battering_ram';
  const baseRate = isCavalry ? 14 : isRam ? 10 : inBattle ? 7.5 : 2.8;
  const emitProb = Math.min(0.9, dt * baseRate);
  if (Math.random() >= emitProb) return;

  const dirX = u.vx / speedMag;
  const dirY = u.vy / speedMag;
  const behindX = u.x - dirX * (isCavalry ? 7 : isRam ? 10 : 4);
  const behindY = u.y - dirY * (isCavalry ? 5 : isRam ? 8 : 3);

  pushBattleParticle(
    state,
    {
      x: behindX + (Math.random() - 0.5) * (isCavalry ? 7 : 5),
      y: behindY + (Math.random() - 0.5) * 5,
      vx: -dirX * (isCavalry ? 24 : 12) + (Math.random() - 0.5) * 16,
      vy: -dirY * (isCavalry ? 20 : 10) + (Math.random() - 0.5) * 14,
      z: isCavalry ? 1.5 : 0.8,
      vz: (isCavalry ? 18 : 11) + Math.random() * 10,
      gravity: 14,
      drag: 2.4,
      life: isCavalry ? 0.44 : 0.36,
      maxLife: isCavalry ? 0.44 : 0.36,
      size: isCavalry ? 2.6 : isRam ? 3.2 : 1.9,
      endSize: isCavalry ? 6.6 : isRam ? 7.6 : 4.8,
      color: isRam ? '#A89678' : inBattle ? '#C9B18A' : '#D6C4A4',
      kind: 'dust',
    },
    false
  );

  // Kicked turf/pebbles from galloping cavalry hooves or heavy siege rush
  if ((isCavalry || (inBattle && Math.random() < 0.32)) && Math.random() < 0.45) {
    pushBattleParticle(
      state,
      {
        x: behindX,
        y: behindY,
        vx: -dirX * 36 + (Math.random() - 0.5) * 28,
        vy: -dirY * 32 + (Math.random() - 0.5) * 24,
        z: 2,
        vz: 34 + Math.random() * 20,
        gravity: 210,
        life: 0.32,
        maxLife: 0.32,
        size: 1.9,
        color: '#785A3A',
        kind: 'splinter',
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 14,
      },
      false
    );
  }
}

function emitArrowLaunchParticles(
  state: GameState,
  startX: number,
  startY: number,
  targetX: number,
  targetY: number,
  faction: 'player' | 'enemy',
  elevZ = 22
): void {
  const dx = targetX - startX;
  const dy = targetY - startY;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = dx / len;
  const ny = dy / len;
  for (let i = 0; i < 2; i++) {
    pushBattleParticle(
      state,
      {
        x: startX + nx * 6,
        y: startY + ny * 6,
        vx: nx * (35 + i * 18) + (Math.random() - 0.5) * 18,
        vy: ny * (35 + i * 18) + (Math.random() - 0.5) * 18,
        z: elevZ,
        vz: 8 + Math.random() * 10,
        gravity: 30,
        drag: 3,
        life: 0.16,
        maxLife: 0.16,
        size: 1.9,
        endSize: 0.5,
        color: faction === 'player' ? '#FEF3C7' : '#FED7AA',
        kind: 'spark',
      },
      false
    );
  }
}

function emitArrowImpactParticles(
  state: GameState,
  p: ProjectileEntity,
  hitKind: 'armored' | 'flesh' | 'ground'
): void {
  const dx = p.targetX - p.startX;
  const dy = p.targetY - p.startY;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = dx / len;
  const ny = dy / len;
  const ang = Math.atan2(dy, dx);

  if (hitKind === 'armored') {
    pushBattleParticle(state, {
      x: p.targetX,
      y: p.targetY,
      vx: 0,
      vy: 0,
      z: 9,
      life: 0.22,
      maxLife: 0.22,
      size: 2.2,
      endSize: 12.5,
      color: '#FDE68A',
      kind: 'ring',
    });
    for (let k = 0; k < 4; k++) {
      const defAng = ang + Math.PI + (Math.random() - 0.5) * 1.9;
      const spd = 55 + Math.random() * 55;
      pushBattleParticle(state, {
        x: p.targetX,
        y: p.targetY,
        vx: Math.cos(defAng) * spd,
        vy: Math.sin(defAng) * spd,
        z: 11,
        vz: 42 + Math.random() * 38,
        gravity: 230,
        drag: 1.4,
        life: 0.26,
        maxLife: 0.26,
        size: 2.3,
        endSize: 0.6,
        color: k % 2 === 0 ? '#FEF08A' : '#FB923C',
        kind: 'spark',
      });
    }
    for (let k = 0; k < 2; k++) {
      pushBattleParticle(state, {
        x: p.targetX,
        y: p.targetY,
        vx: -nx * 32 + (Math.random() - 0.5) * 44,
        vy: -ny * 32 + (Math.random() - 0.5) * 44,
        z: 10,
        vz: 36 + Math.random() * 24,
        gravity: 220,
        life: 0.36,
        maxLife: 0.36,
        size: 2.5,
        color: '#D6B482',
        kind: 'splinter',
        angle: ang + (Math.random() - 0.5),
        spin: (Math.random() - 0.5) * 18,
      });
    }
    for (let k = 0; k < 2; k++) {
      pushBattleParticle(state, {
        x: p.targetX,
        y: p.targetY,
        vx: nx * 28 + (Math.random() - 0.5) * 32,
        vy: ny * 28 + (Math.random() - 0.5) * 32,
        z: 9,
        vz: 28 + Math.random() * 22,
        gravity: 240,
        life: 0.32,
        maxLife: 0.32,
        size: 2.1,
        endSize: 1.0,
        color: '#DC2626',
        kind: 'blood',
      });
    }
  } else if (hitKind === 'flesh') {
    pushBattleParticle(state, {
      x: p.targetX,
      y: p.targetY,
      vx: 0,
      vy: 0,
      z: 8,
      life: 0.19,
      maxLife: 0.19,
      size: 2,
      endSize: 10,
      color: '#FCA5A5',
      kind: 'ring',
    });
    for (let k = 0; k < 5; k++) {
      const spd = 34 + Math.random() * 48;
      pushBattleParticle(state, {
        x: p.targetX,
        y: p.targetY,
        vx: nx * spd + (Math.random() - 0.5) * 42,
        vy: ny * spd + (Math.random() - 0.5) * 42,
        z: 9 + Math.random() * 3,
        vz: 26 + Math.random() * 36,
        gravity: 245,
        drag: 1.5,
        life: 0.34,
        maxLife: 0.34,
        size: k % 2 === 0 ? 2.5 : 1.9,
        endSize: 1.0,
        color: k % 3 === 0 ? '#991B1B' : '#DC2626',
        kind: 'blood',
      });
    }
    for (let k = 0; k < 2; k++) {
      pushBattleParticle(state, {
        x: p.targetX,
        y: p.targetY,
        vx: nx * 22 + (Math.random() - 0.5) * 40,
        vy: ny * 22 + (Math.random() - 0.5) * 40,
        z: 10,
        vz: 38 + Math.random() * 22,
        gravity: 220,
        life: 0.34,
        maxLife: 0.34,
        size: 2.4,
        color: k === 0 ? '#E6C999' : '#DC2626',
        kind: 'splinter',
        angle: ang + (Math.random() - 0.5) * 0.8,
        spin: (Math.random() - 0.5) * 15,
      });
    }
  } else {
    pushBattleParticle(state, {
      x: p.targetX,
      y: p.targetY,
      vx: 0,
      vy: 0,
      z: 0.5,
      life: 0.22,
      maxLife: 0.22,
      size: 1.8,
      endSize: 9.0,
      color: '#D6C3A5',
      kind: 'ring',
    });
    for (let k = 0; k < 4; k++) {
      const puffAng = (Math.PI * 2 * k) / 4 + Math.random() * 0.7;
      const spd = 18 + Math.random() * 24;
      pushBattleParticle(state, {
        x: p.targetX,
        y: p.targetY,
        vx: Math.cos(puffAng) * spd,
        vy: Math.sin(puffAng) * spd,
        z: 1,
        vz: 16 + Math.random() * 14,
        gravity: 38,
        drag: 3.0,
        life: 0.42,
        maxLife: 0.42,
        size: 2.2,
        endSize: 5.4,
        color: k % 2 === 0 ? '#C7B089' : '#A89068',
        kind: 'dust',
      });
    }
    pushBattleParticle(
      state,
      {
        x: p.targetX,
        y: p.targetY,
        vx: 0,
        vy: 0,
        z: 0,
        life: 1.35,
        maxLife: 1.35,
        size: 5.5,
        color: '#E6C999',
        kind: 'arrow_shard',
        angle: ang,
      },
      false
    );
  }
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
  const techBonus = state.unlockedTechs.length * 14 + (state.research?.done.length ?? 0) * 10;
  return Math.round(builtDefense + armyPower + techBonus);
}

export const DEFAULT_RALLY_POINT = { gx: 29.5, gy: 22.8 } as const;

function unitSlot(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

/** Where an idle soldier stands: the player-chosen rally point with a small formation spread. */
export function getRallySimPoint(state: GameState, u: UnitEntity): { x: number; y: number } {
  const rp = state.rallyPoint ?? DEFAULT_RALLY_POINT;
  const base = isoGridToSimPoint(rp.gx, rp.gy);
  const h = unitSlot(u.id);
  const col = (h % 5) - 2;
  const row = Math.floor(h / 5) % 3;
  const cavalryShift = u.unitClass === 'cavalry' ? 16 : 0;
  return { x: base.x + col * 20, y: base.y + (row - 1) * 15 + cavalryShift };
}

export function setRallyPoint(state: GameState, gx: number, gy: number): { ok: boolean; reason?: string } {
  const tx = Math.floor(gx);
  const ty = Math.floor(gy);
  if (tx < 15 || tx > 33 || ty < 15 || ty > 33) {
    return { ok: false, reason: 'نقطة التجمع يجب أن تكون داخل أسوار القلعة' };
  }
  if (findBlueprintAtTile(tx, ty)) {
    return { ok: false, reason: 'هذه البقعة مشغولة بمبنى، اختر أرضاً مفتوحة' };
  }
  state.rallyPoint = { gx: tx + 0.5, gy: ty + 0.5 };
  return { ok: true };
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
    spawnX = 472 + (indexOffset % 3) * 24;
    spawnY = 450 + Math.floor(indexOffset / 3) * 5;
    state = 'garrison';
  } else if (soldierType === 'cavalry') {
    spawnX = 472 + (indexOffset % 3) * 24;
    spawnY = 408;
    state = 'patrol';
  } else if (soldierType === 'engineer') {
    spawnX = 478 + (indexOffset % 3) * 20;
    spawnY = 428;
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

export function ensureWorldState(state: GameState): void {
  const world = newWorld(state.seed || 104729);
  state.seed = world.seed;
  if (!state.worldSummary || state.worldSummary.seed !== world.seed) {
    state.worldSummary = createWorldSummary(world);
  }
  const needsCoords = state.kingdoms.some(
    (k) => typeof k.worldCol !== 'number' || typeof k.worldRow !== 'number'
  );
  if (needsCoords) {
    state.kingdoms = assignWorldCastlesToKingdoms(world, state.kingdoms);
  }
}

export type StartMode = 'established' | 'frontier' | 'caravan';

/** Buildings the player must construct himself when starting on the frontier. */
/**
 * Bare-keep start: only the main keep stands (level 1), no walls, no buildings,
 * an empty treasury and a small household. Everything else must be built from
 * the build menu, and the keep's level gates what can be built.
 */
const FRONTIER_START_POPULATION = 6;
/** Starting stock: enough to raise the first workshops and feed the household. */
export const FRONTIER_START_RESOURCES = { food: 150, wood: 300, stone: 200, iron: 40, gold: 60 } as const;

function applyFrontierStart(state: GameState, _difficulty: DifficultyLevel): void {
  for (const st of state.structures) {
    if (st.id === 'keep_main') {
      st.built = true;
      st.level = 1;
      st.workersAssigned = 0;
      continue;
    }
    st.built = false;
    st.level = 0;
    st.hp = 0;
    st.workersAssigned = 0;
  }
  // Enough materials to raise the first workshops; gold is kept for trade
  state.resources = { ...FRONTIER_START_RESOURCES };
  // No army before a barracks exists: the household is the only population
  state.units = state.units.filter((u) => u.faction !== 'player');
  state.civilianPopulation = FRONTIER_START_POPULATION;
  state.builtHouses = 1; // the keep shelters the first family
  state.maxHouses = housesAllowedForKeep(1);
  state.citizenFamilies = createInitialCitizenFamilies(FRONTIER_START_POPULATION, 1);
  // Rivals take their time before the first march
  state.kingdoms.forEach((k) => {
    k.raidTimer += 120;
  });
}

/**
 * Caravan start: a player caravan arrives in the middle of the map and raises a
 * small wooden outpost (keep level 1, built of wood). No stone keep exists yet;
 * it is the long-term goal the outpost grows into. The stock is deliberately
 * tight: enough for a quarry, a lumber camp and a farm, and the rest must be
 * gathered. Gold is kept for trade.
 */
export const CARAVAN_START_POPULATION = 5;
/** Crew size of each building in a caravan campaign: a small outpost cannot staff a farm of 20 */
export const CARAVAN_CREW_SIZE: Record<'farm' | 'market' | 'lumber' | 'quarry' | 'forge', number> = {
  farm: 3,
  market: 2,
  lumber: 2,
  quarry: 2,
  forge: 0,
};
export const CARAVAN_START_CAVALRY = 4;
export const CARAVAN_START_RESOURCES = { food: 120, wood: 200, stone: 60, iron: 20, gold: 60 } as const;

function applyCaravanStart(state: GameState): void {
  for (const st of state.structures) {
    st.built = false;
    st.level = 0;
    st.hp = 0;
    st.workersAssigned = 0;
  }
  const outpost = state.structures.find((st) => st.id === 'keep_main');
  if (outpost) {
    outpost.built = true;
    outpost.level = 1;
    outpost.material = 'wood';
    outpost.maxHp = Math.round(outpost.maxHp * 0.6);
    outpost.hp = outpost.maxHp;
    outpost.workersAssigned = 0;
  }
  state.resources = { ...CARAVAN_START_RESOURCES };
  state.caravanStart = true;
  // No building window opens over the opening scene
  state.selectedStructureId = null;
  // Only the caravan's people exist at first: no workers on the land until the caravan brings them
  const caravanPeople = state.civilians.filter((c) => !c.facilityId).slice(0, CARAVAN_START_POPULATION);
  // The caravan's people are the whole population, so add any missing ones from the first townsman
  const template = caravanPeople[0] ?? state.civilians[0];
  for (let i = caravanPeople.length; template && i < CARAVAN_START_POPULATION; i++) {
    caravanPeople.push({ ...template, id: `civ_caravan_${i}`, seed: template.seed + i * 17 });
  }
  caravanPeople.forEach((c, i) => {
    c.gx = 23.5 + (i % 3);
    c.gy = 27.8 + Math.floor(i / 3);
    c.homeGx = c.gx;
    c.homeGy = c.gy;
  });
  state.civilians = caravanPeople;
  // The caravan brings its own escort: only cavalry, no infantry or archers yet
  state.units = state.units.filter((u) => u.faction !== 'player');
  for (let i = 0; i < CARAVAN_START_CAVALRY; i++) {
    state.units.push(spawnPlayerUnit('cavalry', [], i));
  }
  state.civilianPopulation = CARAVAN_START_POPULATION;
  state.builtHouses = 1;
  state.maxHouses = housesAllowedForKeep(1);
  state.citizenFamilies = createInitialCitizenFamilies(CARAVAN_START_POPULATION, 1);
  state.kingdoms.forEach((k) => {
    k.raidTimer += 150;
  });
}

export function createInitialGameState(
  difficulty: DifficultyLevel = 'normal',
  seed = 104729,
  startMode: StartMode = 'established'
): GameState {
  const world = newWorld(seed);
  const worldSummary = createWorldSummary(world);
  const structures = createInitialStructures();
  const kingdoms = assignWorldCastlesToKingdoms(world, createInitialKingdoms());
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
    seed: world.seed,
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
    placements: {},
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
        text: `توليت قيادة قلعة الصمود في عالم #${world.seed} (${worldSummary.luckGrade} · ثروة ${worldSummary.wealthScore}) مع 44 من الرعية.`,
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
    workshopInventory: initialLogistics.workshopInventory,
    civilians: createInitialCivilians(),
    corpses: [],
    destructionDebris: [],
    civilianCasualties: 0,
    evacuationOrdered: false,
    gateEmergencyMode: 'auto',
    civilianPopulation: GAME_BALANCE.startingPopulation,
    maxPopulation: GAME_BALANCE.basePopulationCap + GAME_BALANCE.populationCapPerKeepLevel,
    royalFamily: createInitialRoyalFamily(),
    citizenFamilies: createInitialCitizenFamilies(
      GAME_BALANCE.startingPopulation,
      GAME_BALANCE.demographics.startingBuiltHouses
    ),
    builtHouses: GAME_BALANCE.demographics.startingBuiltHouses,
    maxHouses: GAME_BALANCE.demographics.maxHouses,
    populationGrowthAccum: 0,
    populationDeathAccum: 0,
    totalBirths: 0,
    totalDeaths: 0,
    lastDayBirths: 0,
    lastDayDeaths: 0,
    worldSummary,
  };

  if (startMode === 'frontier') applyFrontierStart(initialState, difficulty);
  if (startMode === 'caravan') applyCaravanStart(initialState);
  initialState.ratesPerMin = computeRatesPerMin(initialState);
  return initialState;
}

export function createInitialCivilians(): CivilianEntity[] {
  const defs: Array<{
    id: string;
    role: CivilianEntity['role'];
    label: string;
    gx: number;
    gy: number;
    facilityId?: string;
    outsideWalls: boolean;
    tunic: string;
    hat: string;
    headgear: CivilianEntity['headgear'];
    tool?: CivilianEntity['tool'];
    cargo?: CivilianEntity['cargo'];
    seed: number;
  }> = [
    {
      id: 'civ_farm_1',
      role: 'farmer',
      label: 'مزارع القمح',
      gx: 36.8,
      gy: 20.2,
      facilityId: 'farm_1',
      outsideWalls: true,
      tunic: '#65A30D',
      hat: '#EAB308',
      headgear: 'straw_hat',
      tool: 'scythe',
      seed: 1,
    },
    {
      id: 'civ_farm_2',
      role: 'farmer',
      label: 'حصّاد الحقل',
      gx: 37.2,
      gy: 19.6,
      facilityId: 'farm_1',
      outsideWalls: true,
      tunic: '#CA8A04',
      hat: '#EAB308',
      headgear: 'straw_hat',
      tool: 'scythe',
      seed: 2,
    },
    {
      id: 'civ_farm_3',
      role: 'farmer',
      label: 'فلاح المخازن',
      gx: 37.0,
      gy: 21.2,
      facilityId: 'farm_1',
      outsideWalls: true,
      tunic: '#65A30D',
      hat: '#EAB308',
      headgear: 'straw_hat',
      tool: 'scythe',
      seed: 3,
    },
    {
      id: 'civ_quarry_1',
      role: 'miner',
      label: 'قاطع الحجارة',
      gx: 36.6,
      gy: 10.2,
      facilityId: 'quarry_1',
      outsideWalls: true,
      tunic: '#2563EB',
      hat: '#EDE6D8',
      headgear: 'cap',
      tool: 'pickaxe',
      seed: 4,
    },
    {
      id: 'civ_quarry_2',
      role: 'miner',
      label: 'عامل المحجر',
      gx: 37.0,
      gy: 11.6,
      facilityId: 'quarry_1',
      outsideWalls: true,
      tunic: '#1D4ED8',
      hat: '#CBD5E1',
      headgear: 'cap',
      tool: 'pickaxe',
      seed: 5,
    },
    {
      id: 'civ_lumber_1',
      role: 'lumberjack',
      label: 'حطاب الغابة',
      gx: 39.3,
      gy: 33.6,
      facilityId: 'lumber_1',
      outsideWalls: true,
      tunic: '#4D7C0F',
      hat: '#78350F',
      headgear: 'cap',
      tool: 'axe',
      seed: 6,
    },
    {
      id: 'civ_lumber_2',
      role: 'lumberjack',
      label: 'نشار الأخشاب',
      gx: 38.4,
      gy: 36.3,
      facilityId: 'lumber_1',
      outsideWalls: true,
      tunic: '#3F6212',
      hat: '#78350F',
      headgear: 'straw_hat',
      tool: 'axe',
      seed: 7,
    },
    {
      id: 'civ_market_1',
      role: 'merchant',
      label: 'تاجر القوافل',
      gx: 37.2,
      gy: 26.5,
      facilityId: 'market_1',
      outsideWalls: true,
      tunic: '#B45309',
      hat: '#FEF3C7',
      headgear: 'turban',
      cargo: 'basket',
      seed: 8,
    },
    {
      id: 'civ_market_2',
      role: 'merchant',
      label: 'بائع السوق',
      gx: 38.7,
      gy: 26.5,
      facilityId: 'market_1',
      outsideWalls: true,
      tunic: '#9A3412',
      hat: '#FDE68A',
      headgear: 'turban',
      cargo: 'basket',
      seed: 9,
    },
    {
      id: 'civ_smith_1',
      role: 'smith',
      label: 'كبير الحدادين',
      gx: 29.2,
      gy: 29.4,
      facilityId: 'forge_1',
      outsideWalls: false,
      tunic: '#475569',
      hat: '#1E293B',
      headgear: 'cap',
      tool: 'hammer',
      seed: 10,
    },
    {
      id: 'civ_smith_2',
      role: 'smith',
      label: 'صانع الأدوات',
      gx: 28.5,
      gy: 31.4,
      facilityId: 'forge_1',
      outsideWalls: false,
      tunic: '#57534E',
      hat: '#78350F',
      headgear: 'cap',
      seed: 11,
    },
    {
      id: 'civ_courtyard_1',
      role: 'villager',
      label: 'ساقي البئر',
      gx: 26.4,
      gy: 27.6,
      outsideWalls: false,
      tunic: '#0F766E',
      hat: '#F5EFE6',
      headgear: 'turban',
      cargo: 'water_jar',
      seed: 12,
    },
    {
      id: 'civ_courtyard_2',
      role: 'villager',
      label: 'ساكن الساحة',
      gx: 22.6,
      gy: 26.4,
      outsideWalls: false,
      tunic: '#6D28D9',
      hat: '#F3EAD8',
      headgear: 'turban',
      cargo: 'basket',
      seed: 13,
    },
    {
      id: 'civ_courtyard_3',
      role: 'villager',
      label: 'عابر البوابة',
      gx: 28.5,
      gy: 25.3,
      outsideWalls: false,
      tunic: '#1E40AF',
      hat: '#F5EFE6',
      headgear: 'cap',
      seed: 14,
    },
  ];

  return defs.map((d) => {
    const anchor = d.facilityId ? defaultAnchorOf(d.facilityId) : null;
    return {
    id: d.id,
    role: d.role,
    label: d.label,
    gx: d.gx,
    gy: d.gy,
    homeGx: d.gx,
    homeGy: d.gy,
    anchorOffset: anchor ? { dx: d.gx - anchor.gx, dy: d.gy - anchor.gy } : undefined,
    vx: 0,
    vy: 0,
    hp: 40,
    maxHp: 40,
    state: 'working',
    facilityId: d.facilityId,
    outsideWalls: d.outsideWalls,
    tunic: d.tunic,
    hat: d.hat,
    headgear: d.headgear,
    tool: d.tool,
    cargo: d.cargo,
    hitFlash: 0,
    panicSeed: d.seed,
    };
  });
}

/**
 * Moves workers with a building to that building's current anchor, so a
 * relocated workshop keeps its crew. Cheap; safe to call every tick.
 */
export function relocateFacilityCivilians(state: GameState): void {
  applyPlacedOrigins(state.placements);
  for (const c of state.civilians ?? []) {
    if (!c.facilityId || !c.anchorOffset) continue;
    const bp = STAGE1_BLUEPRINTS[c.facilityId];
    if (!bp) continue;
    const homeGx = bp.anchorGx + c.anchorOffset.dx;
    const homeGy = bp.anchorGy + c.anchorOffset.dy;
    c.homeGx = homeGx;
    c.homeGy = homeGy;
    if (c.state === 'working') {
      c.gx = homeGx;
      c.gy = homeGy;
    }
  }
}

export function ensurePopulationState(state: GameState): void {
  ensureLogisticsState(state);
  const keep = state.structures.find((s) => s.id === 'keep_main');
  const keepLevel = keep && keep.built ? Math.max(1, keep.level) : 1;
  state.maxPopulation =
    GAME_BALANCE.basePopulationCap + keepLevel * GAME_BALANCE.populationCapPerKeepLevel;
  if (typeof state.civilianPopulation !== 'number') {
    const assigned = state.structures.reduce((sum, s) => sum + (s.workersAssigned ?? 0), 0);
    state.civilianPopulation = Math.max(GAME_BALANCE.startingPopulation, assigned);
  }
  ensureDemographicsState(state);
}

export function ensureSiegeCivilianState(state: GameState): void {
  ensurePopulationState(state);
  if (!Array.isArray(state.civilians)) {
    state.civilians = createInitialCivilians();
  }
  if (!Array.isArray(state.corpses)) {
    state.corpses = [];
  }
  if (!Array.isArray(state.destructionDebris)) {
    state.destructionDebris = [];
  }
  if (typeof state.civilianCasualties !== 'number') {
    state.civilianCasualties = 0;
  }
  if (typeof state.evacuationOrdered !== 'boolean') {
    state.evacuationOrdered = false;
  }
  if (!state.gateEmergencyMode) {
    state.gateEmergencyMode = 'auto';
  }
}

export function isGateOpenForEvacuation(state: GameState): boolean {
  ensureSiegeCivilianState(state);
  const gate = state.structures.find((s) => s.id === 'gate_south');
  if (!gate || gate.hp <= 0) return true;

  if (state.gateEmergencyMode === 'sealed') return false;
  if (state.gateEmergencyMode === 'open_for_evac') return true;

  const enemies = state.units.filter((u) => u.faction === 'enemy' && u.hp > 0);
  if (enemies.length === 0 && !state.evacuationOrdered) return true;

  const enemyAtGate = enemies.some((e) => simPointToIsoGrid(e.x, e.y).gx <= CITADEL_RING.gateX + 2.0);
  if (enemyAtGate) return false;

  const outsideFleeing = state.civilians.some(
    (c) => (c.state === 'fleeing' || c.state === 'working') && c.gx >= CITADEL_RING.gateX - 0.2
  );
  return outsideFleeing || state.evacuationOrdered;
}

export interface CivilianEvacuationSummary {
  totalAlive: number;
  shelteredCount: number;
  fleeingCount: number;
  outsideAtRiskCount: number;
  casualtiesCount: number;
  gateOpen: boolean;
  evacuationActive: boolean;
  gateMode: GateEmergencyMode;
}

export function getCivilianEvacuationSummary(state: GameState): CivilianEvacuationSummary {
  ensureSiegeCivilianState(state);
  const alive = state.civilians.filter((c) => c.state !== 'dead');
  const shelteredCount = alive.filter((c) => c.state === 'sheltered').length;
  const fleeingCount = alive.filter((c) => c.state === 'fleeing').length;
  const outsideAtRiskCount = alive.filter(
    (c) => (c.state === 'fleeing' || c.state === 'working') && c.gx >= CITADEL_RING.gateX - 0.2
  ).length;
  const hasEnemies = state.units.some((u) => u.faction === 'enemy' && u.hp > 0);
  return {
    totalAlive: alive.length,
    shelteredCount,
    fleeingCount,
    outsideAtRiskCount,
    casualtiesCount: state.civilianCasualties,
    gateOpen: isGateOpenForEvacuation(state),
    evacuationActive: hasEnemies || state.evacuationOrdered,
    gateMode: state.gateEmergencyMode,
  };
}

export function orderCivilianEvacuation(state: GameState): void {
  ensureSiegeCivilianState(state);
  state.evacuationOrdered = true;
  for (const c of state.civilians) {
    if (c.state === 'working') {
      c.state = 'fleeing';
    }
  }
  soundEngine.playEvacuationHorn();
  addChronicle(
    state,
    'combat',
    'أُعلن نفير الإخلاء! جميع السكان والعمال يهرعون نحو بوابة القلعة للاحتماء بالقصبة.'
  );
}

export function cancelCivilianEvacuation(state: GameState): void {
  ensureSiegeCivilianState(state);
  if (state.units.some((u) => u.faction === 'enemy' && u.hp > 0)) return;
  state.evacuationOrdered = false;
  for (const c of state.civilians) {
    if (c.state === 'fleeing' || c.state === 'sheltered') {
      if (c.state === 'sheltered') {
        c.gx = 25.8;
        c.gy = 24.55;
      }
      c.state = 'working';
    }
  }
  addChronicle(
    state,
    'economy',
    'أُلغي نفير الإخلاء وعاد السكان والعمال إلى مواقع عملهم.'
  );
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

export interface RecruitmentSummary {
  totalCitizens: number;
  maxPopulation: number;
  assignedWorkers: number;
  availableRecruits: number;
  forgedWeapons: number;
  craftedTools: number;
  barracksReady: boolean;
  totalQueued: number;
}

export function getRecruitmentSummary(state: GameState): RecruitmentSummary {
  ensurePopulationState(state);
  const assignedWorkers = state.structures.reduce(
    (sum, s) => sum + (s.workersAssigned ?? 0),
    0
  );
  const totalCitizens = state.civilianPopulation ?? GAME_BALANCE.startingPopulation;
  const maxPopulation =
    state.maxPopulation ??
    GAME_BALANCE.basePopulationCap + GAME_BALANCE.populationCapPerKeepLevel;
  const barracks = state.structures.find((s) => s.type === 'barracks');
  const barracksReady = Boolean(barracks && barracks.built && barracks.hp > 0);
  const inv = state.workshopInventory!;

  return {
    totalCitizens,
    maxPopulation,
    assignedWorkers,
    availableRecruits: Math.max(0, totalCitizens - assignedWorkers),
    forgedWeapons: Math.floor(inv.forgedWeapons),
    craftedTools: Math.floor(inv.craftedTools),
    barracksReady,
    totalQueued: state.trainingQueue.length,
  };
}

export interface RecruitmentEligibility {
  ok: boolean;
  reasons: string[];
  missing: {
    barracks: boolean;
    population: number;
    weapons: number;
    tools: number;
    gold: number;
    wood: number;
    iron: number;
    food: number;
  };
}

export function getEffectiveSoldierCost(
  state: GameState,
  soldierType: SoldierType
): Partial<Resources> {
  const base = SOLDIER_SPECS[soldierType].cost;
  const discount = state.worldSummary?.modifiers.cavalryGoldDiscount ?? 0;
  if (soldierType !== 'cavalry' || discount <= 0 || !base.gold) {
    return base;
  }
  return {
    ...base,
    gold: Math.max(10, Math.round(base.gold * (1 - discount))),
  };
}

export function checkRecruitmentEligibility(
  state: GameState,
  soldierType: SoldierType
): RecruitmentEligibility {
  const summary = getRecruitmentSummary(state);
  const spec = SOLDIER_SPECS[soldierType];
  const effectiveCost = getEffectiveSoldierCost(state, soldierType);

  const missing = {
    barracks: !summary.barracksReady,
    population: Math.max(0, spec.populationCost - summary.availableRecruits),
    weapons: Math.max(0, spec.weaponsRequired - summary.forgedWeapons),
    tools: Math.max(0, spec.toolsRequired - summary.craftedTools),
    gold: Math.max(0, Math.ceil((effectiveCost.gold ?? 0) - state.resources.gold)),
    wood: Math.max(0, Math.ceil((effectiveCost.wood ?? 0) - state.resources.wood)),
    iron: Math.max(0, Math.ceil((effectiveCost.iron ?? 0) - state.resources.iron)),
    food: Math.max(0, Math.ceil((effectiveCost.food ?? 0) - state.resources.food)),
  };

  const reasons: string[] = [];
  if (missing.barracks) reasons.push('ثكنات الجند غير جاهزة أو مدمرة');
  if (missing.population > 0) reasons.push(`يلزم ${spec.populationCost} من السكان المتاحين للتجنيد`);
  if (missing.weapons > 0) reasons.push(`نقص أسلحة بالمخزن (مطلوب ${spec.weaponsRequired} من المسبك)`);
  if (missing.tools > 0) reasons.push(`نقص أدوات هندسية بمخزن الأدوات (مطلوب ${spec.toolsRequired})`);
  if (missing.gold > 0) reasons.push(`نقص ذهب (${effectiveCost.gold})`);
  if (missing.wood > 0) reasons.push(`نقص خشب (${effectiveCost.wood})`);
  if (missing.iron > 0) reasons.push(`نقص حديد (${effectiveCost.iron})`);
  if (missing.food > 0) reasons.push(`نقص مؤن (${effectiveCost.food})`);

  return {
    ok: reasons.length === 0,
    reasons,
    missing,
  };
}

export function recruitSoldier(
  state: GameState,
  soldierType: SoldierType
): { ok: boolean; reason?: string } {
  const check = checkRecruitmentEligibility(state, soldierType);
  if (!check.ok) {
    return { ok: false, reason: check.reasons[0] };
  }
  const summary = getRecruitmentSummary(state);
  const spec = SOLDIER_SPECS[soldierType];
  const effectiveCost = getEffectiveSoldierCost(state, soldierType);
  const inv = state.workshopInventory!;

  state.resources = spendResources(state.resources, effectiveCost);
  inv.forgedWeapons = Math.max(0, inv.forgedWeapons - spec.weaponsRequired);
  inv.craftedTools = Math.max(0, inv.craftedTools - spec.toolsRequired);
  state.civilianPopulation = Math.max(
    summary.assignedWorkers,
    summary.totalCitizens - spec.populationCost
  );
  ensureDemographicsState(state);

  state.trainingQueue.push({
    id: uid('train'),
    soldierType,
    remainingSec: spec.trainTimeSec,
    totalSec: spec.trainTimeSec,
  });
  state.ratesPerMin = computeRatesPerMin(state);
  return { ok: true };
}

export function computeRatesPerMin(state: GameState): Resources {
  ensurePopulationState(state);
  ensureWorldState(state);
  const facilities = extractFacilityStates(state.structures);
  const soldierCounts = computeSoldierCounts(state.units);
  const breakdown = computeDailyEconomyBreakdown(
    facilities,
    soldierCounts,
    state.resources.wood,
    state.civilianPopulation ?? GAME_BALANCE.startingPopulation,
    state.kingdoms,
    getProductionModifiers(state)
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
    let spawnX = 500 + laneOffset;
    let actualSpawnY = spawnY;

    // Place agile flanking raiders on outer farm & bazaar trails to pressure stragglers
    if (i === 0) {
      spawnX = 330;
      actualSpawnY = 600;
      speed = 50;
    } else if (i === 3) {
      spawnX = 670;
      actualSpawnY = 625;
      speed = 50;
    }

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
      x: spawnX,
      y: actualSpawnY,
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
  ensureSiegeCivilianState(state);
  state.evacuationOrdered = true;
  for (const c of state.civilians) {
    if (c.state === 'working') c.state = 'fleeing';
  }
  soundEngine.playAlarm();
  soundEngine.playEvacuationHorn();
  addChronicle(
    state,
    'combat',
    `بدأت قوات ${kingdom.name} حصار القلعة (${newEnemies.length} مقاتلاً)! يهرع السكان للدخول قبل أن تفتك بهم السيوف!`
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

  const forge = state.structures.find((s) => s.type === 'forge' && s.built);
  const recSummary = getRecruitmentSummary(state);
  const hasLocalIron = (state.worldSummary?.modifiers.iron ?? 1) > 0;
  const canOperateForge = hasLocalIron || state.resources.iron >= 1;
  if (
    forge &&
    forge.hp > 0 &&
    forge.workersAssigned === 0 &&
    canOperateForge &&
    (recSummary.forgedWeapons < 3 || recSummary.craftedTools < 2) &&
    state.resources.wood >= 20
  ) {
    if (recSummary.availableRecruits >= 1) {
      forge.workersAssigned += 1;
      addChronicle(state, 'ai_steward', 'المستشار الذكي: وجّه عاملاً إلى المسبك لتأمين أسلحة التجنيد.');
      return;
    } else if (quarry && quarry.workersAssigned > 1) {
      quarry.workersAssigned -= 1;
      forge.workersAssigned += 1;
      addChronicle(state, 'ai_steward', 'المستشار الذكي: حوّل عاملاً من المحجر إلى المسبك لصنع الأسلحة.');
      return;
    }
  }

  // 3. Auto-train soldiers ONLY when weapons, tools, available citizens & food economy allow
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
      const res = recruitSoldier(state, targetType);
      if (res.ok) {
        addChronicle(
          state,
          'ai_steward',
          `المستشار الذكي: جنّد (${SOLDIER_SPECS[targetType].name}) باستخدام السلاح والمال والسكان المتاحين.`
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
  ensureSiegeCivilianState(state);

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

    // Peaceful day settlement: replenish 1 lost civilian slot and step daily birth/mortality equations
    const noActiveSiege = !state.units.some((u) => u.faction === 'enemy' && u.hp > 0);
    if (noActiveSiege && state.morale >= 60) {
      const fallen = state.civilians.find((c) => c.state === 'dead');
      if (fallen) {
        fallen.hp = fallen.maxHp;
        fallen.gx = CITADEL_RING.gateX + 0.5;
        fallen.gy = 25.0;
        fallen.state = 'working';
      }
    }
    stepDailyPopularity(state, (txt) => addChronicle(state, 'economy', txt));
    stepDiplomacyEvents(state, Math.random, (txt) => addChronicle(state, 'diplomacy', txt));
    stepDailyDemographics(state, (cat, txt) => addChronicle(state, cat, txt));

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
  ensureWorldState(state);
  const facilities = extractFacilityStates(state.structures);
  const soldierCounts = computeSoldierCounts(state.units);
  state.ratesPerMin = computeDailyEconomyBreakdown(
    facilities,
    soldierCounts,
    state.resources.wood,
    state.civilianPopulation ?? GAME_BALANCE.startingPopulation,
    state.kingdoms,
    getProductionModifiers(state)
  ).netPerDay;

  const ecoResult = stepEconomyAndMorale(
    state.resources,
    state.morale,
    facilities,
    soldierCounts,
    dt,
    {
      includeProduction: false,
      totalWorkers: state.civilianPopulation ?? GAME_BALANCE.startingPopulation,
      worldModifiers: getProductionModifiers(state),
      desertionProgress: state.desertionProgress ?? 0,
      occupiedKingdoms: state.kingdoms,
    }
  );
  state.resources = ecoResult.resources;
  state.morale = ecoResult.morale;
  state.desertionWarning = ecoResult.desertionWarning;
  state.desertionProgress = ecoResult.desertionProgress;

  // Step logistics carriers: stockpiles ONLY rise when cargo arrives at depot/keep
  stepCastleLogistics(state, dt);

  regenerateReserves(state, dt);
  if (state.reserves?.pending?.length) {
    for (const msg of state.reserves.pending.splice(0)) addChronicle(state, 'economy', msg);
  }

  // Technology research progress
  const finishedTech = stepResearch(state, dt);
  if (finishedTech) {
    addChronicle(state, 'ai_steward', `اكتمل البحث: ${finishedTech.name}!`);
    soundEngine.playBuild();
    state.ratesPerMin = computeRatesPerMin(state);
  }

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
  const trainSpeed =
    (barracks && barracks.built ? 1 + (barracks.level - 1) * 0.25 : 1) * (1 + getTechBonuses(state).trainSpeed);
  // Training is paid for when queued, so it keeps progressing even with an empty treasury
  if (state.trainingQueue.length > 0) {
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
          // With many kingdoms, only one army marches at a time so raids never stack into a wall of enemies
          const anyRaidActive = state.expeditions.some((e) => e.kind === 'enemy_raid');
          const enemiesAtGate = state.units.some((u) => u.faction === 'enemy' && u.hp > 0);
          if ((anyRaidActive || enemiesAtGate) && !alreadyMarching) {
            k.raidTimer = 30 + Math.random() * 15;
          } else if (!alreadyMarching) {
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
  const techBonus = getTechBonuses(state);
  const hasSteelArrows = state.unlockedTechs.includes('steel_arrows');
  const hasHeavyCounterweight = state.unlockedTechs.includes('heavy_counterweight');
  const engineersAlive = state.units.filter(
    (u) => u.faction === 'player' && u.unitClass === 'engineer' && u.hp > 0
  ).length;
  const moraleFactor = 0.65 + (state.morale / 100) * 0.35;

  stepGateDefenses(state, dt, enemies, () => {
    state.floatingTexts.push({
      id: uid('ft'),
      x: 500,
      y: 470,
      text: 'خندق القطران يشتعل!',
      color: '#FB923C',
      life: 1.3,
    });
    soundEngine.playSiegeImpact();
  });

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
        const dmg = (s.damage ?? 65) * (1 + (s.level - 1) * 0.35) * (1 + techBonus.towerDmg);
        for (const t of gateTargets) {
          t.hp -= dmg;
          t.hitFlash = 0.2;
        }
        pushBattleParticle(state, {
          x: 500,
          y: 495,
          vx: 0,
          vy: 0,
          z: 2,
          life: 0.35,
          maxLife: 0.35,
          size: 8,
          endSize: 42,
          color: '#F97316',
          kind: 'ring',
        });
        for (let p = 0; p < 14; p++) {
          pushBattleParticle(state, {
            x: 500 + (Math.random() - 0.5) * 56,
            y: 495 + (Math.random() - 0.5) * 20,
            vx: (Math.random() - 0.5) * 70,
            vy: 15 + Math.random() * 45,
            z: 8,
            vz: 35 + Math.random() * 40,
            gravity: 160,
            drag: 1.5,
            life: 0.55,
            maxLife: 0.55,
            size: 3.2 + Math.random() * 2.5,
            endSize: 1.2,
            color: p % 2 === 0 ? '#F97316' : '#FACC15',
            kind: 'ember',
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
          (1 + techBonus.towerDmg) *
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
        emitArrowLaunchParticles(
          state,
          s.x,
          s.y - 12,
          closestEnemy.x,
          closestEnemy.y,
          'player',
          26
        );
        soundEngine.playArrow();
      } else if (s.type === 'mangonel') {
        const dmg =
          (s.damage ?? 78) *
          (1 + (s.level - 1) * 0.35) *
          (hasHeavyCounterweight ? 1.3 : 1) *
          (1 + techBonus.towerDmg);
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

  relocateFacilityCivilians(state);
  // Update Civilians Evacuation / Peacetime Work BEFORE enemy targeting
  const raidImminent = state.expeditions.some(
    (e) => e.kind === 'enemy_raid' && (1 - e.progress) * e.durationSec <= 4.5
  );
  if ((hadEnemiesBefore || raidImminent) && !state.evacuationOrdered) {
    state.evacuationOrdered = true;
    for (const c of state.civilians) {
      if (c.state === 'working') c.state = 'fleeing';
    }
    soundEngine.playEvacuationHorn();
  }

  const gateOpenForEvac = isGateOpenForEvacuation(state);
  const shouldShelterCivilians = hadEnemiesBefore || raidImminent || state.evacuationOrdered;
  const KEEP_DOOR_GX = 25.65;
  const KEEP_DOOR_GY = 24.55;
  const OUTER_GATE_GX = CITADEL_RING.gateX + 1.2;
  const OUTER_GATE_GY = 25.0;
  const INNER_GATE_GX = CITADEL_RING.gateX - 0.55;
  const INNER_GATE_GY = 25.0;

  for (const c of state.civilians) {
    c.hitFlash = Math.max(0, c.hitFlash - dt);
    if (c.state === 'dead') continue;

    if (shouldShelterCivilians) {
      if (c.state === 'working') c.state = 'fleeing';
      if (c.state !== 'fleeing') continue;

      const inside = isInsideCitadelWalls(c.gx, c.gy);
      let tx = KEEP_DOOR_GX;
      let ty = KEEP_DOOR_GY;

      if (inside) {
        if (Math.hypot(KEEP_DOOR_GX - c.gx, KEEP_DOOR_GY - c.gy) <= 0.55) {
          c.state = 'sheltered';
          c.vx = 0;
          c.vy = 0;
          continue;
        }
      } else {
        // Route safely around the expanded 14..34 castle wall ring to the East Gate
        const ringMaxPad = CITADEL_RING.gateX + 0.8;
        const cornerOuter = CITADEL_RING.maxX + 1.4;
        if (c.gx < ringMaxPad && c.gy < CITADEL_RING.minY + 0.4) {
          tx = cornerOuter;
          ty = CITADEL_RING.minY - 0.4;
        } else if (c.gx < CITADEL_RING.minX + 0.2) {
          tx = CITADEL_RING.minX - 0.8;
          ty = cornerOuter;
        } else if (c.gx < ringMaxPad && c.gy > CITADEL_RING.maxY + 0.2) {
          tx = cornerOuter;
          ty = cornerOuter;
        } else if (c.gx > CITADEL_RING.gateX + 1.55 || Math.abs(c.gy - OUTER_GATE_GY) > 0.7) {
          tx = OUTER_GATE_GX;
          ty = OUTER_GATE_GY;
        } else if (gateOpenForEvac) {
          tx = INNER_GATE_GX;
          ty = INNER_GATE_GY;
        } else {
          // Gate is shut while enemies close in: panicked villagers crowd outside the barred gate
          const stallGy = 24.75 + (c.panicSeed % 3) * 0.25;
          const stallGx = CITADEL_RING.gateX + 1.12;
          const sdx = stallGx - c.gx;
          const sdy = stallGy - c.gy;
          const sd = Math.hypot(sdx, sdy);
          if (sd > 0.14) {
            c.vx = (sdx / sd) * 2.5;
            c.vy = (sdy / sd) * 2.5;
            c.gx += c.vx * dt;
            c.gy += c.vy * dt;
          } else {
            c.vx = 0;
            c.vy = 0;
          }
          continue;
        }
      }

      const dx = tx - c.gx;
      const dy = ty - c.gy;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.04) {
        const sprintSpeed = 3.9;
        c.vx = (dx / dist) * sprintSpeed;
        c.vy = (dy / dist) * sprintSpeed;
        c.gx += c.vx * dt;
        c.gy += c.vy * dt;
      }
    } else {
      // Peacetime: leave Keep shelter and walk back to station
      if (c.state === 'sheltered') {
        c.gx = KEEP_DOOR_GX + 0.15;
        c.gy = KEEP_DOOR_GY;
        c.state = 'working';
      }
      if (c.state === 'fleeing') {
        c.state = 'working';
      }
      const distHome = Math.hypot(c.homeGx - c.gx, c.homeGy - c.gy);
      if (distHome > 0.14) {
        let tx = c.homeGx;
        let ty = c.homeGy;
        const currentlyInside = isInsideCitadelWalls(c.gx, c.gy);
        const ringMaxPad = CITADEL_RING.gateX + 0.8;
        const cornerOuter = CITADEL_RING.maxX + 1.4;
        if (c.outsideWalls && currentlyInside) {
          tx = CITADEL_RING.gateX + 1.3;
          ty = 25.0;
        } else if (c.outsideWalls && !currentlyInside) {
          if (c.homeGx < ringMaxPad && c.homeGy < CITADEL_RING.minY + 0.4 && c.gy > CITADEL_RING.minY + 0.4) {
            tx = cornerOuter;
            ty = CITADEL_RING.minY - 0.4;
          } else if (c.homeGx < CITADEL_RING.minX + 0.2 && c.gx > CITADEL_RING.minX + 0.2) {
            tx = CITADEL_RING.minX - 0.8;
            ty = cornerOuter;
          } else if (c.homeGx < ringMaxPad && c.homeGy > CITADEL_RING.maxY + 0.2 && c.gy < CITADEL_RING.maxY + 0.2) {
            tx = cornerOuter;
            ty = cornerOuter;
          }
        }
        const dx = tx - c.gx;
        const dy = ty - c.gy;
        const d = Math.hypot(dx, dy);
        if (d > 0.04) {
          c.vx = (dx / d) * 1.75;
          c.vy = (dy / d) * 1.75;
          c.gx += c.vx * dt;
          c.gy += c.vy * dt;
        }
      } else {
        c.gx = c.homeGx;
        c.gy = c.homeGy;
        c.vx = 0;
        c.vy = 0;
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
  const repairSpeedBonus =
    (state.unlockedTechs.includes('reinforced_masonry') ? 1.35 : 1) * (1 + techBonus.repairSpeed);

  const killCivilian = (civ: (typeof state.civilians)[number], killedInside: boolean) => {
    civ.state = 'dead';
    civ.hp = 0;
    civ.vx = 0;
    civ.vy = 0;
    state.civilianCasualties += 1;
    state.civilianPopulation = Math.max(
      0,
      (state.civilianPopulation ?? GAME_BALANCE.startingPopulation) - 1
    );
    recordFamilyCasualty(state);
    const totalAssignedNow = state.structures.reduce((sum, s) => sum + s.workersAssigned, 0);
    if (totalAssignedNow > state.civilianPopulation) {
      const targetFacility =
        (civ.facilityId
          ? state.structures.find((s) => s.id === civ.facilityId && s.workersAssigned > 0)
          : undefined) ??
        state.structures
          .filter((s) => s.workersAssigned > 0)
          .sort((a, b) => b.workersAssigned - a.workersAssigned)[0];
      if (targetFacility) {
        targetFacility.workersAssigned = Math.max(0, targetFacility.workersAssigned - 1);
      }
    }
    state.morale = clamp(state.morale - 2.5, 10, 100);
    state.screenShake = Math.max(state.screenShake, 2.8);
    soundEngine.playDeathStrike();

    state.corpses.push({
      id: uid('corpse'),
      gx: civ.gx,
      gy: civ.gy,
      kind: 'civilian',
      tunic: civ.tunic,
      facing: civ.panicSeed % 2 === 0 ? 1 : -1,
      life: 24,
      maxLife: 24,
      bloodPoolRadius: 6.5,
    });

    const cSim = isoGridToSimPoint(civ.gx, civ.gy);
    for (let p = 0; p < 14; p++) {
      state.particles.push({
        x: cSim.x + (Math.random() - 0.5) * 10,
        y: cSim.y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 95,
        vy: (Math.random() - 0.5) * 85 - 15,
        life: 0.55 + Math.random() * 0.25,
        maxLife: 0.8,
        size: p % 3 === 0 ? 4 : 2.6,
        color: p % 3 === 0 ? '#991B1B' : p % 3 === 1 ? '#DC2626' : '#FCA5A5',
      });
    }
    state.floatingTexts.push({
      id: uid('ft'),
      x: cSim.x,
      y: cSim.y - 12,
      gx: civ.gx,
      gy: civ.gy,
      text: `قتل ${civ.label}!`,
      color: '#FCA5A5',
      life: 1.5,
    });
    addChronicle(
      state,
      'combat',
      killedInside
        ? `اقتحم المهاجمون الساحة وقتلوا ${civ.label} قبل بلوغ القصبة!`
        : `قتل الجنود المهاجمون ${civ.label} خارج أسوار القلعة قبل أن يتمكن من الدخول!`
    );
  };

  // Precompute active defenders & most-damaged structure ONCE per tick (avoids O(N^2) filter/sort in unit loop)
  const defendersList: UnitEntity[] = [];
  for (const unit of state.units) {
    if (unit.faction === 'player' && unit.hp > 0) {
      defendersList.push(unit);
    }
  }
  let topDamagedStructure: CastleStructure | undefined;
  let worstDamageRatio = 1;
  for (const st of state.structures) {
    if (st.built && st.hp > 0 && st.hp < st.maxHp) {
      const ratio = st.hp / st.maxHp;
      if (ratio < worstDamageRatio) {
        worstDamageRatio = ratio;
        topDamagedStructure = st;
      }
    }
  }

  for (const u of state.units) {
    if (u.hp <= 0) continue;
    u.hitFlash = Math.max(0, u.hitFlash - dt);
    u.attackCooldown = Math.max(0, u.attackCooldown - dt);
    if (u.faction === 'enemy') {
      u.baseSpeed ??= u.speed;
      u.speed = u.baseSpeed * enemySpeedFactor(state);
    }
    emitSoldierMovementParticles(state, u, dt, hadEnemiesBefore);

    if (u.faction === 'player') {
      // Friendly unit AI
      if (u.unitClass === 'engineer') {
        const damagedStructure =
          topDamagedStructure && topDamagedStructure.hp < topDamagedStructure.maxHp
            ? topDamagedStructure
            : undefined;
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
            damage: u.damage * moraleFactor * (1 + techBonus.archerDmg),
            splashRadius: 0,
          });
          emitArrowLaunchParticles(state, u.x, u.y - 6, target.x, target.y, 'player', 24);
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
            nearestEnemy.hp -= u.damage * moraleFactor * bonusVsRam * (1 + techBonus.meleeDmg);
            nearestEnemy.hitFlash = 0.14;
            soundEngine.playSwordClink();
            for (let sp = 0; sp < 5; sp++) {
              pushBattleParticle(state, {
                x: (u.x + nearestEnemy.x) * 0.5,
                y: (u.y + nearestEnemy.y) * 0.5,
                vx: (Math.random() - 0.5) * 90,
                vy: (Math.random() - 0.5) * 80,
                z: 10,
                vz: 32 + Math.random() * 34,
                gravity: 220,
                drag: 1.4,
                life: 0.25,
                maxLife: 0.25,
                size: 2.3,
                endSize: 0.7,
                color: sp % 2 === 0 ? '#FEF08A' : '#DC2626',
                kind: sp % 2 === 0 ? 'spark' : 'blood',
              });
            }
          }
        }
      } else {
        // Return to defensive post inside courtyard
        const rally = getRallySimPoint(state, u);
        const homeX = rally.x;
        const homeY = rally.y;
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
      // Enemy AI: intercept fleeing/outside civilians, battle defenders, or smash & burn structures
      const uGrid = simPointToIsoGrid(u.x, u.y);
      const uInsideWalls = isInsideCitadelWalls(uGrid.gx, uGrid.gy);

      let nearestDefender: UnitEntity | null = null;
      let defenderDist = Infinity;
      for (const f of defendersList) {
        if (f.hp <= 0 || (f.unitClass === 'archer' && !gateBreached)) continue;
        const d = Math.hypot(f.x - u.x, f.y - u.y);
        if (d < defenderDist) {
          defenderDist = d;
          nearestDefender = f;
        }
      }

      // Find nearest exposed reachable civilian
      let nearestCivilian: (typeof state.civilians)[number] | null = null;
      let civilianDist = Infinity;
      let civilianSim = { x: 0, y: 0 };
      for (const c of state.civilians) {
        if (c.state !== 'working' && c.state !== 'fleeing') continue;
        const civInside = isInsideCitadelWalls(c.gx, c.gy);
        const reachable = gateBreached || uInsideWalls || gateOpenForEvac || !civInside;
        if (!reachable) continue;
        const simPt = isoGridToSimPoint(c.gx, c.gy);
        const d = Math.hypot(simPt.x - u.x, simPt.y - u.y);
        if (d < civilianDist) {
          civilianDist = d;
          nearestCivilian = c;
          civilianSim = simPt;
        }
      }

      if (u.unitClass === 'siege_archer') {
        if (nearestDefender && defenderDist <= u.range) {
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
            emitArrowLaunchParticles(
              state,
              u.x,
              u.y - 6,
              nearestDefender.x,
              nearestDefender.y,
              'enemy',
              12
            );
          }
          continue;
        } else if (nearestCivilian && civilianDist <= u.range) {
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
              targetX: civilianSim.x,
              targetY: civilianSim.y,
              progress: 0,
              duration: Math.max(0.22, civilianDist / 420),
              arcHeight: 22,
              damage: u.damage,
              splashRadius: 0,
            });
            emitArrowLaunchParticles(
              state,
              u.x,
              u.y - 6,
              civilianSim.x,
              civilianSim.y,
              'enemy',
              12
            );
          }
          continue;
        }
      }

      // Close-combat soldiers prioritize nearby defenders, otherwise hunt fleeing civilians!
      if (nearestDefender && defenderDist <= Math.max(u.range, 50) && u.unitClass !== 'battering_ram') {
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
            for (let sp = 0; sp < 5; sp++) {
              pushBattleParticle(state, {
                x: nearestDefender.x,
                y: nearestDefender.y,
                vx: (Math.random() - 0.5) * 84,
                vy: (Math.random() - 0.5) * 74,
                z: 10,
                vz: 30 + Math.random() * 30,
                gravity: 220,
                drag: 1.4,
                life: 0.25,
                maxLife: 0.25,
                size: 2.3,
                endSize: 0.8,
                color: sp % 2 === 0 ? '#FEF08A' : '#DC2626',
                kind: sp % 2 === 0 ? 'spark' : 'blood',
              });
            }
          }
        }
        continue;
      }

      if (
        nearestCivilian &&
        u.unitClass !== 'battering_ram' &&
        civilianDist <= 240 &&
        (!nearestDefender || civilianDist < defenderDist * 0.92)
      ) {
        if (civilianDist > Math.max(u.range, 26)) {
          const dx = civilianSim.x - u.x;
          const dy = civilianSim.y - u.y;
          const chaseSpeed = u.speed * 1.12;
          u.vx = (dx / civilianDist) * chaseSpeed;
          u.vy = (dy / civilianDist) * chaseSpeed;
          u.x += u.vx * dt;
          u.y += u.vy * dt;
        } else {
          u.vx = 0;
          u.vy = 0;
          if (u.attackCooldown <= 0) {
            u.attackCooldown = u.attackInterval * 0.85;
            nearestCivilian.hp -= u.damage * 1.4;
            nearestCivilian.hitFlash = 0.25;
            soundEngine.playDeathStrike();
            for (let sp = 0; sp < 6; sp++) {
              state.particles.push({
                x: civilianSim.x,
                y: civilianSim.y,
                vx: (Math.random() - 0.5) * 75,
                vy: (Math.random() - 0.5) * 75 - 10,
                life: 0.3,
                maxLife: 0.3,
                size: 2.6,
                color: sp % 2 === 0 ? '#DC2626' : '#FEF08A',
              });
            }
            if (nearestCivilian.hp <= 0) {
              killCivilian(nearestCivilian, isInsideCitadelWalls(nearestCivilian.gx, nearestCivilian.gy));
            }
          }
        }
        continue;
      }

      // Target gate, walls, or raided exterior/courtyard workshops & Keep
      let targetStructure: CastleStructure | undefined = gate && gate.hp > 0 ? gate : undefined;
      if (!targetStructure) {
        const intactSouthWall = southWalls.find((w) => w.hp > 0);
        if (!gateBreached && intactSouthWall) {
          targetStructure = intactSouthWall;
        } else {
          const courtyardOrKeep = state.structures.find(
            (st) => st.built && st.hp > 0 && (st.id === 'forge_1' || st.id === 'barracks_1')
          );
          targetStructure = u.unitClass === 'raider' && courtyardOrKeep ? courtyardOrKeep : keep;
        }
      }

      // Passing raiders also torch nearby intact exterior economic buildings!
      if (!gateBreached && u.unitClass === 'raider') {
        const nearbyExterior = state.structures.find(
          (st) =>
            st.built &&
            st.hp > 0 &&
            (st.id === 'farm_1' || st.id === 'market_1' || st.id === 'quarry_1' || st.id === 'lumber_1') &&
            Math.hypot(st.x - u.x, st.y - u.y) <= 115
        );
        if (nearbyExterior) {
          targetStructure = nearbyExterior;
        }
      }

      if (targetStructure) {
        const prevHp = targetStructure.hp;
        const contactY = targetStructure.y + targetStructure.height * 0.5 + 14;
        const targetX = clamp(
          u.x,
          targetStructure.x - targetStructure.width * 0.38,
          targetStructure.x + targetStructure.width * 0.38
        );
        const dx = targetX - u.x;
        const dy =
          (gateBreached && targetStructure.type === 'keep' ? targetStructure.y + 35 : contactY) - u.y;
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
            targetStructure.hp = Math.max(
              0,
              targetStructure.hp - u.damage * (u.unitClass === 'battering_ram' && state.defenses?.includes('moat') ? 0.8 : 1)
            );
            if (u.unitClass === 'battering_ram') {
              state.screenShake = Math.max(state.screenShake, 4.2);
              soundEngine.playSiegeImpact();
            }
            const tGrid = simPointToIsoGrid(targetX, targetStructure.y + targetStructure.height * 0.4);
            for (let p = 0; p < (u.unitClass === 'battering_ram' ? 10 : 5); p++) {
              pushBattleParticle(state, {
                x: targetX + (Math.random() - 0.5) * 20,
                y: targetStructure.y + targetStructure.height * 0.4,
                vx: (Math.random() - 0.5) * 85,
                vy: (Math.random() - 0.5) * 75,
                z: 8,
                vz: 34 + Math.random() * 40,
                gravity: 210,
                drag: 1.5,
                life: 0.46,
                maxLife: 0.46,
                size: 2.8 + Math.random() * 1.8,
                endSize: p % 3 === 2 ? 6.5 : 1.0,
                color: p % 3 === 0 ? '#EA580C' : p % 3 === 1 ? '#D6B482' : '#A8A29E',
                kind: p % 3 === 0 ? 'ember' : p % 3 === 1 ? 'splinter' : 'dust',
                angle: Math.random() * Math.PI * 2,
                spin: (Math.random() - 0.5) * 14,
              });
            }
            if (Math.random() < 0.35 && state.destructionDebris.length < 48) {
              state.destructionDebris.push({
                id: uid('deb'),
                gx: tGrid.gx + (Math.random() - 0.5) * 0.7,
                gy: tGrid.gy + (Math.random() - 0.5) * 0.7,
                kind: targetStructure.zone === 'courtyard' ? 'timber_splinter' : 'rubble',
                life: 26,
                maxLife: 26,
                scale: 0.8 + Math.random() * 0.5,
              });
            }
            if (prevHp > 0 && targetStructure.hp <= 0) {
              state.screenShake = Math.max(state.screenShake, 11);
              state.hitstopTimer = 0.06;
              soundEngine.playStructureCollapse();
              for (let db = 0; db < 5; db++) {
                state.destructionDebris.push({
                  id: uid('deb'),
                  gx: tGrid.gx + (Math.random() - 0.5) * 1.1,
                  gy: tGrid.gy + (Math.random() - 0.5) * 1.1,
                  kind: db % 3 === 0 ? 'scorch' : db % 2 === 0 ? 'rubble' : 'timber_splinter',
                  life: 32,
                  maxLife: 32,
                  scale: 1 + Math.random() * 0.4,
                });
              }
              pushBattleParticle(state, {
                x: targetX,
                y: targetStructure.y,
                vx: 0,
                vy: 0,
                z: 2,
                life: 0.4,
                maxLife: 0.4,
                size: 8,
                endSize: 48,
                color: '#F59E0B',
                kind: 'ring',
              });
              for (let ex = 0; ex < 18; ex++) {
                pushBattleParticle(state, {
                  x: targetX + (Math.random() - 0.5) * 32,
                  y: targetStructure.y,
                  vx: (Math.random() - 0.5) * 125,
                  vy: (Math.random() - 0.5) * 90,
                  z: 10,
                  vz: 50 + Math.random() * 65,
                  gravity: ex % 3 === 2 ? 25 : 180,
                  drag: 1.4,
                  life: 0.72,
                  maxLife: 0.72,
                  size: 3.5 + Math.random() * 3,
                  endSize: ex % 3 === 2 ? 10 : 1.5,
                  color: ex % 3 === 0 ? '#F97316' : ex % 3 === 1 ? '#78716C' : '#D6D3D1',
                  kind: ex % 3 === 0 ? 'ember' : ex % 3 === 1 ? 'splinter' : 'smoke',
                  angle: Math.random() * Math.PI * 2,
                  spin: (Math.random() - 0.5) * 14,
                });
              }
              if (targetStructure.type === 'gate') {
                soundEngine.playAlarm();
                addChronicle(
                  state,
                  'combat',
                  'انهارت البوابة الرئيسية! المهاجمون يقتحمون الساحة الداخلية ويطاردون السكان!'
                );
              } else {
                addChronicle(
                  state,
                  'combat',
                  `تدمّر ${targetStructure.name} تحت ضربات المهاجمين!`
                );
              }
              state.floatingTexts.push({
                id: uid('ft'),
                x: targetX,
                y: targetStructure.y - 16,
                text: `انهار ${targetStructure.name}!`,
                color: '#F87171',
                life: 1.8,
              });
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

    // Subtle in-flight arrow wind/feather wake
    if (p.progress < 1 && p.kind === 'arrow' && Math.random() < Math.min(0.65, dt * 15)) {
      const zArc = Math.sin(p.progress * Math.PI) * p.arcHeight;
      pushBattleParticle(
        state,
        {
          x: p.x,
          y: p.y,
          vx: (Math.random() - 0.5) * 12,
          vy: (Math.random() - 0.5) * 12,
          z: zArc,
          vz: 4,
          life: 0.16,
          maxLife: 0.16,
          size: 1.5,
          endSize: 0.4,
          color: p.faction === 'player' ? '#E0F2FE' : '#FED7AA',
          kind: 'spark',
        },
        false
      );
    }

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
        const bGrid = simPointToIsoGrid(p.targetX, p.targetY);
        if (state.destructionDebris.length < 48) {
          state.destructionDebris.push({
            id: uid('deb'),
            gx: bGrid.gx,
            gy: bGrid.gy,
            kind: 'scorch',
            life: 20,
            maxLife: 20,
            scale: 1.1,
          });
        }
        pushBattleParticle(state, {
          x: p.targetX,
          y: p.targetY,
          vx: 0,
          vy: 0,
          z: 1,
          life: 0.34,
          maxLife: 0.34,
          size: 5,
          endSize: 36,
          color: '#F59E0B',
          kind: 'ring',
        });
        for (let k = 0; k < 14; k++) {
          const ang = (Math.PI * 2 * k) / 14 + Math.random() * 0.3;
          const spd = 45 + Math.random() * 85;
          pushBattleParticle(state, {
            x: p.targetX,
            y: p.targetY,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            z: 4,
            vz: 45 + Math.random() * 55,
            gravity: 190,
            drag: 1.6,
            life: 0.55,
            maxLife: 0.55,
            size: k % 2 === 0 ? 3.5 : 2.8,
            endSize: k % 2 === 0 ? 8.5 : 1.0,
            color: k % 2 === 0 ? '#A8A29E' : '#F97316',
            kind: k % 2 === 0 ? 'dust' : 'ember',
          });
        }
      } else {
        // Arrow hit closest opposing unit OR exposed civilian OR ground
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
          const armored =
            hitUnit.unitClass === 'shieldbearer' ||
            hitUnit.unitClass === 'cavalry' ||
            hitUnit.unitClass === 'battering_ram';
          emitArrowImpactParticles(state, p, armored ? 'armored' : 'flesh');
        } else if (p.faction === 'enemy') {
          let hitCiv: (typeof state.civilians)[number] | null = null;
          let civHitDist = 28;
          for (const c of state.civilians) {
            if (c.state !== 'working' && c.state !== 'fleeing') continue;
            const cs = isoGridToSimPoint(c.gx, c.gy);
            const d = Math.hypot(cs.x - p.targetX, cs.y - p.targetY);
            if (d < civHitDist) {
              civHitDist = d;
              hitCiv = c;
            }
          }
          if (hitCiv) {
            hitCiv.hp -= p.damage * 1.1;
            hitCiv.hitFlash = 0.2;
            emitArrowImpactParticles(state, p, 'flesh');
            if (hitCiv.hp <= 0) {
              killCivilian(hitCiv, isInsideCitadelWalls(hitCiv.gx, hitCiv.gy));
            }
          } else {
            emitArrowImpactParticles(state, p, 'ground');
          }
        } else {
          emitArrowImpactParticles(state, p, 'ground');
        }
      }
      state.projectiles.splice(i, 1);
    }
  }

  // Cleanup dead units -> leave fallen corpses & wreckage debris
  for (let i = state.units.length - 1; i >= 0; i--) {
    const u = state.units[i];
    if (u.hp <= 0) {
      if (u.faction === 'enemy') {
        state.score += 18;
        state.resources.gold += 8;
        state.resources.iron += u.unitClass === 'battering_ram' ? 6 : 2;
      }
      const uGrid = simPointToIsoGrid(u.x, u.y);
      if (u.unitClass === 'battering_ram') {
        soundEngine.playStructureCollapse();
        state.destructionDebris.push(
          {
            id: uid('deb'),
            gx: uGrid.gx - 0.15,
            gy: uGrid.gy,
            kind: 'timber_splinter',
            life: 26,
            maxLife: 26,
            scale: 1.25,
          },
          {
            id: uid('deb'),
            gx: uGrid.gx + 0.15,
            gy: uGrid.gy + 0.1,
            kind: 'scorch',
            life: 26,
            maxLife: 26,
            scale: 1.15,
          }
        );
        for (let p = 0; p < 16; p++) {
          pushBattleParticle(state, {
            x: u.x,
            y: u.y,
            vx: (Math.random() - 0.5) * 115,
            vy: (Math.random() - 0.5) * 95,
            z: 8,
            vz: 45 + Math.random() * 45,
            gravity: 190,
            drag: 1.5,
            life: 0.65,
            maxLife: 0.65,
            size: 3.2 + Math.random() * 2.5,
            endSize: 1.2,
            color: p % 2 === 0 ? '#EA580C' : '#78350F',
            kind: p % 2 === 0 ? 'ember' : 'splinter',
            angle: Math.random() * Math.PI * 2,
            spin: (Math.random() - 0.5) * 16,
          });
        }
      } else {
        if (state.corpses.length < 40) {
          state.corpses.push({
            id: uid('corpse'),
            gx: uGrid.gx,
            gy: uGrid.gy,
            kind: u.faction === 'enemy' ? 'enemy' : 'soldier',
            tunic: u.faction === 'enemy' ? '#991B1B' : '#1F5AA6',
            facing: u.vx >= 0 ? 1 : -1,
            life: 24,
            maxLife: 24,
            bloodPoolRadius: 6,
          });
        }
        for (let p = 0; p < 12; p++) {
          pushBattleParticle(state, {
            x: u.x,
            y: u.y,
            vx: (Math.random() - 0.5) * 85,
            vy: (Math.random() - 0.5) * 80,
            z: 8,
            vz: 32 + Math.random() * 35,
            gravity: 220,
            drag: 1.6,
            life: 0.52,
            maxLife: 0.52,
            size: p % 3 === 0 ? 3.2 : 2.3,
            endSize: 1.0,
            color:
              p % 3 === 0
                ? '#991B1B'
                : u.faction === 'enemy'
                ? '#DC2626'
                : '#EAB308',
            kind: p % 3 === 2 ? 'spark' : 'blood',
          });
        }
      }
      state.units.splice(i, 1);
    }
  }

  const remainingEnemies = state.units.some((u) => u.faction === 'enemy' && u.hp > 0);
  if (hadEnemiesBefore && !remainingEnemies) {
    state.wavesRepelled += 1;
    state.score += 150;
    state.sallyActive = false;
    state.evacuationOrdered = false;
    soundEngine.playFanfare();
    addChronicle(
      state,
      'combat',
      `انتصار باهر! تم صد موجة الحصار رقم ${state.wavesRepelled} بنجاح، ويخرج السكان من القصبة لاستئناف العمل.`
    );
    state.resources.gold += 40;
  }

  // Update corpses, debris, particles & floating texts
  for (let i = state.corpses.length - 1; i >= 0; i--) {
    state.corpses[i].life -= dt;
    if (state.corpses[i].life <= 0) state.corpses.splice(i, 1);
  }
  for (let i = state.destructionDebris.length - 1; i >= 0; i--) {
    state.destructionDebris[i].life -= dt;
    if (state.destructionDebris[i].life <= 0) state.destructionDebris.splice(i, 1);
  }
  if (state.particles.length > MAX_BATTLE_PARTICLES) {
    state.particles.splice(0, state.particles.length - MAX_BATTLE_PARTICLES);
  }
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.drag) {
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
    }
    if (p.z !== undefined || p.vz !== undefined || p.gravity !== undefined) {
      const vz = (p.vz ?? 0) - (p.gravity ?? 0) * dt;
      let z = (p.z ?? 0) + vz * dt;
      if (z < 0) {
        z = 0;
        p.vz = Math.abs(vz) > 22 ? -vz * 0.25 : 0;
        p.vx *= 0.55;
        p.vy *= 0.55;
      } else {
        p.vz = vz;
      }
      p.z = z;
    }
    if (p.angle !== undefined && p.spin !== undefined) {
      p.angle += p.spin * dt;
    }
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

  const totalKingdoms = state.kingdoms.length;
  const occupiedCount = state.kingdoms.filter((k) => k.occupied).length;
  const allianceCount = state.kingdoms.filter((k) => k.treaties.alliance).length;
  const unitedCount = state.kingdoms.filter((k) => k.occupied || k.treaties.alliance).length;
  const peaceCount = state.kingdoms.filter((k) => k.occupied || k.treaties.peace || k.treaties.alliance).length;
  // Goals scale with the size of the realm (classic 4-kingdom worlds keep 3 / 4)
  const unitedGoal = Math.max(3, Math.ceil(totalKingdoms * 0.6));
  const allianceGoal = Math.max(3, Math.ceil(totalKingdoms * 0.5));
  if (
    !state.victoryReason &&
    totalKingdoms > 0 &&
    (occupiedCount === totalKingdoms ||
      unitedCount >= unitedGoal ||
      (peaceCount === totalKingdoms && state.wavesRepelled >= 2))
  ) {
    state.phase = 'VICTORY';
    state.victoryReason =
      occupiedCount === totalKingdoms
        ? `أخضعت كل قلاع الإقليم (${totalKingdoms}) ورفعت رايتك فوق كل حصن في انتصار عسكري كاسح!`
        : allianceCount >= allianceGoal
        ? `وحّدت الممالك المجاورة تحت ${allianceGoal} تحالفات استراتيجية راسخة مع حصن منيع لا يُقهر!`
        : unitedCount >= unitedGoal
        ? 'بسطت هيبتك على الإقليم عبر الفتح والتحالف لتصبح قلعتك سيدة الممالك!'
        : 'حققت السلام الشامل في الإقليم وأثبتت هيبة قلعتك أمام جميع الغزاة!';
    soundEngine.playFanfare();
  }
}

/** Puts idle townsfolk to work in a freshly built production facility (player can still re-balance). */
/**
 * Keeps the people on the map in step with each facility's worker count. A worker is
 * taken from the idle citizens and walks to the facility; when a facility loses workers
 * they go back to the idle crowd. A facility with no workers produces nothing.
 */
export function syncFacilityCivilians(state: GameState): void {
  const civs = state.civilians ?? [];
  const isAvailable = (c: CivilianEntity) => c.state !== 'dead' && c.state !== 'sheltered' && c.state !== 'fleeing';
  for (const st of state.structures) {
    if (!['farm', 'lumber', 'quarry', 'market', 'forge'].includes(st.type)) continue;
    const want = st.built && st.hp > 0 ? Math.max(0, st.workersAssigned ?? 0) : 0;
    const bound = civs.filter((c) => c.facilityId === st.id);
    for (const c of bound.slice(want)) {
      c.facilityId = undefined;
      c.anchorOffset = undefined;
    }
    const kept = Math.min(bound.length, want);
    const need = want - kept;
    if (need <= 0) continue;
    const idle = civs.filter((c) => !c.facilityId && isAvailable(c)).slice(0, need);
    idle.forEach((c, i) => {
      const k = kept + i;
      c.facilityId = st.id;
      c.anchorOffset = { dx: (k % 3) * 0.8 - 0.8, dy: Math.floor(k / 3) * 0.8 - 0.4 };
      c.state = 'working';
    });
  }
  relocateFacilityCivilians(state);
}

export function autoStaffNewFacility(state: GameState, structureId: string): void {
  const target = state.structures.find((item) => item.id === structureId);
  if (!target || !target.built) return;
  if (!['farm', 'lumber', 'quarry', 'market', 'forge'].includes(target.type)) return;
  ensurePopulationState(state);
  const facilities = extractFacilityStates(state.structures);
  const total = state.civilianPopulation ?? GAME_BALANCE.startingPopulation;
  const used = facilities.filter((f) => f.id !== structureId && f.built).reduce((a, f) => a + f.workers, 0);
  const want = Math.min(
    (state.caravanStart
      ? CARAVAN_CREW_SIZE
      : GAME_BALANCE.startingWorkers)[target.type as 'farm' | 'market' | 'lumber' | 'quarry' | 'forge'] ?? 4,
    Math.max(0, total - used)
  );
  if (want <= 0) return;
  setFacilityWorkers(facilities, structureId, want, total, false);
  const f = facilities.find((item) => item.id === structureId);
  if (f) target.workersAssigned = f.workers;
  syncFacilityCivilians(state);
  state.ratesPerMin = computeRatesPerMin(state);
}

/** Hire a mercenary: spawns a player unit with the mercenary's stats. */
export function buildDefenseWork(state: GameState, id: DefenseId): { ok: boolean; reason?: string } {
  return buildDefense(state, id);
}

export function hireMercenaryUnit(state: GameState, id: MercId): { ok: boolean; reason?: string } {
  const res = hireMercenary(state, id, (cls, index) => spawnPlayerUnit(cls, state.unlockedTechs, index));
  if (res.ok) state.ratesPerMin = computeRatesPerMin(state);
  return res;
}

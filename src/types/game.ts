export type GamePhase = 'TITLE' | 'PLAYING' | 'PAUSED' | 'VICTORY' | 'DEFEAT';

export type ActiveView = 'CASTLE' | 'WORLD_MAP';

export type DifficultyLevel = 'normal' | 'hard';

export interface Resources {
  gold: number;
  stone: number;
  wood: number;
  iron: number;
  food: number;
}

export type ResourceKey = keyof Resources;

/** palisade: wooden fence of the outpost; stone: wall of the stone castle */
export type WallKind = 'palisade' | 'stone';

export interface WallSegment {
  id: string;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  kind: WallKind;
}

export type WorldResourceId =
  | 'wheat'
  | 'fish'
  | 'wood'
  | 'clay'
  | 'stone'
  | 'horse'
  | 'salt'
  | 'iron'
  | 'gold';

export type WorldBiomeId = 'sea' | 'plain' | 'forest' | 'hill' | 'mount' | 'desert';

export interface WorldProductionModifiers {
  food: number;
  wood: number;
  stone: number;
  iron: number;
  gold: number;
  cavalryGoldDiscount: number;
}

export interface WorldSummary {
  seed: number;
  luckGrade: string;
  betterPct: number;
  homeCol: number;
  homeRow: number;
  nearbyCounts: Partial<Record<WorldResourceId, number>>;
  missingKeys: WorldResourceId[];
  wealthScore: number;
  modifiers: WorldProductionModifiers;
}

export type SoldierType = 'spearman' | 'archer' | 'cavalry' | 'engineer';

export type BuildingType =
  | 'keep'
  | 'wall'
  | 'gate'
  | 'archer_tower'
  | 'mangonel'
  | 'oil_trap'
  | 'barracks'
  | 'quarry'
  | 'lumber'
  | 'farm'
  | 'forge'
  | 'market';

export interface CastleStructure {
  id: string;
  type: BuildingType;
  name: string;
  description: string;
  level: number;
  maxLevel: number;
  built: boolean;
  hp: number;
  maxHp: number;
  x: number; // Normalized 0..1000 castle canvas space
  y: number;
  width: number;
  height: number;
  range?: number;
  cooldown?: number;
  fireRate?: number;
  damage?: number;
  zone: 'wall' | 'tower' | 'courtyard' | 'gate' | 'keep';
  /** Build material of the keep: a wooden outpost until it is upgraded to level 2 */
  material?: 'wood' | 'stone';
  workersAssigned: number;
  lockedByPlayer?: boolean;
}

export type UnitFaction = 'player' | 'enemy';

export type EnemyUnitClass = 'raider' | 'shieldbearer' | 'battering_ram' | 'siege_archer';

export interface UnitEntity {
  id: string;
  faction: UnitFaction;
  unitClass: SoldierType | EnemyUnitClass;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  damage: number;
  speed: number;
  range: number;
  attackCooldown: number;
  attackInterval: number;
  morale: number;
  stamina: number;
  state: 'garrison' | 'patrol' | 'march' | 'attack' | 'repair' | 'sally' | 'retreat';
  targetId?: string;
  hitFlash: number;
  garrisonSlotId?: string;
  kingdomId?: string;
  /** Hired Arab mercenary type (paid in gold, no citizens needed). */
  merc?: import('../engine/mercenaries').MercId;
  baseSpeed?: number;
}

export interface ProjectileEntity {
  id: string;
  kind: 'arrow' | 'boulder' | 'oil_burst';
  faction: UnitFaction;
  startX: number;
  startY: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  progress: number;
  duration: number;
  arcHeight: number;
  damage: number;
  splashRadius: number;
}

export type ParticleKind =
  | 'dust'
  | 'spark'
  | 'blood'
  | 'splinter'
  | 'ring'
  | 'ember'
  | 'smoke'
  | 'arrow_shard';

export interface ParticleEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  z?: number;
  vz?: number;
  gravity?: number;
  drag?: number;
  life: number;
  maxLife: number;
  size: number;
  endSize?: number;
  color: string;
  kind?: ParticleKind;
  angle?: number;
  spin?: number;
}

export interface FloatingText {
  id: string;
  x: number;
  y: number;
  gx?: number;
  gy?: number;
  text: string;
  color: string;
  life: number;
}

export type LogisticsFacilityId =
  | 'quarry_1'
  | 'farm_1'
  | 'lumber_1'
  | 'market_1'
  | 'forge_1';

export type LogisticsCarrierKind =
  | 'stone_miner'
  | 'ox_cart'
  | 'wheelbarrow'
  | 'grain_porter'
  | 'timber_porter'
  | 'pack_mule'
  | 'spice_porter'
  | 'forge_runner';

export type LogisticsCarrierPhase =
  | 'to_source'
  | 'loading'
  | 'to_depot'
  | 'unloading';

export interface LogisticsCarrier {
  id: string;
  facilityId: LogisticsFacilityId;
  kind: LogisticsCarrierKind;
  resource: ResourceKey;
  phase: LogisticsCarrierPhase;
  progress: number;
  gx: number;
  gy: number;
  dx: number;
  dy: number;
  cargoAmount: number;
  woodReserved: number;
  ironReserved?: number;
  forgingImported?: boolean;
  blockedByGate: boolean;
}

export interface WorkshopInventory {
  craftedTools: number;
  forgedWeapons: number;
  toolsProducedTotal: number;
}

export type CivilianRole =
  | 'farmer'
  | 'miner'
  | 'lumberjack'
  | 'merchant'
  | 'villager'
  | 'smith';

export type CivilianState = 'working' | 'fleeing' | 'sheltered' | 'dead';

export interface CivilianEntity {
  id: string;
  role: CivilianRole;
  label: string;
  gx: number;
  gy: number;
  homeGx: number;
  homeGy: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  state: CivilianState;
  facilityId?: string;
  /** Offset from the facility's anchor, so the worker follows the building when it moves. */
  anchorOffset?: { dx: number; dy: number };
  outsideWalls: boolean;
  tunic: string;
  hat: string;
  headgear: 'cap' | 'turban' | 'straw_hat';
  tool?: 'pickaxe' | 'axe' | 'hammer' | 'scythe';
  cargo?: 'basket' | 'water_jar';
  hitFlash: number;
  panicSeed: number;
}

export interface BattlefieldCorpse {
  id: string;
  gx: number;
  gy: number;
  kind: 'enemy' | 'soldier' | 'civilian';
  tunic: string;
  facing: 1 | -1;
  life: number;
  maxLife: number;
  bloodPoolRadius: number;
}

export interface DestructionDebris {
  id: string;
  gx: number;
  gy: number;
  kind: 'rubble' | 'scorch' | 'timber_splinter';
  life: number;
  maxLife: number;
  scale: number;
}

export type GateEmergencyMode = 'auto' | 'open_for_evac' | 'sealed';

export type DiplomaticStance = 'war' | 'hostile' | 'neutral' | 'peace' | 'allied';

export type MilitaryTechId =
  | 'steel_arrows'
  | 'reinforced_masonry'
  | 'heavy_counterweight'
  | 'cavalry_shock';

export interface DiplomacyMessage {
  id: string;
  sender: 'player' | 'ruler' | 'system';
  text: string;
  timestampDay: number;
  stewardNote?: string;
  counterOffer?: {
    treatyType: 'peace' | 'trade' | 'alliance' | 'military_exchange';
    gold: number;
    food: number;
    resolved?: boolean;
  };
}

export interface Kingdom {
  id: string;
  name: string;
  rulerName: string;
  rulerTitle: string;
  portraitUrl: string;
  personality: string;
  specialty: string;
  scarcity: string;
  specialtyKey: ResourceKey;
  scarcityKey: ResourceKey;
  color: string;
  mapX: number; // 0..1000 world map coords
  mapY: number;
  worldCol?: number;
  worldRow?: number;
  worldNearby?: Partial<Record<WorldResourceId, number>>;
  militaryPower: number;
  relation: number; // -100..100
  stance: DiplomaticStance;
  treaties: {
    peace: boolean;
    trade: boolean;
    alliance: boolean;
    techShared: boolean;
  };
  techBonusId: MilitaryTechId;
  techBonusName: string;
  techBonusDesc: string;
  raidTimer: number;
  occupied?: boolean;
  occupiedAtDay?: number;
  garrisonAssigned?: number;
  chatHistory: DiplomacyMessage[];
  diplo?: import('../engine/diplomacy').DiploState;
}

export interface MapExpedition {
  id: string;
  kind:
    | 'trade_caravan'
    | 'envoy'
    | 'enemy_raid'
    | 'allied_reinforcement'
    | 'player_campaign';
  kingdomId: string;
  direction: 'outbound' | 'inbound';
  progress: number; // 0..1
  durationSec: number;
  label: string;
  payload?: {
    giveResource?: ResourceKey;
    giveAmount?: number;
    receiveResource?: ResourceKey;
    receiveAmount?: number;
    giftGold?: number;
    giftFood?: number;
    armyStrength?: number;
    campaignId?: string;
  };
}

export type CampaignPhase = 'marching' | 'engaging' | 'awaiting_decision' | 'returning';
export type CampaignTargetPriority = 'gate' | 'archers';
export type CampaignVictoryDecision = 'occupy' | 'loot';

export interface ActiveCampaign {
  id: string;
  kingdomId: string;
  phase: CampaignPhase;
  priority: CampaignTargetPriority;
  retreating: boolean;
  marchProgress: number; // 0..1
  marchDurationSec: number;
  troopsInitial: Record<SoldierType, number>;
  troopsAlive: Record<SoldierType, number>;
  enemyGateHp: number;
  enemyGateMaxHp: number;
  enemyArchersHp: number;
  enemyArchersMaxHp: number;
  enemyGarrisonHp: number;
  enemyGarrisonMaxHp: number;
  battleTickAccum: number;
  battleElapsedSec: number;
  battleLog: string[];
  lootCaptured: Resources;
  victoryDecision?: CampaignVictoryDecision;
  garrisonDetached?: Record<SoldierType, number>;
}

export interface CampaignBattleReport {
  id: string;
  kingdomId: string;
  kingdomName: string;
  outcome: 'victory' | 'retreat' | 'defeat';
  decision?: CampaignVictoryDecision;
  garrisonDetachedCount?: number;
  day: number;
  troopsSent: Record<SoldierType, number>;
  troopsSurvived: Record<SoldierType, number>;
  troopsLost: Record<SoldierType, number>;
  lootCaptured: Resources;
  carryCapacity: number;
  summary: string;
}

export type AIDoctrine = 'off' | 'balanced_defense' | 'total_war' | 'economic_boom' | 'adaptive';

export interface ChronicleEntry {
  id: string;
  day: number;
  category: 'combat' | 'economy' | 'diplomacy' | 'ai_steward';
  text: string;
}

export interface TrainingOrder {
  id: string;
  soldierType: SoldierType;
  remainingSec: number;
  totalSec: number;
}

export interface RoyalFamilyMember {
  id: string;
  name: string;
  title: string;
  role: string;
  age: number;
}

export interface CitizenFamily {
  id: string;
  surname: string;
  trade: string;
  members: number;
  adults: number;
  children: number;
  elders: number;
  assignedHouseIndex: number | null; // 1..builtHouses or null if unhoused
}

export interface HousingSummary {
  royalFamilyCount: number;
  commonerPopulation: number;
  totalPopulationWithRoyals: number;
  membersPerHouse: number;
  builtHouses: number;
  maxHouses: number;
  housesRequired: number;
  housingCapacity: number;
  housingDeficit: number;
  unhousedCitizens: number;
  occupancyPct: number;
  nextHouseThresholdPop: number;
  needsNewHouse: boolean;
}

export interface PopulationDynamicsReport {
  dailyBirthRate: number;
  dailyDeathRate: number;
  netDailyChange: number;
  growthFactors: {
    baseRate: number;
    nutritionFactor: number;
    housingFactor: number;
    moraleFactor: number;
    peaceActive: boolean;
    atCap: boolean;
  };
  mortalityFactors: {
    naturalDeaths: number;
    exposureDeaths: number;
    famineDeaths: number;
    siegeStressDeaths: number;
    wellSanitationFactor: number;
  };
  totalBirths: number;
  totalDeaths: number;
  lastDayBirths: number;
  lastDayDeaths: number;
}

export interface GameState {
  phase: GamePhase;
  seed: number;
  difficulty: DifficultyLevel;
  activeView: ActiveView;
  day: number;
  dayProgress: number; // 0..1 (10 seconds = 1 strategic day)
  score: number;
  resources: Resources;
  ratesPerMin: Resources;
  morale: number;
  desertionWarning?: boolean;
  /** Elapsed fraction toward the next soldier leaving while morale is critically low. */
  desertionProgress?: number;
  sallyActive: boolean;
  aiDoctrine: AIDoctrine;
  aiActionCooldown: number;
  structures: CastleStructure[];
  selectedStructureId: string | null;
  /** Player-chosen origins (top-left tile) for free-placeable buildings. */
  placements?: Record<string, { gx: number; gy: number }>;
  /** Walls the player drew: straight or diagonal lines of tiles between two grid points */
  wallSegments?: WallSegment[];
  /** True when the campaign began with a caravan (small outpost crews) */
  caravanStart?: boolean;
  units: UnitEntity[];
  projectiles: ProjectileEntity[];
  particles: ParticleEntity[];
  floatingTexts: FloatingText[];
  trainingQueue: TrainingOrder[];
  unlockedTechs: MilitaryTechId[];
  /** Researchable technology tree progress. */
  research?: { done: string[]; active: { id: string; remainingSec: number; totalSec: number } | null };
  /** Finite local deposits (stone/iron) and slowly regrowing forests. */
  reserves?: import('../engine/reserves').ReserveState;
  /** Stronghold-style mood: taxes, food variety, inn, church. */
  popularity?: import('../engine/civic').PopularityState;
  defenses?: import('../engine/defenses').DefenseId[];
  diploInbox?: import('../engine/diplomacy').DiploEvent[];
  worldWars?: import('../engine/diplomacy').WorldWar[];
  pitchCooldown?: number;
  /** Soldier assembly point (iso grid coordinates). */
  rallyPoint?: { gx: number; gy: number };
  kingdoms: Kingdom[];
  selectedKingdomId: string | null;
  expeditions: MapExpedition[];
  activeCampaign: ActiveCampaign | null;
  lastCampaignReport: CampaignBattleReport | null;
  kingdomRaidedAtDay?: Record<string, number>;
  chronicle: ChronicleEntry[];
  screenShake: number;
  hitstopTimer: number;
  wavesRepelled: number;
  treatiesSigned: number;
  caravansCompleted: number;
  facilityBuffers: Resources;
  logisticsCarriers: LogisticsCarrier[];
  logisticsDeliveriesCount: number;
  workshopInventory?: WorkshopInventory;
  civilians: CivilianEntity[];
  corpses: BattlefieldCorpse[];
  destructionDebris: DestructionDebris[];
  civilianCasualties: number;
  evacuationOrdered: boolean;
  gateEmergencyMode: GateEmergencyMode;
  civilianPopulation?: number;
  maxPopulation?: number;
  royalFamily?: RoyalFamilyMember[];
  citizenFamilies?: CitizenFamily[];
  builtHouses?: number;
  maxHouses?: number;
  populationGrowthAccum?: number;
  populationDeathAccum?: number;
  totalBirths?: number;
  totalDeaths?: number;
  lastDayBirths?: number;
  lastDayDeaths?: number;
  worldSummary?: WorldSummary;
  victoryReason?: string;
  defeatReason?: string;
}

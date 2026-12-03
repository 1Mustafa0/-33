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

export interface ParticleEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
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
  blockedByGate: boolean;
}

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
  sallyActive: boolean;
  aiDoctrine: AIDoctrine;
  aiActionCooldown: number;
  structures: CastleStructure[];
  selectedStructureId: string | null;
  units: UnitEntity[];
  projectiles: ProjectileEntity[];
  particles: ParticleEntity[];
  floatingTexts: FloatingText[];
  trainingQueue: TrainingOrder[];
  unlockedTechs: MilitaryTechId[];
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
  victoryReason?: string;
  defeatReason?: string;
}

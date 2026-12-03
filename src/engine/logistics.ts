import { GAME_BALANCE, type EconomicBuildingType } from '../config/balance';
import type {
  GameState,
  LogisticsCarrier,
  LogisticsCarrierKind,
  LogisticsFacilityId,
  ResourceKey,
  Resources,
} from '../types/game';
import { CITADEL_RING } from './isoGrid';

export interface GridPoint {
  gx: number;
  gy: number;
}

// Strict courtyard -> 2-tile gate (30.5, 25.0) -> outside lanes (zero wall or building overlap)
export const QUARRY_PATH_OUT: GridPoint[] = [
  { gx: 23.5, gy: 26.6 }, // North loading edge of storage_yard (22..24, 27..28)
  { gx: 26.4, gy: 26.5 }, // Open courtyard plaza intersection (26,26)
  { gx: 26.4, gy: 25.2 }, // Royal Avenue junction
  { gx: 28.8, gy: 25.0 }, // Gate interior approach
  { gx: 30.5, gy: 25.0 }, // Center of 2-tile Gatehouse
  { gx: 31.5, gy: 25.0 }, // East outer perimeter lane (gx=31, clear of farm 32..33)
  { gx: 31.5, gy: 17.4 }, // North-east clear lane past wall corner
  { gx: 24.8, gy: 17.3 }, // Quarry south loading apron (quarry 23..25, 14..16)
];
export const QUARRY_PATH_BACK: GridPoint[] = [...QUARRY_PATH_OUT].reverse();

export const FARM_PATH_TO_STORAGE: GridPoint[] = [
  { gx: 31.8, gy: 20.5 }, // Farm west granary loading apron (farm 32..33, 19..21)
  { gx: 31.5, gy: 24.6 }, // East outer road join
  { gx: 30.5, gy: 24.7 }, // Through Gatehouse
  { gx: 27.6, gy: 25.1 }, // Royal Avenue
  { gx: 26.4, gy: 25.3 }, // Royal Avenue / Plaza corner
  { gx: 26.4, gy: 26.5 }, // Courtyard intersection (26,26)
  { gx: 24.4, gy: 26.7 }, // Storage yard grain sacks bay
];

export const LUMBER_PATH_TO_STORAGE: GridPoint[] = [
  { gx: 17.2, gy: 25.5 }, // Lumber camp east loading trail (lumber 14..16, 23..25)
  { gx: 17.2, gy: 31.4 }, // South-west outer forest corner
  { gx: 31.4, gy: 31.4 }, // South perimeter lane (gy=31, clear of market 32..33)
  { gx: 31.4, gy: 25.3 }, // Gate outer approach
  { gx: 30.5, gy: 25.2 }, // Through Gatehouse
  { gx: 26.4, gy: 25.4 }, // Royal Avenue / Plaza corner
  { gx: 26.4, gy: 26.5 }, // Courtyard intersection (26,26)
  { gx: 23.6, gy: 26.7 }, // Timber stack at storage yard
];

export const MARKET_PATH_TO_PLAZA: GridPoint[] = [
  { gx: 24.5, gy: 31.6 }, // Caravan bazaar north loading carpet (market 23..25, 32..33)
  { gx: 31.4, gy: 31.4 }, // Outer south-east trail
  { gx: 31.4, gy: 25.1 }, // Gate exterior
  { gx: 30.5, gy: 25.0 }, // Through Gatehouse
  { gx: 26.6, gy: 25.1 }, // Royal Avenue
  { gx: 26.1, gy: 24.8 }, // Keep east grand steps treasury exchange
];

export const FORGE_TO_FURNACE_PATH: GridPoint[] = [
  { gx: 21.8, gy: 27.2 }, // Storage yard west fuel stack across gx=21 lane
  { gx: 21.1, gy: 27.0 }, // Forge east hearth & anvil bay (forge 19..20, 26..27)
];
export const FORGE_TO_DEPOT_PATH: GridPoint[] = [...FORGE_TO_FURNACE_PATH].reverse();

export function samplePolyline(
  pts: GridPoint[],
  t: number
): { gx: number; gy: number; dx: number; dy: number } {
  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1].gx - pts[i].gx, pts[i + 1].gy - pts[i].gy);
    segLengths.push(len);
    total += len;
  }
  let target = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < segLengths.length; i++) {
    const len = segLengths[i];
    if (target <= len || i === segLengths.length - 1) {
      const localT = len > 0 ? target / len : 0;
      return {
        gx: pts[i].gx + (pts[i + 1].gx - pts[i].gx) * localT,
        gy: pts[i].gy + (pts[i + 1].gy - pts[i].gy) * localT,
        dx: pts[i + 1].gx - pts[i].gx,
        dy: pts[i + 1].gy - pts[i].gy,
      };
    }
    target -= len;
  }
  const last = pts[pts.length - 1];
  return { gx: last.gx, gy: last.gy, dx: 0, dy: 1 };
}

interface CarrierSpec {
  id: string;
  facilityId: LogisticsFacilityId;
  buildingType: EconomicBuildingType;
  kind: LogisticsCarrierKind;
  resource: ResourceKey;
  minWorkers: number;
  toSourcePath: GridPoint[];
  toDepotPath: GridPoint[];
  toSourceSec: number;
  loadingSec: number;
  toDepotSec: number;
  unloadingSec: number;
  externalGate: boolean;
  deliveryTextLabel: string;
  deliveryColor: string;
}

const CARRIER_SPECS: CarrierSpec[] = [
  {
    id: 'carrier_quarry_miner',
    facilityId: 'quarry_1',
    buildingType: 'quarry',
    kind: 'stone_miner',
    resource: 'stone',
    minWorkers: 1,
    toSourcePath: QUARRY_PATH_OUT,
    toDepotPath: QUARRY_PATH_BACK,
    toSourceSec: 5.5,
    loadingSec: 2.2,
    toDepotSec: 6.0,
    unloadingSec: 0.9,
    externalGate: true,
    deliveryTextLabel: 'حجر',
    deliveryColor: '#E7E5E4',
  },
  {
    id: 'carrier_quarry_ox',
    facilityId: 'quarry_1',
    buildingType: 'quarry',
    kind: 'ox_cart',
    resource: 'stone',
    minWorkers: 1,
    toSourcePath: QUARRY_PATH_OUT,
    toDepotPath: QUARRY_PATH_BACK,
    toSourceSec: 6.5,
    loadingSec: 1.6,
    toDepotSec: 7.5,
    unloadingSec: 0.8,
    externalGate: true,
    deliveryTextLabel: 'حجر',
    deliveryColor: '#E7E5E4',
  },
  {
    id: 'carrier_farm_barrow',
    facilityId: 'farm_1',
    buildingType: 'farm',
    kind: 'wheelbarrow',
    resource: 'food',
    minWorkers: 1,
    toSourcePath: [...FARM_PATH_TO_STORAGE].reverse(),
    toDepotPath: FARM_PATH_TO_STORAGE,
    toSourceSec: 4.5,
    loadingSec: 1.0,
    toDepotSec: 5.2,
    unloadingSec: 0.7,
    externalGate: true,
    deliveryTextLabel: 'مؤن',
    deliveryColor: '#6EE7B7',
  },
  {
    id: 'carrier_farm_porter',
    facilityId: 'farm_1',
    buildingType: 'farm',
    kind: 'grain_porter',
    resource: 'food',
    minWorkers: 8,
    toSourcePath: [...FARM_PATH_TO_STORAGE].reverse(),
    toDepotPath: FARM_PATH_TO_STORAGE,
    toSourceSec: 4.2,
    loadingSec: 0.9,
    toDepotSec: 4.8,
    unloadingSec: 0.6,
    externalGate: true,
    deliveryTextLabel: 'مؤن',
    deliveryColor: '#6EE7B7',
  },
  {
    id: 'carrier_lumber_porter',
    facilityId: 'lumber_1',
    buildingType: 'lumber',
    kind: 'timber_porter',
    resource: 'wood',
    minWorkers: 1,
    toSourcePath: [...LUMBER_PATH_TO_STORAGE].reverse(),
    toDepotPath: LUMBER_PATH_TO_STORAGE,
    toSourceSec: 5.5,
    loadingSec: 1.1,
    toDepotSec: 6.2,
    unloadingSec: 0.6,
    externalGate: true,
    deliveryTextLabel: 'خشب',
    deliveryColor: '#A3B18A',
  },
  {
    id: 'carrier_market_mule',
    facilityId: 'market_1',
    buildingType: 'market',
    kind: 'pack_mule',
    resource: 'gold',
    minWorkers: 1,
    toSourcePath: [...MARKET_PATH_TO_PLAZA].reverse(),
    toDepotPath: MARKET_PATH_TO_PLAZA,
    toSourceSec: 5.0,
    loadingSec: 1.1,
    toDepotSec: 5.8,
    unloadingSec: 0.7,
    externalGate: true,
    deliveryTextLabel: 'ذهب',
    deliveryColor: '#FBBF24',
  },
  {
    id: 'carrier_market_porter',
    facilityId: 'market_1',
    buildingType: 'market',
    kind: 'spice_porter',
    resource: 'gold',
    minWorkers: 8,
    toSourcePath: [...MARKET_PATH_TO_PLAZA].reverse(),
    toDepotPath: MARKET_PATH_TO_PLAZA,
    toSourceSec: 4.5,
    loadingSec: 0.9,
    toDepotSec: 5.2,
    unloadingSec: 0.6,
    externalGate: true,
    deliveryTextLabel: 'ذهب',
    deliveryColor: '#FBBF24',
  },
  {
    id: 'carrier_forge_runner',
    facilityId: 'forge_1',
    buildingType: 'forge',
    kind: 'forge_runner',
    resource: 'iron',
    minWorkers: 1,
    toSourcePath: FORGE_TO_FURNACE_PATH,
    toDepotPath: FORGE_TO_DEPOT_PATH,
    toSourceSec: 1.6,
    loadingSec: 1.4,
    toDepotSec: 1.8,
    unloadingSec: 0.5,
    externalGate: false,
    deliveryTextLabel: 'حديد',
    deliveryColor: '#CBD5E1',
  },
];

function specMap(): Map<string, CarrierSpec> {
  const m = new Map<string, CarrierSpec>();
  for (const spec of CARRIER_SPECS) m.set(spec.id, spec);
  return m;
}
const SPEC_BY_ID = specMap();

function makeCarrierFromSpec(
  spec: CarrierSpec,
  phase: LogisticsCarrier['phase'],
  progress: number,
  cargoAmount: number
): LogisticsCarrier {
  const path =
    phase === 'to_source' || phase === 'loading' ? spec.toSourcePath : spec.toDepotPath;
  const sampleT = phase === 'loading' ? 1 : phase === 'unloading' ? 1 : progress;
  const pt = samplePolyline(path, sampleT);
  return {
    id: spec.id,
    facilityId: spec.facilityId,
    kind: spec.kind,
    resource: spec.resource,
    phase,
    progress,
    gx: pt.gx,
    gy: pt.gy,
    dx: pt.dx,
    dy: pt.dy,
    cargoAmount,
    woodReserved: 0,
    blockedByGate: false,
  };
}

export function createInitialLogisticsState(): {
  facilityBuffers: Resources;
  logisticsCarriers: LogisticsCarrier[];
  logisticsDeliveriesCount: number;
} {
  // Staggered initial carriers already hauling their first morning batch along the roads;
  // stockpiles start exact and ONLY rise when each carrier physically arrives at the castle!
  const carriers: LogisticsCarrier[] = [
    makeCarrierFromSpec(SPEC_BY_ID.get('carrier_quarry_miner')!, 'to_source', 0.35, 0),
    makeCarrierFromSpec(SPEC_BY_ID.get('carrier_quarry_ox')!, 'to_depot', 0.45, 2.2),
    makeCarrierFromSpec(SPEC_BY_ID.get('carrier_farm_barrow')!, 'to_depot', 0.52, 18),
    makeCarrierFromSpec(SPEC_BY_ID.get('carrier_farm_porter')!, 'to_source', 0.45, 0),
    makeCarrierFromSpec(SPEC_BY_ID.get('carrier_lumber_porter')!, 'to_depot', 0.48, 5.5),
    makeCarrierFromSpec(SPEC_BY_ID.get('carrier_market_mule')!, 'to_depot', 0.44, 11),
    makeCarrierFromSpec(SPEC_BY_ID.get('carrier_market_porter')!, 'to_source', 0.5, 0),
  ];

  return {
    facilityBuffers: { food: 6, stone: 1, wood: 2, iron: 0, gold: 4 },
    logisticsCarriers: carriers,
    logisticsDeliveriesCount: 0,
  };
}

export function ensureLogisticsState(state: GameState): void {
  if (!state.facilityBuffers) {
    state.facilityBuffers = { food: 0, stone: 0, wood: 0, iron: 0, gold: 0 };
  }
  if (!Array.isArray(state.logisticsCarriers)) {
    state.logisticsCarriers = createInitialLogisticsState().logisticsCarriers;
  }
  if (typeof state.logisticsDeliveriesCount !== 'number') {
    state.logisticsDeliveriesCount = 0;
  }
}

export function getTotalLogisticsInTransit(state: GameState): Resources {
  ensureLogisticsState(state);
  const totals: Resources = {
    food: state.facilityBuffers.food,
    stone: state.facilityBuffers.stone,
    wood: state.facilityBuffers.wood,
    iron: state.facilityBuffers.iron,
    gold: state.facilityBuffers.gold,
  };
  for (const c of state.logisticsCarriers) {
    totals[c.resource] += c.cargoAmount;
    if (c.woodReserved > 0) {
      totals.iron += c.woodReserved;
    }
  }
  return totals;
}

const GATE_WALL_X = CITADEL_RING.gateX + 0.5; // 30.5

function wouldCrossClosedGate(
  curGx: number,
  nextGx: number,
  hasActiveSiege: boolean
): boolean {
  if (!hasActiveSiege) return false;
  // Moving outside -> inside across the gate
  if (curGx >= GATE_WALL_X + 0.65 && nextGx < GATE_WALL_X + 0.65) return true;
  // Moving inside -> outside across the gate
  if (curGx <= GATE_WALL_X - 0.8 && nextGx > GATE_WALL_X - 0.8) return true;
  return false;
}

export function stepCastleLogistics(state: GameState, dt: number): void {
  ensureLogisticsState(state);

  const hasActiveSiege = state.units.some((u) => u.faction === 'enemy' && u.hp > 0);

  const getFacility = (id: LogisticsFacilityId) =>
    state.structures.find((s) => s.id === id);

  // 1. Accumulate raw facility output at source buildings (NEVER added directly to stockpiles)
  for (const fid of ['farm_1', 'quarry_1', 'lumber_1', 'market_1'] as const) {
    const f = getFacility(fid);
    if (!f || !f.built || f.hp <= 0 || f.workersAssigned <= 0) continue;
    const rule = GAME_BALANCE.productionPerWorkerPerDay[f.type as EconomicBuildingType];
    if (!rule) continue;
    const perSec = (f.workersAssigned * rule.amount) / GAME_BALANCE.dayDurationSec;
    const cap = Math.max(120, f.workersAssigned * rule.amount * 3);
    state.facilityBuffers[rule.resource] = Math.min(
      cap,
      state.facilityBuffers[rule.resource] + perSec * dt
    );
  }

  // 2. Sync active carrier roster based on workers assigned
  for (const spec of CARRIER_SPECS) {
    const f = getFacility(spec.facilityId);
    const workers = f && f.built && f.hp > 0 ? f.workersAssigned : 0;
    const shouldBeActive = workers >= spec.minWorkers;
    const existingIdx = state.logisticsCarriers.findIndex((c) => c.id === spec.id);

    if (shouldBeActive && existingIdx === -1) {
      state.logisticsCarriers.push(makeCarrierFromSpec(spec, 'to_source', 0, 0));
    } else if (!shouldBeActive && existingIdx !== -1) {
      const existing = state.logisticsCarriers[existingIdx];
      // Let carrier finish if it already holds cargo or reserved fuel; remove once empty
      if (existing.cargoAmount <= 0.01 && existing.woodReserved <= 0.01) {
        state.logisticsCarriers.splice(existingIdx, 1);
      }
    }
  }

  // 3. Advance every carrier along its route & credit stockpiles ONLY upon depot arrival
  for (let i = state.logisticsCarriers.length - 1; i >= 0; i--) {
    const carrier = state.logisticsCarriers[i];
    const spec = SPEC_BY_ID.get(carrier.id);
    if (!spec) continue;

    const f = getFacility(spec.facilityId);
    const workers = f && f.built && f.hp > 0 ? f.workersAssigned : 0;
    carrier.blockedByGate = false;

    if (carrier.phase === 'to_source') {
      // Forge runner reserves 1 wood per 1 iron before walking from storage to furnace
      if (carrier.kind === 'forge_runner' && carrier.progress === 0 && carrier.woodReserved <= 0) {
        if (workers <= 0) continue;
        const desiredBatch = Number(
          Math.max(0.5, (workers * 1) / GAME_BALANCE.dayDurationSec * 4.8).toFixed(2)
        );
        if (state.resources.wood < 0.5) {
          // Wait at storage depot until timber carrier delivers wood
          const pt = samplePolyline(spec.toSourcePath, 0);
          carrier.gx = pt.gx;
          carrier.gy = pt.gy;
          carrier.dx = pt.dx;
          carrier.dy = pt.dy;
          continue;
        }
        const woodTaken = Math.min(state.resources.wood, desiredBatch);
        state.resources.wood = Math.max(0, state.resources.wood - woodTaken);
        carrier.woodReserved = woodTaken;
      }

      const nextProg = Math.min(1, carrier.progress + dt / spec.toSourceSec);
      const nextPt = samplePolyline(spec.toSourcePath, nextProg);
      if (spec.externalGate && wouldCrossClosedGate(carrier.gx, nextPt.gx, hasActiveSiege)) {
        carrier.blockedByGate = true;
        continue;
      }

      carrier.progress = nextProg;
      carrier.gx = nextPt.gx;
      carrier.gy = nextPt.gy;
      carrier.dx = nextPt.dx;
      carrier.dy = nextPt.dy;

      if (carrier.progress >= 1) {
        carrier.phase = 'loading';
        carrier.progress = 0;
      }
    } else if (carrier.phase === 'loading') {
      carrier.progress = Math.min(1, carrier.progress + dt / spec.loadingSec);
      const pt = samplePolyline(spec.toSourcePath, 1);
      carrier.gx = pt.gx;
      carrier.gy = pt.gy;
      carrier.dx = pt.dx;
      carrier.dy = pt.dy;

      if (carrier.progress >= 1) {
        if (carrier.kind === 'forge_runner') {
          carrier.cargoAmount = carrier.woodReserved;
          carrier.woodReserved = 0;
          carrier.phase = 'to_depot';
          carrier.progress = 0;
        } else {
          const available = state.facilityBuffers[carrier.resource];
          if (available >= 0.25) {
            const loaded = Number(available.toFixed(2));
            state.facilityBuffers[carrier.resource] = Math.max(
              0,
              available - loaded
            );
            carrier.cargoAmount = loaded;
            carrier.phase = 'to_depot';
            carrier.progress = 0;
          } else if (workers <= 0) {
            // No workers and nothing left to carry; stays empty
            carrier.cargoAmount = 0;
          }
        }
      }
    } else if (carrier.phase === 'to_depot') {
      const nextProg = Math.min(1, carrier.progress + dt / spec.toDepotSec);
      const nextPt = samplePolyline(spec.toDepotPath, nextProg);
      if (spec.externalGate && wouldCrossClosedGate(carrier.gx, nextPt.gx, hasActiveSiege)) {
        carrier.blockedByGate = true;
        continue;
      }

      carrier.progress = nextProg;
      carrier.gx = nextPt.gx;
      carrier.gy = nextPt.gy;
      carrier.dx = nextPt.dx;
      carrier.dy = nextPt.dy;

      if (carrier.progress >= 1) {
        // EXACT MOMENT OF ARRIVAL AT CASTLE DEPOT / KEEP STEPS:
        // Only here does the stockpile increase!
        if (carrier.cargoAmount > 0) {
          const delivered = carrier.cargoAmount;
          state.resources[carrier.resource] += delivered;
          state.logisticsDeliveriesCount += 1;

          const displayAmt =
            delivered >= 10
              ? Math.round(delivered)
              : Number(delivered.toFixed(1));
          if (displayAmt > 0) {
            state.floatingTexts.push({
              id: `dlv_${state.logisticsDeliveriesCount}_${carrier.id}`,
              x: 500,
              y: 340,
              gx: nextPt.gx,
              gy: nextPt.gy,
              text: `+${displayAmt} ${spec.deliveryTextLabel}`,
              color: spec.deliveryColor,
              life: 1.35,
            });
          }
          carrier.cargoAmount = 0;
        }
        carrier.phase = 'unloading';
        carrier.progress = 0;
      }
    } else if (carrier.phase === 'unloading') {
      carrier.progress = Math.min(1, carrier.progress + dt / spec.unloadingSec);
      const pt = samplePolyline(spec.toDepotPath, 1);
      carrier.gx = pt.gx;
      carrier.gy = pt.gy;
      carrier.dx = pt.dx;
      carrier.dy = pt.dy;

      if (carrier.progress >= 1) {
        if (workers >= spec.minWorkers) {
          carrier.phase = 'to_source';
          carrier.progress = 0;
        } else {
          state.logisticsCarriers.splice(i, 1);
        }
      }
    }
  }
}

import { GAME_BALANCE, type EconomicBuildingType } from '../config/balance';
import { computeFacilityRoute } from './facilityRoutes';
import { getProductionModifiers } from './tech';
import { consumeReserve } from './reserves';
import type {
  GameState,
  LogisticsCarrier,
  LogisticsCarrierKind,
  LogisticsFacilityId,
  ResourceKey,
  Resources,
  WorkshopInventory,
} from '../types/game';
import { CITADEL_RING } from './isoGrid';
import { getFacilityOutputMultiplier } from './economy';

export interface GridPoint {
  gx: number;
  gy: number;
}

// Strict courtyard -> 2-tile gate (34.5, 25.0) -> outside lanes (zero wall or building overlap)
export const QUARRY_PATH_OUT: GridPoint[] = [
  { gx: 31.0, gy: 27.6 }, // Storage apron (stone bay)
  { gx: 31.0, gy: 26.0 }, // Lane to Royal Avenue
  { gx: 32.5, gy: 25.2 }, // Royal Avenue
  { gx: 34.5, gy: 25.0 }, // Gatehouse passage
  { gx: 35.5, gy: 24.6 }, // Outer gate road
  { gx: 35.5, gy: 12.5 }, // North track along mountain foot
  { gx: 37.5, gy: 12.6 }, // Quarry spur
  { gx: 38.0, gy: 12.4 }, // Quarry loading apron
]
export const QUARRY_PATH_BACK: GridPoint[] = [...QUARRY_PATH_OUT].reverse();

export const FARM_PATH_TO_STORAGE: GridPoint[] = [
  { gx: 37.5, gy: 22.5 }, // Farm granary apron
  { gx: 35.6, gy: 22.5 }, // Farm spur
  { gx: 35.6, gy: 24.4 }, // Outer gate road
  { gx: 34.5, gy: 24.8 }, // Gatehouse passage
  { gx: 33.0, gy: 25.0 }, // Royal Avenue
  { gx: 31.2, gy: 25.9 }, // Storage lane
  { gx: 31.6, gy: 27.6 }, // Grain bay
]

export const LUMBER_PATH_TO_STORAGE: GridPoint[] = [
  { gx: 37.0, gy: 32.5 }, // Lumber camp apron
  { gx: 35.5, gy: 32.5 }, // Lumber spur
  { gx: 35.5, gy: 25.5 }, // Outer gate road
  { gx: 34.5, gy: 25.2 }, // Gatehouse passage
  { gx: 33.0, gy: 25.0 }, // Royal Avenue
  { gx: 31.0, gy: 26.0 }, // Storage lane
  { gx: 32.2, gy: 27.6 }, // Timber stack
]

export const MARKET_PATH_TO_PLAZA: GridPoint[] = [
  { gx: 38.0, gy: 26.5 }, // Bazaar frontage
  { gx: 35.6, gy: 26.2 }, // Market spur
  { gx: 35.5, gy: 25.3 }, // Outer gate road
  { gx: 34.5, gy: 25.0 }, // Gatehouse passage
  { gx: 28.0, gy: 25.0 }, // Royal Avenue
  { gx: 26.6, gy: 25.0 }, // Plaza
  { gx: 26.1, gy: 24.8 }, // Keep east steps
]

export const FORGE_TO_FURNACE_PATH: GridPoint[] = [
  { gx: 29.7, gy: 29.3 }, // Storage fuel stack
  { gx: 29.2, gy: 29.9 }, // Forge hearth bay
]
export const FORGE_TO_DEPOT_PATH: GridPoint[] = [...FORGE_TO_FURNACE_PATH].reverse();

const POLYLINE_CACHE = new WeakMap<
  GridPoint[],
  { segLengths: number[]; total: number }
>();

function getPolylineMetrics(pts: GridPoint[]) {
  let cached = POLYLINE_CACHE.get(pts);
  if (!cached) {
    const segLengths: number[] = new Array(Math.max(0, pts.length - 1));
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = Math.hypot(pts[i + 1].gx - pts[i].gx, pts[i + 1].gy - pts[i].gy);
      segLengths[i] = len;
      total += len;
    }
    cached = { segLengths, total };
    POLYLINE_CACHE.set(pts, cached);
  }
  return cached;
}

export function samplePolyline(
  pts: GridPoint[],
  t: number
): { gx: number; gy: number; dx: number; dy: number } {
  if (pts.length === 0) return { gx: 0, gy: 0, dx: 0, dy: 1 };
  if (pts.length === 1) return { gx: pts[0].gx, gy: pts[0].gy, dx: 0, dy: 1 };
  const { segLengths, total } = getPolylineMetrics(pts);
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

export function samplePolylineReversed(
  pts: GridPoint[],
  t: number
): { gx: number; gy: number; dx: number; dy: number } {
  const n = pts.length;
  if (n === 0) return { gx: 0, gy: 0, dx: 0, dy: 1 };
  if (n === 1) return { gx: pts[0].gx, gy: pts[0].gy, dx: 0, dy: 1 };
  const { segLengths, total } = getPolylineMetrics(pts);
  let target = Math.max(0, Math.min(1, t)) * total;
  for (let i = segLengths.length - 1; i >= 0; i--) {
    const len = segLengths[i];
    if (target <= len || i === 0) {
      const localT = len > 0 ? target / len : 0;
      const from = pts[i + 1];
      const to = pts[i];
      return {
        gx: from.gx + (to.gx - from.gx) * localT,
        gy: from.gy + (to.gy - from.gy) * localT,
        dx: to.gx - from.gx,
        dy: to.gy - from.gy,
      };
    }
    target -= len;
  }
  const first = pts[0];
  return { gx: first.gx, gy: first.gy, dx: 0, dy: 1 };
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
  workshopInventory: WorkshopInventory;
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
    workshopInventory: {
      craftedTools: 14,
      forgedWeapons: 10,
      toolsProducedTotal: 14,
    },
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
  if (!state.workshopInventory) {
    state.workshopInventory = {
      craftedTools: 14,
      forgedWeapons: 10,
      toolsProducedTotal: 14,
    };
  }
}

export interface StorageBaySummary {
  resourceKey: ResourceKey;
  bayNameAr: string;
  storageMethodAr: string;
  sourceBuildingId: LogisticsFacilityId;
  inDepot: number;
  inTransit: number;
  capacity: number;
  fillPct: number;
  statusLabelAr: 'ممتلئ' | 'وفرة' | 'متوازن' | 'شحيح' | 'فارغ';
}

export interface DetailedCarrierRouteSummary {
  id: string;
  facilityId: LogisticsFacilityId;
  resourceKey: ResourceKey;
  routeNameAr: string;
  unitLabelAr: string;
  phaseLabelAr: string;
  cargoAmount: number;
  active: boolean;
  blocked: boolean;
}

export interface WarehouseInventorySummary {
  craftedTools: number;
  forgedWeapons: number;
  ironIngots: number;
  toolsProducedTotal: number;
  activeCartsCount: number;
  reserveCartsCount: number;
  totalCartsCount: number;
  keepLevel: number;
  storageBays: StorageBaySummary[];
  detailedRoutes: DetailedCarrierRouteSummary[];
  cartRoster: Array<{
    id: string;
    label: string;
    cargoLabel: string;
    active: boolean;
    blocked: boolean;
  }>;
}

export function getWarehouseInventorySummary(state: GameState): WarehouseInventorySummary {
  ensureLogisticsState(state);
  const inv = state.workshopInventory!;
  const carriers = state.logisticsCarriers ?? [];
  const keepLevel = Math.max(
    1,
    state.structures.find((s) => s.type === 'keep' || s.id === 'keep_main')?.level ?? 1
  );
  const inTransitTotals = getTotalLogisticsInTransit(state);

  const baySpecs: Array<{
    resourceKey: ResourceKey;
    bayNameAr: string;
    storageMethodAr: string;
    sourceBuildingId: LogisticsFacilityId;
    baseCap: number;
    stepCap: number;
  }> = [
    {
      resourceKey: 'food',
      bayNameAr: 'صومعة الغلال المسقوفة',
      storageMethodAr: 'سقف قرميد معزول يحمي القمح والمؤن من الرطوبة',
      sourceBuildingId: 'farm_1',
      baseCap: 600,
      stepCap: 250,
    },
    {
      resourceKey: 'stone',
      bayNameAr: 'ساحة الأحجار والرافعة',
      storageMethodAr: 'رصيف حجري مقوى برافعة خشبية لصف الكتل',
      sourceBuildingId: 'quarry_1',
      baseCap: 500,
      stepCap: 250,
    },
    {
      resourceKey: 'wood',
      bayNameAr: 'منصة الأخشاب والعوارض',
      storageMethodAr: 'عوارض تهوية سفلية لمنع الرطوبة والتعفن',
      sourceBuildingId: 'lumber_1',
      baseCap: 500,
      stepCap: 250,
    },
    {
      resourceKey: 'iron',
      bayNameAr: 'مظلة الحديد والترسانة',
      storageMethodAr: 'رفوف جافة مسقوفة لحفظ السبائك والأدوات والعتاد',
      sourceBuildingId: 'forge_1',
      baseCap: 200,
      stepCap: 100,
    },
    {
      resourceKey: 'gold',
      bayNameAr: 'خزينة الذهب والمقايضة',
      storageMethodAr: 'صناديق بلوط مصفحة بالحديد لحفظ العملات والسبائك',
      sourceBuildingId: 'market_1',
      baseCap: 600,
      stepCap: 250,
    },
  ];

  const storageBays: StorageBaySummary[] = baySpecs.map((spec) => {
    const inDepot = Math.floor(Math.max(0, state.resources[spec.resourceKey]));
    const inTransit = Math.max(0, Math.round(inTransitTotals[spec.resourceKey]));
    const capacity = spec.baseCap + (keepLevel - 1) * spec.stepCap;
    const fillPct = Math.min(100, Math.round((inDepot / Math.max(1, capacity)) * 100));
    let statusLabelAr: StorageBaySummary['statusLabelAr'] = 'متوازن';
    if (inDepot < 1) statusLabelAr = 'فارغ';
    else if (fillPct >= 90) statusLabelAr = 'ممتلئ';
    else if (fillPct >= 60) statusLabelAr = 'وفرة';
    else if (fillPct < 25) statusLabelAr = 'شحيح';

    return {
      resourceKey: spec.resourceKey,
      bayNameAr: spec.bayNameAr,
      storageMethodAr: spec.storageMethodAr,
      sourceBuildingId: spec.sourceBuildingId,
      inDepot,
      inTransit,
      capacity,
      fillPct,
      statusLabelAr,
    };
  });

  const routeConfigs: Array<{
    id: string;
    facilityId: LogisticsFacilityId;
    resourceKey: ResourceKey;
    routeNameAr: string;
    unitLabelAr: string;
  }> = [
    {
      id: 'carrier_farm_barrow',
      facilityId: 'farm_1',
      resourceKey: 'food',
      routeNameAr: 'المزرعة ← صومعة الغلال',
      unitLabelAr: 'عربة مؤن',
    },
    {
      id: 'carrier_quarry_ox',
      facilityId: 'quarry_1',
      resourceKey: 'stone',
      routeNameAr: 'المحجر ← ساحة الأحجار',
      unitLabelAr: 'عربة ثيران',
    },
    {
      id: 'carrier_lumber_porter',
      facilityId: 'lumber_1',
      resourceKey: 'wood',
      routeNameAr: 'الغابة ← منصة الأخشاب',
      unitLabelAr: 'حمّال أخشاب',
    },
    {
      id: 'carrier_forge_runner',
      facilityId: 'forge_1',
      resourceKey: 'iron',
      routeNameAr: 'المسبك ← مظلة الترسانة',
      unitLabelAr: 'عربة حدادة',
    },
    {
      id: 'carrier_market_mule',
      facilityId: 'market_1',
      resourceKey: 'gold',
      routeNameAr: 'سوق القوافل ← الخزينة',
      unitLabelAr: 'بغل قافلة',
    },
  ];

  const detailedRoutes: DetailedCarrierRouteSummary[] = routeConfigs.map((cfg) => {
    const carrier = carriers.find((c) => c.id === cfg.id);
    const facility = state.structures.find((s) => s.id === cfg.facilityId);
    const hasWorkers = Boolean(facility && facility.built && facility.hp > 0 && facility.workersAssigned > 0);
    let phaseLabelAr = hasWorkers ? 'جاهز للانطلاق' : 'بانتظار عمال';
    if (carrier) {
      if (carrier.blockedByGate) phaseLabelAr = 'متوقف عند البوابة';
      else if (carrier.phase === 'to_source') phaseLabelAr = 'متجه للمصدر';
      else if (carrier.phase === 'loading') phaseLabelAr = 'تحميل بالموقع';
      else if (carrier.phase === 'to_depot') phaseLabelAr = 'قيد النقل للمخزن';
      else phaseLabelAr = 'تفريغ بالخزن';
    }
    return {
      id: cfg.id,
      facilityId: cfg.facilityId,
      resourceKey: cfg.resourceKey,
      routeNameAr: cfg.routeNameAr,
      unitLabelAr: cfg.unitLabelAr,
      phaseLabelAr,
      cargoAmount: carrier ? Number(carrier.cargoAmount.toFixed(1)) : 0,
      active: Boolean(carrier),
      blocked: Boolean(carrier?.blockedByGate),
    };
  });

  const cartConfigs: Array<{ id: string; label: string; cargoLabel: string }> = [
    { id: 'carrier_forge_runner', label: 'عربة المسبك والأدوات', cargoLabel: 'سبائك حديد وأدوات' },
    { id: 'carrier_farm_barrow', label: 'عربة المؤن والحبوب', cargoLabel: 'أكياس قمح ومؤن' },
    { id: 'carrier_quarry_ox', label: 'عربة الثيران للمحجر', cargoLabel: 'كتل حجرية' },
  ];

  const cartRoster = cartConfigs.map((cfg) => {
    const carrier = carriers.find((c) => c.id === cfg.id);
    return {
      id: cfg.id,
      label: cfg.label,
      cargoLabel: cfg.cargoLabel,
      active: Boolean(carrier),
      blocked: Boolean(carrier?.blockedByGate),
    };
  });

  const activeCartsCount = cartRoster.filter((c) => c.active).length;
  const totalCartsCount = 5; // 3 core haulers + 2 staged spare handcarts in yard & smithy
  const reserveCartsCount = Math.max(0, totalCartsCount - activeCartsCount);

  return {
    craftedTools: Math.floor(inv.craftedTools),
    forgedWeapons: Math.floor(inv.forgedWeapons),
    ironIngots: Math.floor(state.resources.iron),
    toolsProducedTotal: Math.floor(inv.toolsProducedTotal),
    activeCartsCount,
    reserveCartsCount,
    totalCartsCount,
    keepLevel,
    storageBays,
    detailedRoutes,
    cartRoster,
  };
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
    if (!c.forgingImported) {
      totals[c.resource] += c.cargoAmount;
    }
    if (c.woodReserved > 0 && !c.forgingImported) {
      totals.iron += c.woodReserved;
    }
    if (c.ironReserved && c.ironReserved > 0) {
      totals.iron += c.ironReserved;
    }
  }
  return totals;
}

const GATE_WALL_X = CITADEL_RING.gateX + 0.5; // 34.5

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

const DEFAULT_CARRIER_ROUTES = new Map<string, { source: GridPoint[]; depot: GridPoint[] }>(
  CARRIER_SPECS.map((spec) => [spec.id, { source: spec.toSourcePath, depot: spec.toDepotPath }])
);

/**
 * Points each carrier at the route to its building's current door. Facilities
 * left at their authored spot keep the hand-drawn routes.
 */
export function applyFacilityRoutes(state: GameState): void {
  for (const spec of CARRIER_SPECS) {
    const def = DEFAULT_CARRIER_ROUTES.get(spec.id);
    if (!def || def.source.length === 0) continue;
    const depot = def.source[0];
    const door = def.source[def.source.length - 1];
    const routed = computeFacilityRoute(state, spec.facilityId, depot, door);
    if (routed) {
      spec.toSourcePath = routed;
      spec.toDepotPath = [...routed].reverse();
    } else {
      spec.toSourcePath = def.source;
      spec.toDepotPath = def.depot;
    }
  }
}

export function stepCastleLogistics(state: GameState, dt: number): void {
  applyFacilityRoutes(state);
  ensureLogisticsState(state);

  const worldMods = getProductionModifiers(state);
  const hasActiveSiege =
    state.units.some((u) => u.faction === 'enemy' && u.hp > 0) ||
    state.gateEmergencyMode === 'sealed';

  const getFacility = (id: LogisticsFacilityId) =>
    state.structures.find((s) => s.id === id);

  // 1. Accumulate raw facility output at source buildings (NEVER added directly to stockpiles)
  for (const fid of ['farm_1', 'quarry_1', 'lumber_1', 'market_1'] as const) {
    const f = getFacility(fid);
    if (!f || !f.built || f.hp <= 0 || f.workersAssigned <= 0) continue;
    const rule = GAME_BALANCE.productionPerWorkerPerDay[f.type as EconomicBuildingType];
    if (!rule) continue;
    const resMod = worldMods ? worldMods[rule.resource] ?? 1 : 1;
    if (resMod <= 0) continue;
    const effectiveWorkers = f.workersAssigned * getFacilityOutputMultiplier(f.level);
    const perSec = (effectiveWorkers * rule.amount * resMod) / GAME_BALANCE.dayDurationSec;
    const cap = Math.max(120, effectiveWorkers * rule.amount * resMod * 3);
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
      if (
        existing.cargoAmount <= 0.01 &&
        existing.woodReserved <= 0.01 &&
        (existing.ironReserved ?? 0) <= 0.01
      ) {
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
      // Forge runner reserves wood (and imported iron if no local veins) before walking to furnace
      if (
        carrier.kind === 'forge_runner' &&
        carrier.progress === 0 &&
        carrier.woodReserved <= 0 &&
        (carrier.ironReserved ?? 0) <= 0
      ) {
        if (workers <= 0) continue;
        const effectiveWorkers = workers * getFacilityOutputMultiplier(f?.level ?? 1);
        const ironMod = worldMods ? worldMods.iron ?? 1 : 1;
        if (ironMod > 0) {
          const desiredBatch = Number(
            Math.max(0.5, ((effectiveWorkers * 1 * ironMod) / GAME_BALANCE.dayDurationSec) * 4.8).toFixed(2)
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
          carrier.ironReserved = 0;
          carrier.forgingImported = false;
        } else {
          // No mountain iron veins nearby: cannot extract raw iron!
          // Can only smith stocked/imported iron ingots + wood into crafted tools & weapons.
          const desiredBatch = Number(
            Math.max(0.5, ((effectiveWorkers * 1) / GAME_BALANCE.dayDurationSec) * 4.8).toFixed(2)
          );
          if (state.resources.wood < 0.5 || state.resources.iron < 0.5) {
            const pt = samplePolyline(spec.toSourcePath, 0);
            carrier.gx = pt.gx;
            carrier.gy = pt.gy;
            carrier.dx = pt.dx;
            carrier.dy = pt.dy;
            continue;
          }
          const batchTaken = Math.min(state.resources.wood, state.resources.iron, desiredBatch);
          state.resources.wood = Math.max(0, state.resources.wood - batchTaken);
          state.resources.iron = Math.max(0, state.resources.iron - batchTaken);
          carrier.woodReserved = batchTaken;
          carrier.ironReserved = batchTaken;
          carrier.forgingImported = true;
        }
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
          carrier.cargoAmount = carrier.forgingImported
            ? carrier.ironReserved ?? carrier.woodReserved
            : carrier.woodReserved;
          carrier.woodReserved = 0;
          carrier.ironReserved = 0;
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
          const isImportedSmithing =
            carrier.kind === 'forge_runner' && Boolean(carrier.forgingImported);
          if (!isImportedSmithing) {
            state.resources[carrier.resource] += delivered;
            if (carrier.resource === 'stone' || carrier.resource === 'iron' || carrier.resource === 'wood') {
              const warn = consumeReserve(state, carrier.resource, delivered);
              if (warn && state.reserves) (state.reserves.pending ??= []).push(warn);
            }
          }
          state.logisticsDeliveriesCount += 1;

          if (carrier.kind === 'forge_runner' && state.workshopInventory) {
            const toolsMade = Math.max(1, Math.round(delivered * 2));
            const weaponsMade = Math.max(1, Math.round(delivered * 1.4));
            state.workshopInventory.craftedTools += toolsMade;
            state.workshopInventory.forgedWeapons += weaponsMade;
            state.workshopInventory.toolsProducedTotal += toolsMade;
          }

          const displayAmt =
            delivered >= 10
              ? Math.round(delivered)
              : Number(delivered.toFixed(1));
          if (displayAmt > 0) {
            const toolsMadeLabel = Math.max(1, Math.round(delivered * 2));
            const weaponsMadeLabel = Math.max(1, Math.round(delivered * 1.4));
            state.floatingTexts.push({
              id: `dlv_${state.logisticsDeliveriesCount}_${carrier.id}`,
              x: 500,
              y: 340,
              gx: nextPt.gx,
              gy: nextPt.gy,
              text:
                carrier.kind === 'forge_runner'
                  ? isImportedSmithing
                    ? `+${weaponsMadeLabel} أسلحة و${toolsMadeLabel} أدوات`
                    : `+${displayAmt} حديد وأدوات`
                  : `+${displayAmt} ${spec.deliveryTextLabel}`,
              color: spec.deliveryColor,
              life: 1.35,
            });
          }
          carrier.cargoAmount = 0;
          carrier.forgingImported = false;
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

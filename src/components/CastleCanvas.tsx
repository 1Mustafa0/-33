import React, { useEffect, useRef, useMemo, useState } from 'react';
import { LocateFixed, ZoomIn, ZoomOut } from 'lucide-react';
import {
  CASTLE_ENGINEERING,
  COURTYARD_WALL_STAIRS,
  RESIDENTIAL_HOUSE_IDS,
  STAGE1_BLUEPRINTS,
  isFreePlaceable,
  type BuildingBlueprint,
} from '../config/architecture';
import { GAME_BALANCE } from '../config/balance';
import { checkFreePlacement, footprintTerrainCheck, placementOriginFromCursor } from '../engine/placement';
import { applyPlacedOrigins } from '../config/architecture';
import {
  buildClosedWallRing,
  buildIsoTerrainMap,
  CITADEL_RING,
  DEFENSE_EMPLACEMENT_SLOTS,
  findBlueprintAtTile,
  getUnlockedBounds,
  getWallArcherGridPos,
  gridToIsoLocal,
  isoLocalToGrid,
  ISO_GRID_SIZE,
  ISO_TILE_H,
  ISO_TILE_W,
  simPointToIsoGrid,
  stage1Anchor,
  STAGE1_BUILDING_LABELS,
  validateTilePlacement,
  VISUAL_PALETTE,
  ZOOM_LEVELS,
  type IsoTerrainCell,
  type WallRingTile,
} from '../engine/isoGrid';
import { COURTYARD_PAVED_TILES, OUTSIDE_ROAD_TILES } from '../config/architecture';
import {
  FARM_PATH_TO_STORAGE,
  FORGE_TO_DEPOT_PATH,
  LUMBER_PATH_TO_STORAGE,
  MARKET_PATH_TO_PLAZA,
  QUARRY_PATH_BACK,
  QUARRY_PATH_OUT,
  samplePolyline,
  samplePolylineReversed,
  type GridPoint,
} from '../engine/logistics';
import {
  newWorld,
  WORLD_RESOURCE_BY_ID,
} from '../engine/worldGen';
import { isGateOpenForEvacuation } from '../engine/simulation';
import { TIERED_BUILDING_IDS, drawTieredBuilding } from './tieredBuildings';
import { drawConstructionSite } from './buildingSites';
import { drawCivicPlot } from './buildingsCivic';
import { CIVIC_IDS, isCivicBuilt } from '../engine/civic';
import { hasDefense } from '../engine/defenses';
import { MERC_SPECS } from '../engine/mercenaries';
import type {
  BattlefieldCorpse,
  CastleStructure,
  CivilianEntity,
  DestructionDebris,
  GameState,
  LogisticsCarrier,
  ParticleEntity,
  UnitEntity,
  WorkshopInventory,
} from '../types/game';

interface CastleCanvasProps {
  stateRef: React.MutableRefObject<GameState>;
  onSelectStructure: (structureId: string | null) => void;
  onStepFrame?: (rawDt: number) => number;
  rallyMode?: boolean;
  onPickRally?: (gx: number, gy: number) => { ok: boolean; reason?: string };
  placingId?: string | null;
  onPlaceStructure?: (gx: number, gy: number) => void;
}

const MIN_SMOOTH_ZOOM = 0.56;
const MAX_SMOOTH_ZOOM = 1.85;
const TERRAIN_CACHE_MIN_X = -1556;
const TERRAIN_CACHE_MIN_Y = -20;
const TERRAIN_CACHE_W = 3112;
const TERRAIN_CACHE_H = 1580;
const TERRAIN_CACHE_SCALE = 1.25; // 3890 x 1975 fits safely below 4096 GPU texture limits

const VISIBLE_STAGE1_IDS = new Set([
  'keep_main',
  'barracks_1',
  'forge_1',
  'quarry_1',
  'lumber_1',
  'farm_1',
  'market_1',
]);

const NORTH_SENTRY_PATH: GridPoint[] = [
  { gx: 16.5, gy: 14.62 },
  { gx: 32.5, gy: 14.62 },
];

const WEST_SENTRY_PATH: GridPoint[] = [
  { gx: 14.62, gy: 16.5 },
  { gx: 14.62, gy: 32.5 },
];

const DAILY_STROLLS: Array<{
  pts: GridPoint[];
  periodMs: number;
  phase: number;
  tunic: string;
  hat: string;
  headgear: 'cap' | 'turban' | 'straw_hat';
  cargo?: 'basket' | 'water_jar';
}> = [
  {
    pts: [
      { gx: 25.0, gy: 16.5 },
      { gx: 25.0, gy: 20.6 },
      { gx: 27.4, gy: 21.6 },
      { gx: 27.4, gy: 24.9 },
      { gx: 32.5, gy: 25.0 },
    ],
    periodMs: 18000,
    phase: 0.1,
    tunic: '#7C2D12',
    hat: '#E7E5E4',
    headgear: 'turban',
    cargo: 'basket',
  },
  {
    pts: [
      { gx: 16.0, gy: 25.0 },
      { gx: 21.6, gy: 25.0 },
      { gx: 21.6, gy: 27.4 },
      { gx: 26.4, gy: 27.4 },
    ],
    periodMs: 15000,
    phase: 0.45,
    tunic: '#1D4ED8',
    hat: '#FDE68A',
    headgear: 'cap',
  },
];

const WELL_PATH_NORTH: GridPoint[] = [
  { gx: 25.0, gy: 16.5 },
  { gx: 25.0, gy: 20.6 },
  { gx: 27.4, gy: 21.6 },
  { gx: 27.4, gy: 26.4 },
  { gx: 27.0, gy: 26.8 },
];

const WELL_PATH_SOUTH: GridPoint[] = [
  { gx: 25.0, gy: 32.5 },
  { gx: 25.0, gy: 28.4 },
  { gx: 26.4, gy: 27.4 },
  { gx: 26.8, gy: 27.2 },
];

const LANTERN_POSTS: ReadonlyArray<readonly [number, number]> = [
  [32.4, 24.08],
  [32.4, 25.92],
  [29.2, 24.08],
  [29.2, 25.92],
  [27.3, 21.2],
  [21.2, 27.3],
  [24.08, 18.5],
  [25.92, 18.5],
  [24.08, 31.0],
  [25.92, 31.0],
  [18.2, 24.08],
  [18.2, 25.92],
];

function pingPongPath(pts: GridPoint[], tNorm: number): {
  gx: number;
  gy: number;
  dx: number;
  dy: number;
  returning: boolean;
} {
  const t = ((tNorm % 1) + 1) % 1;
  if (t < 0.5) {
    const p = samplePolyline(pts, t / 0.5);
    return { ...p, returning: false };
  }
  const p = samplePolylineReversed(pts, (t - 0.5) / 0.5);
  return { ...p, returning: true };
}

interface SyncedTerrainStageData {
  seed: number;
  stage: 1 | 2 | 3 | 4;
  cells: IsoTerrainCell[];
  lookup: Map<string, IsoTerrainCell>;
  waterCells: IsoTerrainCell[];
  reedCells: IsoTerrainCell[];
  forestCells: Array<{
    gx: number;
    gy: number;
    kind: 'oak' | 'pine' | 'cypress';
    scale: number;
    unlocked: boolean;
  }>;
  palmCells: IsoTerrainCell[];
  mountCells: IsoTerrainCell[];
  resourceCells: IsoTerrainCell[];
  sheepSpots: Array<{ gx: number; gy: number; phase: number }>;
  bargeCell: IsoTerrainCell | null;
}

function isCastleClearingIso(gx: number, gy: number): boolean {
  return gx >= 12 && gx <= 36 && gy >= 12 && gy <= 36;
}

function buildSyncedStageData(seed: number, stage: 1 | 2 | 3 | 4): SyncedTerrainStageData {
  const world = newWorld(seed || 104729);
  const cells = buildIsoTerrainMap(stage, world);
  const lookup = new Map<string, IsoTerrainCell>();
  for (const cell of cells) {
    lookup.set(`${cell.gx},${cell.gy}`, cell);
  }

  const waterCells: IsoTerrainCell[] = [];
  const reedCells: IsoTerrainCell[] = [];
  const forestCells: SyncedTerrainStageData['forestCells'] = [];
  const palmCells: IsoTerrainCell[] = [];
  const mountCells: IsoTerrainCell[] = [];
  const resourceCells: IsoTerrainCell[] = [];
  const sheepCandidates: IsoTerrainCell[] = [];
  let bargeCell: IsoTerrainCell | null = null;
  let bestBargeDist = Infinity;

  const hasNeighborKind = (gx: number, gy: number, kinds: IsoTerrainCell['kind'][], rad = 1) => {
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (dx === 0 && dy === 0) continue;
        const n = lookup.get(`${gx + dx},${gy + dy}`);
        if (n && kinds.includes(n.kind)) return true;
      }
    }
    return false;
  };

  for (const cell of cells) {
    const h = ((cell.gx * 73856093) ^ (cell.gy * 19349663)) >>> 0;
    const inClearing = isCastleClearingIso(cell.gx, cell.gy);
    const inBuilding = findBlueprintAtTile(cell.gx, cell.gy) !== null;

    if (cell.kind === 'water') {
      waterCells.push(cell);
      const dist = Math.hypot(cell.gx - 24, cell.gy - 24);
      if (dist < bestBargeDist && cell.gy !== 24 && cell.gy !== 25) {
        bestBargeDist = dist;
        bargeCell = cell;
      }
      // Reeds ONLY on wet river/lake banks, NEVER adjacent to desert, roads, or courtyard
      const touchesDesertOrRoad = hasNeighborKind(cell.gx, cell.gy, ['sand', 'road', 'bridge', 'courtyard'], 1);
      const touchesGreenBank = hasNeighborKind(cell.gx, cell.gy, ['fertile', 'forest'], 1);
      if (!touchesDesertOrRoad && (cell.worldShore || touchesGreenBank) && (cell.gx * 3 + cell.gy) % 3 === 0) {
        reedCells.push(cell);
      }
    } else if (cell.kind === 'forest') {
      // Strictly NO trees on water, clearing (16..32), blueprints, or resource tiles
      if (!inClearing && !inBuilding && !cell.worldRes) {
        const isEdge =
          lookup.get(`${cell.gx + 1},${cell.gy}`)?.kind !== 'forest' ||
          lookup.get(`${cell.gx - 1},${cell.gy}`)?.kind !== 'forest' ||
          lookup.get(`${cell.gx},${cell.gy + 1}`)?.kind !== 'forest' ||
          lookup.get(`${cell.gx},${cell.gy - 1}`)?.kind !== 'forest';
        const passDensity = isEdge ? h % 4 === 0 : h % 2 === 0;
        if (passDensity && (cell.gx + cell.gy) % 2 === 0) {
          const nearElev = hasNeighborKind(cell.gx, cell.gy, ['rock', 'mount'], 2);
          const pickRoll = h % 10;
          const kind: 'oak' | 'pine' | 'cypress' =
            pickRoll === 9
              ? 'cypress'
              : nearElev
              ? pickRoll < 7
                ? 'pine'
                : 'oak'
              : pickRoll < 7
              ? 'oak'
              : 'pine';
          const scale = 0.75 + ((h % 56) / 100); // 0.75..1.30
          forestCells.push({
            gx: cell.gx + 0.45 + ((h % 5) - 2) * 0.08,
            gy: cell.gy + 0.45 + (((h >> 3) % 5) - 2) * 0.08,
            kind,
            scale,
            unlocked: true,
          });
        }
      }
    } else if (cell.kind === 'fertile') {
      // Rare single oak tree (~3%) on open plains outside castle clearing & blueprints
      if (!inClearing && !inBuilding && !cell.worldRes && h % 33 === 0) {
        forestCells.push({
          gx: cell.gx + 0.48,
          gy: cell.gy + 0.48,
          kind: 'oak',
          scale: 0.78 + ((h % 35) / 100),
          unlocked: true,
        });
      } else if (
        (cell.gx <= 15 || cell.gx >= 33 || cell.gy <= 15 || cell.gy >= 33) &&
        cell.gx >= 6 &&
        cell.gx <= 42 &&
        cell.gy >= 6 &&
        cell.gy <= 42 &&
        !inBuilding &&
        !cell.worldRes &&
        !hasNeighborKind(cell.gx, cell.gy, ['water', 'mount'], 1)
      ) {
        sheepCandidates.push(cell);
      }
    } else if (cell.kind === 'sand' && cell.worldShore) {
      // Coastal oasis palms only (no oak/pine/flowers/reeds on desert)
      if (!inClearing && !inBuilding && !cell.worldRes && h % 6 === 0) {
        palmCells.push(cell);
      }
    } else if (cell.kind === 'mount') {
      if (!inClearing) {
        mountCells.push(cell);
      }
    }

    if (cell.worldRes) {
      resourceCells.push(cell);
    }
  }

  // Pick 7 evenly distributed grazing sheep across fertile open pastures
  const sheepSpots: SyncedTerrainStageData['sheepSpots'] = [];
  if (sheepCandidates.length > 0) {
    const targetCount = Math.min(7, sheepCandidates.length);
    const step = Math.max(1, Math.floor(sheepCandidates.length / targetCount));
    for (let i = 0; i < sheepCandidates.length && sheepSpots.length < 8; i += step) {
      const sc = sheepCandidates[i];
      sheepSpots.push({
        gx: sc.gx + 0.48,
        gy: sc.gy + 0.48,
        phase: (sc.gx * 0.7 + sc.gy * 1.1) % (Math.PI * 2),
      });
    }
  }

  return {
    seed: world.seed,
    stage,
    cells,
    lookup,
    waterCells,
    reedCells,
    forestCells,
    palmCells,
    mountCells,
    resourceCells,
    sheepSpots,
    bargeCell,
  };
}

function getCachedTerrainSurface(
  seed: number,
  stage: 1 | 2 | 3 | 4,
  showGridLines: boolean,
  terrain: SyncedTerrainStageData,
  cache: Map<string, HTMLCanvasElement>
): HTMLCanvasElement {
  const key = `v2_${seed}_${stage}_${showGridLines ? 1 : 0}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const offscreen = document.createElement('canvas');
  offscreen.width = Math.round(TERRAIN_CACHE_W * TERRAIN_CACHE_SCALE);
  offscreen.height = Math.round(TERRAIN_CACHE_H * TERRAIN_CACHE_SCALE);
  const octx = offscreen.getContext('2d');
  if (octx) {
    octx.scale(TERRAIN_CACHE_SCALE, TERRAIN_CACHE_SCALE);
    octx.translate(-TERRAIN_CACHE_MIN_X, -TERRAIN_CACHE_MIN_Y);
    drawIsoTerrainGrid(octx, terrain.cells, terrain.lookup, showGridLines ? 1.0 : 0.68);
    drawLogisticsRoads(octx);
    drawUnlockedBoundary(octx, stage);
  }
  if (cache.size >= 8) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, offscreen);
  return offscreen;
}

export const CastleCanvas: React.FC<CastleCanvasProps> = React.memo(({
  stateRef,
  onSelectStructure,
  onStepFrame,
  rallyMode = false,
  onPickRally,
  placingId = null,
  onPlaceStructure,
}) => {
  const rallyModeRef = useRef(rallyMode);
  rallyModeRef.current = rallyMode;
  const placingIdRef = useRef(placingId);
  placingIdRef.current = placingId;
  const onPlaceRef = useRef(onPlaceStructure);
  onPlaceRef.current = onPlaceStructure;
  const [rallyNotice, setRallyNotice] = useState<string>('');
  const [placeNotice, setPlaceNotice] = useState<string>('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const zoomRef = useRef<number>(ZOOM_LEVELS[1]);
  const targetZoomRef = useRef<number>(ZOOM_LEVELS[1]);
  const zoomAnchorRef = useRef<{ sx: number; sy: number } | null>(null);
  const zoomLabelRef = useRef<HTMLSpanElement | null>(null);
  const zoomOutBtnRef = useRef<HTMLButtonElement | null>(null);
  const zoomInBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastZoomPctRef = useRef<number>(100);

  const centerIso = useMemo(() => gridToIsoLocal(24, 24), []);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const targetPanRef = useRef<{ x: number; y: number } | null>(null);
  const canvasMetricsRef = useRef<{ width: number; height: number; left: number; top: number }>({
    width: 0,
    height: 0,
    left: 0,
    top: 0,
  });
  const onStepFrameRef = useRef(onStepFrame);
  onStepFrameRef.current = onStepFrame;

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    originPanX: 0,
    originPanY: 0,
  });

  const hoverTileRef = useRef<{ gx: number; gy: number } | null>(null);
  const hoverStructIdRef = useRef<string | null>(null);
  const clickedBannerRef = useRef<{ gx: number; gy: number; text: string } | null>(null);
  const clickedBuildingRef = useRef<{ id: string; label: string; gx: number; gy: number } | null>(null);
  const workerOverrideTRef = useRef<number | null>(null);
  const simTimeRef = useRef<number>(0);
  const terrainCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const structByIdRef = useRef<Map<string, CastleStructure>>(new Map());

  const wallRing = useMemo(() => buildClosedWallRing(), []);
  const syncedTerrainCacheRef = useRef<Map<string, SyncedTerrainStageData>>(new Map());
  const getSyncedTerrain = (seed: number, stage: 1 | 2 | 3 | 4): SyncedTerrainStageData => {
    const key = `${seed || 104729}_${stage}`;
    const existing = syncedTerrainCacheRef.current.get(key);
    if (existing) return existing;
    const built = buildSyncedStageData(seed || 104729, stage);
    if (syncedTerrainCacheRef.current.size >= 8) {
      const oldest = syncedTerrainCacheRef.current.keys().next().value;
      if (oldest !== undefined) syncedTerrainCacheRef.current.delete(oldest);
    }
    syncedTerrainCacheRef.current.set(key, built);
    return built;
  };

  const syncZoomControlsDom = (z: number) => {
    const pct = Math.round(z * 100);
    if (pct !== lastZoomPctRef.current) {
      lastZoomPctRef.current = pct;
      if (zoomLabelRef.current) {
        zoomLabelRef.current.textContent = `${pct}%`;
      }
      if (zoomOutBtnRef.current) {
        zoomOutBtnRef.current.disabled = z <= MIN_SMOOTH_ZOOM + 0.01;
      }
      if (zoomInBtnRef.current) {
        zoomInBtnRef.current.disabled = z >= MAX_SMOOTH_ZOOM - 0.01;
      }
    }
  };

  const handleRecenter = () => {
    zoomAnchorRef.current = null;
    targetZoomRef.current = ZOOM_LEVELS[1];
    targetPanRef.current = { x: 0, y: 0 };
  };

  const stepButtonZoom = (direction: 1 | -1) => {
    zoomAnchorRef.current = null;
    targetPanRef.current = null;
    const cur = targetZoomRef.current;
    const next = Math.max(
      MIN_SMOOTH_ZOOM,
      Math.min(MAX_SMOOTH_ZOOM, Number((cur + direction * 0.24).toFixed(2)))
    );
    targetZoomRef.current = Math.abs(next - 1) < 0.08 ? 1 : next;
  };

  useEffect(() => {
    const win = window as unknown as {
      __CITADEL_CAMERA__?: {
        focusGrid: (gx: number, gy: number, nextZoomIdx?: number) => void;
        recenter: () => void;
        setWorkerCycleT: (t: number | null) => void;
      };
    };
    win.__CITADEL_CAMERA__ = {
      focusGrid: (gx: number, gy: number, nextZoomIdx = 2) => {
        const targetIso = gridToIsoLocal(gx, gy);
        const z = ZOOM_LEVELS[nextZoomIdx] ?? 1;
        zoomAnchorRef.current = null;
        targetPanRef.current = null;
        targetZoomRef.current = z;
        zoomRef.current = z;
        panRef.current = {
          x: (centerIso.x - targetIso.x) * z,
          y: (centerIso.y - targetIso.y) * z,
        };
        syncZoomControlsDom(z);
      },
      recenter: () => {
        zoomAnchorRef.current = null;
        targetPanRef.current = null;
        targetZoomRef.current = ZOOM_LEVELS[1];
        zoomRef.current = ZOOM_LEVELS[1];
        panRef.current = { x: 0, y: 0 };
        syncZoomControlsDom(ZOOM_LEVELS[1]);
      },
      setWorkerCycleT: (t: number | null) => {
        workerOverrideTRef.current = t;
      },
    };
    return () => {
      delete win.__CITADEL_CAMERA__;
    };
  }, [centerIso]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const updateCanvasMetrics = () => {
      const rect = canvas.getBoundingClientRect();
      canvasMetricsRef.current = {
        width: rect.width,
        height: rect.height,
        left: rect.left,
        top: rect.top,
      };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (rect.width > 0 && rect.height > 0) {
        const tw = Math.round(rect.width * dpr);
        const th = Math.round(rect.height * dpr);
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }
      }
    };

    updateCanvasMetrics();
    const resizeObs = new ResizeObserver(updateCanvasMetrics);
    resizeObs.observe(canvas);
    window.addEventListener('resize', updateCanvasMetrics);
    window.addEventListener('scroll', updateCanvasMetrics, true);

    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 16;
      else if (e.deltaMode === 2) dy *= 240;
      const clampedDy = Math.max(-120, Math.min(120, dy));
      if (Math.abs(clampedDy) < 0.01) return;

      const factor = Math.exp(-clampedDy * 0.0022);
      targetZoomRef.current = Math.max(
        MIN_SMOOTH_ZOOM,
        Math.min(MAX_SMOOTH_ZOOM, targetZoomRef.current * factor)
      );
      targetPanRef.current = null;

      const m = canvasMetricsRef.current;
      if (m.width > 0 && m.height > 0) {
        zoomAnchorRef.current = {
          sx: e.clientX - m.left - m.width * 0.5,
          sy: e.clientY - m.top - m.height * 0.5,
        };
      }
    };
    canvas.addEventListener('wheel', onNativeWheel, { passive: false });

    let rafId = 0;
    let lastFrameMs = performance.now();

    const render = (now: number) => {
      const dtMs = Math.min(50, Math.max(0, now - lastFrameMs));
      lastFrameMs = now;
      const dtSec = dtMs / 1000;

      // Advance simulation synchronously right before rendering (1 unified RAF -> zero phase jitter!)
      const activeSpeed = onStepFrameRef.current ? onStepFrameRef.current(dtSec) : 0;
      const state = stateRef.current;
      applyPlacedOrigins(state.placements);
      if (state.phase === 'PLAYING') {
        simTimeRef.current += dtMs * (activeSpeed > 0 ? activeSpeed : 1);
      }
      const animNow = simTimeRef.current;

      // Smoothly interpolate zoom (anchored cleanly at cursor or screen center)
      const zDiff = targetZoomRef.current - zoomRef.current;
      if (Math.abs(zDiff) > 0.0004) {
        const prevZ = zoomRef.current;
        const lerpAlpha = 1 - Math.exp(-16 * dtSec);
        const nextZ =
          Math.abs(zDiff) < 0.0012 ? targetZoomRef.current : prevZ + zDiff * lerpAlpha;
        const ratio = nextZ / prevZ;
        const anchor = zoomAnchorRef.current;
        if (anchor) {
          panRef.current.x = anchor.sx - (anchor.sx - panRef.current.x) * ratio;
          panRef.current.y = anchor.sy - (anchor.sy - panRef.current.y) * ratio;
        } else {
          panRef.current.x *= ratio;
          panRef.current.y *= ratio;
        }
        zoomRef.current = nextZ;
      } else {
        zoomRef.current = targetZoomRef.current;
      }

      // Smoothly interpolate recenter pan if requested
      if (targetPanRef.current) {
        const tp = targetPanRef.current;
        const panAlpha = 1 - Math.exp(-14 * dtSec);
        panRef.current.x += (tp.x - panRef.current.x) * panAlpha;
        panRef.current.y += (tp.y - panRef.current.y) * panAlpha;
        if (Math.hypot(tp.x - panRef.current.x, tp.y - panRef.current.y) < 0.5) {
          panRef.current.x = tp.x;
          panRef.current.y = tp.y;
          targetPanRef.current = null;
        }
      }

      // Clamp pan cleanly within scaled map limits
      const maxPanX = 1150 * Math.max(1, zoomRef.current);
      const maxPanY = 780 * Math.max(1, zoomRef.current);
      if (panRef.current.x < -maxPanX) panRef.current.x = -maxPanX;
      else if (panRef.current.x > maxPanX) panRef.current.x = maxPanX;
      if (panRef.current.y < -maxPanY) panRef.current.y = -maxPanY;
      else if (panRef.current.y > maxPanY) panRef.current.y = maxPanY;

      syncZoomControlsDom(zoomRef.current);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const metrics = canvasMetricsRef.current;
      const viewW = metrics.width;
      const viewH = metrics.height;
      const w = canvas.width;
      const h = canvas.height;
      if (w === 0 || h === 0 || viewW === 0 || viewH === 0) {
        rafId = requestAnimationFrame(render);
        return;
      }

      const zoom = zoomRef.current;
      const shakeX = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake * 1.2 : 0;
      const shakeY = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake * 1.2 : 0;

      // World-space viewport frustum bounds for O(1) culling
      const halfWorldW = (viewW * 0.5) / zoom + 170;
      const halfWorldH = (viewH * 0.5) / zoom + 170;
      const camWorldX = centerIso.x - panRef.current.x / zoom;
      const camWorldY = centerIso.y - panRef.current.y / zoom;
      const cullMinX = camWorldX - halfWorldW;
      const cullMaxX = camWorldX + halfWorldW;
      const cullMinY = camWorldY - halfWorldH;
      const cullMaxY = camWorldY + halfWorldH;
      const isGridVisible = (gx: number, gy: number): boolean => {
        const ix = (gx - gy) * 32;
        const iy = (gx + gy) * 16;
        return ix >= cullMinX && ix <= cullMaxX && iy >= cullMinY && iy <= cullMaxY;
      };

      ctx.save();
      ctx.fillStyle = '#241D15';
      ctx.fillRect(0, 0, w, h);

      ctx.translate(
        w * 0.5 + (panRef.current.x + shakeX) * dpr,
        h * 0.5 + (panRef.current.y + shakeY) * dpr
      );
      ctx.scale(zoom * dpr, zoom * dpr);
      ctx.translate(-centerIso.x, -centerIso.y);

      const keepLevel = state.structures.find((st) => st.id === 'keep_main')?.level ?? 1;
      const unlockedStage = Math.min(4, Math.max(1, keepLevel)) as 1 | 2 | 3 | 4;
      const activeSeed = state.seed || 104729;
      const activeTerrain = getSyncedTerrain(activeSeed, unlockedStage);
      const structById = structByIdRef.current;
      structById.clear();
      for (const st of state.structures) {
        structById.set(st.id, st);
      }

      // 1. Pre-baked 48x48 Isometric Terrain synced with World Seed (1 drawImage blit!)
      const terrainSurface = getCachedTerrainSurface(
        activeSeed,
        unlockedStage,
        zoom >= 0.85,
        activeTerrain,
        terrainCacheRef.current
      );
      ctx.drawImage(
        terrainSurface,
        TERRAIN_CACHE_MIN_X,
        TERRAIN_CACHE_MIN_Y,
        TERRAIN_CACHE_W,
        TERRAIN_CACHE_H
      );

      // 2. Flat surface ripples & non-desert reeds (all tall props go into depth-sorted drawQueue below!)
      drawEnvironmentProps(
        ctx,
        animNow,
        cullMinX,
        cullMaxX,
        cullMinY,
        cullMaxY,
        activeTerrain
      );

      // 3. Hover Tile & Engineering Blueprint Footprint Outlines
      const hTile = hoverTileRef.current;
      const placing = placingIdRef.current;
      if (hTile && placing) {
        const origin = placementOriginFromCursor(placing, hTile.gx, hTile.gy);
        const bpPlace = STAGE1_BLUEPRINTS[placing];
        if (origin && bpPlace) {
          const structCheck = checkFreePlacement(state.structures, state.placements, placing, origin);
          const terrainCheck = footprintTerrainCheck(activeTerrain.lookup, placing, origin);
          const ok = structCheck.ok && terrainCheck.valid;
          for (let tx = origin.minGx; tx < origin.minGx + bpPlace.w; tx++) {
            for (let ty = origin.minGy; ty < origin.minGy + bpPlace.h; ty++) {
              drawIsoDiamond(
                ctx,
                tx,
                ty,
                ok ? 'rgba(111, 143, 58, 0.45)' : 'rgba(178, 58, 46, 0.5)',
                ok ? '#A3E635' : '#FCA5A5'
              );
            }
          }
        }
      } else if (hTile && rallyModeRef.current) {
        const okTile =
          hTile.gx >= 15 && hTile.gx <= 33 && hTile.gy >= 15 && hTile.gy <= 33 && !findBlueprintAtTile(hTile.gx, hTile.gy);
        drawIsoDiamond(
          ctx,
          hTile.gx,
          hTile.gy,
          okTile ? 'rgba(251, 191, 36, 0.38)' : 'rgba(178, 58, 46, 0.42)',
          okTile ? '#FDE68A' : '#FCA5A5'
        );
      } else if (hTile) {
        const cell = activeTerrain.lookup.get(`${hTile.gx},${hTile.gy}`);
        const v = validateTilePlacement(cell);
        drawIsoDiamond(
          ctx,
          hTile.gx,
          hTile.gy,
          v.valid ? 'rgba(111, 143, 58, 0.35)' : 'rgba(178, 58, 46, 0.42)',
          v.valid ? '#A3E635' : '#FCA5A5'
        );
      }

      const activeBpId =
        clickedBuildingRef.current?.id ??
        state.selectedStructureId ??
        hoverStructIdRef.current;
      if (activeBpId && STAGE1_BLUEPRINTS[activeBpId]) {
        const isSel =
          state.selectedStructureId === activeBpId ||
          clickedBuildingRef.current?.id === activeBpId;
        drawBlueprintFootprintHighlight(
          ctx,
          STAGE1_BLUEPRINTS[activeBpId],
          isSel ? VISUAL_PALETTE.goldSelect : 'rgba(255, 248, 235, 0.85)'
        );
      }

      // Worker allocation counts for live visual population & logistics scaling
      const quarryWorkers = structById.get('quarry_1')?.workersAssigned ?? 0;
      const farmWorkers = structById.get('farm_1')?.workersAssigned ?? 0;
      const lumberWorkers = structById.get('lumber_1')?.workersAssigned ?? 0;
      const marketWorkers = structById.get('market_1')?.workersAssigned ?? 0;
      const forgeWorkers = structById.get('forge_1')?.workersAssigned ?? 0;
      let hasActiveSiege = false;
      for (const u of state.units) {
        if (u.faction === 'enemy' && u.hp > 0) {
          hasActiveSiege = true;
          break;
        }
      }
      const evacuationActive = hasActiveSiege || Boolean(state.evacuationOrdered);
      const gateOpen = isGateOpenForEvacuation(state);

      // 3B. Ground-plane battle particles: marching dust & embedded broken arrows under units
      for (const pt of state.particles) {
        const isGroundDust = pt.kind === 'dust' && (pt.z ?? 0) < 5.5;
        if (!isGroundDust && pt.kind !== 'arrow_shard') continue;
        const g = simPointToIsoGrid(pt.x, pt.y);
        if (!isGridVisible(g.gx, g.gy)) continue;
        const iso = gridToIsoLocal(g.gx, g.gy);
        drawBattleParticle(ctx, pt, iso.x, iso.y);
      }

      // 4. Depth-sorted render queue (culled to visible camera frustum)
      interface DrawItem {
        depth: number;
        draw: () => void;
      }
      const drawQueue: DrawItem[] = [];

      // Render battle debris craters, scorched marks, and broken rubble on terrain plane
      for (const deb of state.destructionDebris ?? []) {
        if (!isGridVisible(deb.gx, deb.gy)) continue;
        drawQueue.push({
          depth: deb.gx + deb.gy - 0.35,
          draw: () => drawDestructionDebris(ctx, deb),
        });
      }

      // Render sculpted 3D snow-capped mountain peaks on synced 'mount' tiles.
      // A building standing on the ground (quarry, lumber camp) clears the peaks and trees under its footprint.
      const cutTiles = new Set<string>();
      for (const fs of state.structures) {
        if (!fs.built || !isFreePlaceable(fs.id)) continue;
        const fbp = STAGE1_BLUEPRINTS[fs.id];
        if (!fbp) continue;
        for (let x = fbp.minGx; x < fbp.minGx + fbp.w; x++)
          for (let y = fbp.minGy; y < fbp.minGy + fbp.h; y++) cutTiles.add(`${x},${y}`);
      }
      for (const mc of activeTerrain.mountCells) {
        if (cutTiles.has(`${mc.gx},${mc.gy}`)) continue;
        if (!isGridVisible(mc.gx + 0.5, mc.gy + 0.5)) continue;
        drawQueue.push({
          depth: mc.gx + mc.gy + 0.3,
          draw: () => drawIsoMountainPeak(ctx, mc),
        });
      }

      // Moored Wooden Supply Barge (depth-sorted)
      if (activeTerrain.bargeCell) {
        const bc = activeTerrain.bargeCell;
        if (isGridVisible(bc.gx + 0.5, bc.gy + 0.45)) {
          drawQueue.push({
            depth: bc.gx + bc.gy + 0.16,
            draw: () => drawSyncedSupplyBarge(ctx, bc, animNow),
          });
        }
      }

      // Courtyard Stone Lantern Posts (depth-sorted)
      for (const [lx, ly] of LANTERN_POSTS) {
        if (!isGridVisible(lx, ly)) continue;
        drawQueue.push({
          depth: lx + ly + 0.12,
          draw: () => drawCourtyardLanternPost(ctx, lx, ly, animNow),
        });
      }

      // Soldier rally point banner (depth-sorted)
      {
        const rp = state.rallyPoint ?? { gx: 29.5, gy: 22.8 };
        if (isGridVisible(rp.gx, rp.gy)) {
          drawQueue.push({
            depth: rp.gx + rp.gy + 0.2,
            draw: () => drawRallyBanner(ctx, rp.gx, rp.gy, animNow, rallyModeRef.current),
          });
        }
      }

      // Depth-sorted synced trees (oak / pine / cypress) with crown-only breeze sway
      for (const tree of activeTerrain.forestCells) {
        if (cutTiles.has(`${Math.floor(tree.gx)},${Math.floor(tree.gy)}`)) continue;
        if (!isGridVisible(tree.gx, tree.gy)) continue;
        drawQueue.push({
          depth: tree.gx + tree.gy + 0.25,
          draw: () => drawIsoForestTree(ctx, tree, animNow),
        });
      }

      // Depth-sorted coastal desert & oasis palms
      for (const pc of activeTerrain.palmCells) {
        if (!isGridVisible(pc.gx + 0.5, pc.gy + 0.5)) continue;
        drawQueue.push({
          depth: pc.gx + pc.gy + 0.25,
          draw: () => drawIsoDesertPalm(ctx, pc, animNow),
        });
      }

      // Depth-sorted Page 11 On-Ground Resource Visuals + Emblems
      for (const rc of activeTerrain.resourceCells) {
        if (!rc.worldRes || !isGridVisible(rc.gx + 0.5, rc.gy + 0.5)) continue;
        drawQueue.push({
          depth: rc.gx + rc.gy + (rc.kind === 'mount' ? 0.36 : 0.26),
          draw: () => drawSyncedIsoResourceDeposit(ctx, rc, animNow),
        });
      }

      // Animated Grazing Sheep outside castle clearings (5-10 range)
      for (const sh of activeTerrain.sheepSpots) {
        const wanderX = Math.sin(animNow * 0.0005 + sh.phase) * 0.22;
        const wanderY = Math.cos(animNow * 0.0004 + sh.phase * 1.3) * 0.16;
        const sgx = sh.gx + wanderX;
        const sgy = sh.gy + wanderY;
        if (!isGridVisible(sgx, sgy)) continue;
        drawQueue.push({
          depth: sgx + sgy + 0.2,
          draw: () => drawGrazingSheep(ctx, sgx, sgy, sh.phase, animNow),
        });
      }

      // Render fallen soldier, enemy & civilian corpses on the battlefield
      for (const corpse of state.corpses ?? []) {
        if (!isGridVisible(corpse.gx, corpse.gy)) continue;
        drawQueue.push({
          depth: corpse.gx + corpse.gy - 0.18,
          draw: () => drawBattlefieldCorpse(ctx, corpse),
        });
      }

      // Closed 1x1 auto-connecting wall ring + 4 corners + 2 taller gate towers + depth-split 2-tile gate
      for (const wt of wallRing) {
        // Unbuilt walls, towers and gates are not drawn at all: the build menu places them
        if (structById.get(wt.structureId)?.built === false) continue;
        if (wt.kind === 'gate') {
          if (!wt.isGateAnchor) continue;
          if (!isGridVisible(wt.gx + 0.5, 25)) continue;
          const gateSel =
            state.selectedStructureId === wt.structureId ||
            clickedBuildingRef.current?.id === wt.structureId;
          const gateHov = hoverStructIdRef.current === wt.structureId;
          const gateStruct = structById.get(wt.structureId);
          const gateLevel = gateStruct?.level ?? 1;
          // Unbuilt works are not damaged: only a standing structure can show breach damage
          const gateHpRatio =
            gateStruct && gateStruct.built && gateStruct.maxHp > 0 ? gateStruct.hp / gateStruct.maxHp : 1;
          drawQueue.push({
            depth: wt.gx + 24.4,
            draw: () =>
              drawGatehouseLowerPassage(
                ctx,
                wt,
                gateSel,
                gateHov,
                gateOpen,
                gateLevel,
                gateHpRatio,
                animNow
              ),
          });
          drawQueue.push({
            depth: wt.gx + 26.2,
            draw: () =>
              drawGatehouseArchBridge(
                ctx,
                wt,
                gateSel,
                gateHov,
                gateOpen,
                animNow,
                gateLevel,
                gateHpRatio
              ),
          });
          continue;
        }
        if (!isGridVisible(wt.gx + 0.5, wt.gy + 0.5)) continue;
        const wallStruct = structById.get(wt.structureId);
        const isWallSelected =
          state.selectedStructureId === wt.structureId ||
          clickedBuildingRef.current?.id === wt.structureId;
        const isWallHovered = hoverStructIdRef.current === wt.structureId;
        const wallLevel = wallStruct?.level ?? 1;
        const wallHpRatio =
          wallStruct && wallStruct.built && wallStruct.maxHp > 0 ? wallStruct.hp / wallStruct.maxHp : 1;
        drawQueue.push({
          depth: wt.gx + wt.gy + 0.5,
          draw: () =>
            drawAutoWallTile(
              ctx,
              wt,
              isWallSelected,
              isWallHovered,
              gateOpen,
              animNow,
              wallStruct?.built ?? true,
              wallLevel,
              wallHpRatio
            ),
        });
        if (
          wt.kind === 'wall' &&
          wallHpRatio > 0.01 &&
          (wt.gx === CITADEL_RING.maxX || wt.gy === CITADEL_RING.maxY)
        ) {
          drawQueue.push({
            depth: wt.gx + wt.gy + 0.88,
            draw: () =>
              drawAutoWallOuterParapet(
                ctx,
                wt,
                isWallSelected,
                isWallHovered,
                wallLevel,
                wallHpRatio,
                animNow
              ),
          });
        }
      }

      // Defensive Emplacements: Mangonel Batteries & Boiling Oil Cauldron
      for (const defId of ['mangonel_west', 'mangonel_east'] as const) {
        const slot = DEFENSE_EMPLACEMENT_SLOTS[defId];
        if (!isGridVisible(slot.gx, slot.gy)) continue;
        const st = structById.get(defId);
        const isSel =
          state.selectedStructureId === defId || clickedBuildingRef.current?.id === defId;
        const isHov = hoverStructIdRef.current === defId;
        drawQueue.push({
          depth: slot.gx + slot.gy + 0.78,
          draw: () =>
            drawMangonelEmplacement(ctx, slot.gx, slot.gy, slot.elevPx, st, isSel, isHov, animNow),
        });
      }
      {
        const oilSlot = DEFENSE_EMPLACEMENT_SLOTS.oil_gate;
        if (isGridVisible(oilSlot.gx, oilSlot.gy)) {
          const oilStruct = structById.get('oil_gate');
          const isSel =
            state.selectedStructureId === 'oil_gate' ||
            clickedBuildingRef.current?.id === 'oil_gate';
          const isHov = hoverStructIdRef.current === 'oil_gate';
          drawQueue.push({
            depth: oilSlot.gx + oilSlot.gy + 0.85,
            draw: () =>
              drawBoilingOilEmplacement(
                ctx,
                oilSlot.gx,
                oilSlot.gy,
                oilSlot.elevPx,
                oilStruct,
                isSel,
                isHov,
                animNow
              ),
          });
        }
      }

      // Interior stone parapet stairs bridging courtyard floor to 38px wall-walk
      for (const stair of COURTYARD_WALL_STAIRS) {
        if (!isGridVisible(stair.gx, stair.gy)) continue;
        drawQueue.push({
          depth: stair.gx + stair.gy + 0.25,
          draw: () => drawWallAccessStairs(ctx, stair.gx, stair.gy, stair.axis),
        });
      }

      const carriers = state.logisticsCarriers ?? [];
      let hasActiveForgeCart = false;
      for (const c of carriers) {
        if (c.kind === 'forge_runner') {
          hasActiveForgeCart = true;
          break;
        }
      }

      for (const s of state.structures) {
        if (!VISIBLE_STAGE1_IDS.has(s.id)) continue;
        if (!s.built && isFreePlaceable(s.id)) continue;
        const anchor = stage1Anchor(s.id);
        if (!anchor || !isGridVisible(anchor.gx, anchor.gy)) continue;
        const hpRatio = s.built && s.maxHp > 0 ? s.hp / s.maxHp : 1;
        drawQueue.push({
          depth: anchor.gx + anchor.gy,
          draw: () =>
            !s.built && TIERED_BUILDING_IDS.has(s.id) && STAGE1_BLUEPRINTS[s.id]
              ? drawConstructionSite(
                  ctx,
                  STAGE1_BLUEPRINTS[s.id],
                  animNow,
                  VISUAL_PALETTE.goldSelect,
                  state.selectedStructureId === s.id || hoverStructIdRef.current === s.id
                )
              : drawDistinctiveBuilding(
              ctx,
              s.id,
              anchor.gx,
              anchor.gy,
              state.selectedStructureId === s.id || clickedBuildingRef.current?.id === s.id,
              hoverStructIdRef.current === s.id,
              animNow,
              s.workersAssigned,
              s.level,
              hpRatio,
              s.id === 'forge_1'
                ? {
                    inventory: state.workshopInventory,
                    ironStock: state.resources.iron,
                    hasActiveForgeCart,
                  }
                : undefined
            ),
        });
      }

      // Outer defensive works: moat ring, stake pits and the pitch ditch at the gate
      {
        const tiles: Array<{ gx: number; gy: number; kind: 'water' | 'bridge' | 'stakes' | 'pitch' }> = [];
        const gateRow = (gy: number) => gy >= CITADEL_RING.gateYStart - 1 && gy <= CITADEL_RING.gateYEnd + 1;
        if (hasDefense(state, 'moat')) {
          for (let gx = 12; gx <= 36; gx++) {
            for (let gy = 12; gy <= 36; gy++) {
              const off = Math.max(Math.abs(gx - 24), Math.abs(gy - 24));
              if (off < 11 || off > 12) continue;
              const onGateSide = gx >= 35 && gateRow(gy);
              tiles.push({ gx, gy, kind: onGateSide ? 'bridge' : 'water' });
            }
          }
        }
        if (hasDefense(state, 'stake_pits')) {
          for (let gx = 37; gx <= 38; gx++) {
            for (let gy = 19; gy <= 30; gy++) if (!gateRow(gy)) tiles.push({ gx, gy, kind: 'stakes' });
          }
        }
        if (hasDefense(state, 'pitch_ditch')) {
          for (let gy = CITADEL_RING.gateYStart - 1; gy <= CITADEL_RING.gateYEnd + 1; gy++) {
            tiles.push({ gx: 38, gy, kind: 'pitch' });
          }
        }
        for (const t of tiles) {
          if (!isGridVisible(t.gx, t.gy)) continue;
          drawQueue.push({
            depth: t.gx + t.gy - 0.9,
            draw: () => drawDefenseTile(ctx, t.gx, t.gy, t.kind, animNow),
          });
        }
      }

      // Civic plots (mill, bakery, orchard, dairy, brewery, inn, church)
      for (const cid of CIVIC_IDS) {
        const bp = STAGE1_BLUEPRINTS[`civic_${cid}`];
        if (!bp || !isGridVisible(bp.anchorGx, bp.anchorGy)) continue;
        const built = isCivicBuilt(state, cid);
        drawQueue.push({
          depth: bp.anchorGx + bp.anchorGy,
          draw: () =>
            drawCivicPlot(
              ctx,
              cid,
              bp,
              built,
              animNow,
              VISUAL_PALETTE.goldSelect,
              hoverStructIdRef.current === bp.id
            ),
        });
      }

      // Courtyard Storage Depot & Central Village Well
      {
        const depAnchor = stage1Anchor('storage_yard')!;
        if (isGridVisible(depAnchor.gx, depAnchor.gy)) {
          drawQueue.push({
            depth: depAnchor.gx + depAnchor.gy,
            draw: () =>
              drawStoneStorageDepot(
                ctx,
                depAnchor.gx,
                depAnchor.gy,
                state.resources,
                state.selectedStructureId === 'storage_yard' ||
                  clickedBuildingRef.current?.id === 'storage_yard',
                hoverStructIdRef.current === 'storage_yard',
                state.workshopInventory,
                state.logisticsCarriers,
                animNow,
                evacuationActive
              ),
          });
        }
        const wellAnchor = stage1Anchor('village_well')!;
        if (isGridVisible(wellAnchor.gx, wellAnchor.gy)) {
          drawQueue.push({
            depth: wellAnchor.gx + wellAnchor.gy,
            draw: () =>
              drawCourtyardWell(
                ctx,
                wellAnchor.gx,
                wellAnchor.gy,
                clickedBuildingRef.current?.id === 'village_well',
                hoverStructIdRef.current === 'village_well',
                animNow
              ),
          });
        }
      }

      // Proportionally scaled Village Houses (rendered dynamically according to builtHouses)
      const builtHouseCount = Math.min(
        RESIDENTIAL_HOUSE_IDS.length,
        Math.max(0, state.builtHouses ?? GAME_BALANCE.demographics.startingBuiltHouses)
      );
      for (const hid of RESIDENTIAL_HOUSE_IDS.slice(0, builtHouseCount)) {
        const anchor = stage1Anchor(hid);
        if (!anchor || !isGridVisible(anchor.gx, anchor.gy)) continue;
        drawQueue.push({
          depth: anchor.gx + anchor.gy,
          draw: () =>
            drawVillageHouse(
              ctx,
              anchor.gx,
              anchor.gy,
              clickedBuildingRef.current?.id === hid || state.selectedStructureId === hid,
              hoverStructIdRef.current === hid,
              animNow
            ),
        });
      }

      // =========================================================================
      // 4B. REAL STATEFUL LOGISTICS CARRIERS (Stockpiles only rise on arrival!)
      // =========================================================================
      const overrideT = workerOverrideTRef.current;
      if (overrideT !== null) {
        const workerState = computeQuarryWorkerFrame(animNow, overrideT);
        drawQueue.push({
          depth: workerState.gx + workerState.gy + 0.25,
          draw: () => drawQuarryWorker(ctx, workerState, animNow),
        });
      }

      for (const carrier of carriers) {
        if (overrideT !== null && carrier.kind === 'stone_miner') continue;
        if (!isGridVisible(carrier.gx, carrier.gy)) continue;
        drawQueue.push({
          depth: carrier.gx + carrier.gy + 0.22,
          draw: () => drawLogisticsCarrier(ctx, carrier, animNow),
        });
      }

      // Live Stateful Civilians & Outside Workers (work at stations in peace; sprint to Keep in siege)
      const activeHarvesters = Math.min(3, Math.ceil(farmWorkers / 7));
      let farmRendered = 0;
      let quarryRendered = 0;
      let lumberRendered = 0;
      let marketRendered = 0;

      for (const civ of state.civilians ?? []) {
        if (civ.state === 'dead' || civ.state === 'sheltered') continue;

        if (civ.state === 'working') {
          if (civ.role === 'farmer') {
            if (farmRendered >= activeHarvesters) continue;
            farmRendered++;
          } else if (civ.role === 'miner') {
            if (quarryRendered >= (quarryWorkers >= 2 ? 2 : quarryWorkers >= 1 ? 1 : 0)) continue;
            quarryRendered++;
          } else if (civ.role === 'lumberjack') {
            if (lumberRendered >= (lumberWorkers > 0 ? 1 : 0)) continue;
            lumberRendered++;
          } else if (civ.role === 'merchant') {
            if (marketRendered >= (marketWorkers > 0 ? 1 : 0)) continue;
            marketRendered++;
          } else if (civ.id === 'civ_smith_2' && forgeWorkers < 2) {
            continue;
          }
        }

        if (!isGridVisible(civ.gx, civ.gy)) continue;

        const running = civ.state === 'fleeing' && Math.hypot(civ.vx, civ.vy) > 0.1;
        const speedMult = civ.state === 'fleeing' ? 1.5 : 1.0;
        const velScreenX = civ.vx - civ.vy;
        const facing: 1 | -1 =
          Math.abs(velScreenX) > 0.05 ? (velScreenX >= 0 ? 1 : -1) : civ.panicSeed % 2 === 0 ? 1 : -1;
        const activeTool =
          civ.state === 'fleeing'
            ? undefined
            : civ.role === 'smith'
            ? forgeWorkers > 0
              ? civ.tool
              : undefined
            : civ.tool;

        drawQueue.push({
          depth: civ.gx + civ.gy + 0.24,
          draw: () =>
            drawCivilianEntity(
              ctx,
              civ,
              facing,
              running,
              activeTool,
              animNow * speedMult + civ.panicSeed * 190
            ),
        });
      }

      // =========================================================================
      // 4C. EXTRA PEACETIME COURTYARD LIFE & ROYAL STEWARD (sheltered during siege)
      // =========================================================================
      if (!evacuationActive) {
        const wellNorth = pingPongPath(WELL_PATH_NORTH, animNow / 12000);
        if (isGridVisible(wellNorth.gx, wellNorth.gy)) {
          drawQueue.push({
            depth: wellNorth.gx + wellNorth.gy + 0.2,
            draw: () =>
              drawIsoPerson(ctx, {
                gx: wellNorth.gx,
                gy: wellNorth.gy,
                facing: wellNorth.dx - wellNorth.dy >= 0 ? 1 : -1,
                tunic: '#0F766E',
                hat: '#F5EFE6',
                headgear: 'turban',
                walking: true,
                cargo: wellNorth.returning ? 'water_jar' : undefined,
                now: animNow + 60,
              }),
          });
        }

        const wellSouth = pingPongPath(WELL_PATH_SOUTH, animNow / 9500 + 0.35);
        if (isGridVisible(wellSouth.gx, wellSouth.gy)) {
          drawQueue.push({
            depth: wellSouth.gx + wellSouth.gy + 0.2,
            draw: () =>
              drawIsoPerson(ctx, {
                gx: wellSouth.gx,
                gy: wellSouth.gy,
                facing: wellSouth.dx - wellSouth.dy >= 0 ? 1 : -1,
                tunic: '#B45309',
                hat: '#FDE68A',
                headgear: 'cap',
                walking: true,
                cargo: wellSouth.returning ? 'water_jar' : 'basket',
                now: animNow + 190,
              }),
          });
        }

        for (let i = 0; i < DAILY_STROLLS.length; i++) {
          const st = DAILY_STROLLS[i];
          const pos = pingPongPath(st.pts, animNow / st.periodMs + st.phase);
          if (!isGridVisible(pos.gx, pos.gy)) continue;
          drawQueue.push({
            depth: pos.gx + pos.gy + 0.2,
            draw: () =>
              drawIsoPerson(ctx, {
                gx: pos.gx,
                gy: pos.gy,
                facing: pos.dx - pos.dy >= 0 ? 1 : -1,
                tunic: st.tunic,
                hat: st.hat,
                headgear: st.headgear,
                walking: true,
                cargo: st.cargo,
                now: animNow + i * 170,
              }),
          });
        }

        // The King standing in majesty on the Keep's top crimson-carpeted entrance dais (shelters inside during siege)
        if (isGridVisible(25.80, 24.48)) {
          drawQueue.push({
            depth: 25.80 + 24.48 + 0.30,
            draw: () => {
              const kp = gridToIsoLocal(25.80, 24.48);
              drawRoyalKing(ctx, kp.x, kp.y - 6.2, animNow);
            },
          });
        }
      }

      // Wall parapet sentries patrolling atop North & West 38px wall-walks behind battlements
      if (!hasActiveSiege) {
        const wallElev = CASTLE_ENGINEERING.elevationsPx.curtainWallDeck + 0.6;
        const northSentry = pingPongPath(NORTH_SENTRY_PATH, animNow / 18000);
        if (isGridVisible(northSentry.gx, northSentry.gy)) {
          drawQueue.push({
            depth: northSentry.gx + northSentry.gy + 0.65,
            draw: () =>
              drawWallParapetGuard(
                ctx,
                northSentry.gx,
                northSentry.gy,
                wallElev,
                animNow,
                northSentry.returning ? -1 : 1
              ),
          });
        }

        const westSentry = pingPongPath(WEST_SENTRY_PATH, animNow / 16000);
        if (isGridVisible(westSentry.gx, westSentry.gy)) {
          drawQueue.push({
            depth: westSentry.gx + westSentry.gy + 0.65,
            draw: () =>
              drawWallParapetGuard(
                ctx,
                westSentry.gx,
                westSentry.gy,
                wallElev,
                animNow + 200,
                westSentry.returning ? 1 : -1
              ),
          });
        }
      }

      // Barracks Courtyard Sparring Recruits (animated drill in peace time)
      if (!hasActiveSiege && isGridVisible(21.6, 20.6)) {
        const drillBeat = Math.sin(animNow * 0.012);
        const recruit1Pos = gridToIsoLocal(21.45 + drillBeat * 0.06, 20.5);
        const recruit2Pos = gridToIsoLocal(21.85 - drillBeat * 0.06, 20.78);
        drawQueue.push({
          depth: 21.45 + 20.5 + 0.25,
          draw: () =>
            drawSculptedHuman(ctx, {
              x: recruit1Pos.x,
              y: recruit1Pos.y,
              facing: 1,
              tunic: VISUAL_PALETTE.playerBanner,
              hat: '#CBD5E1',
              headgear: 'helm_conical',
              weapon: 'spear_shield',
              attackPhase: Math.max(0, drillBeat),
              now: animNow,
            }),
        });
        drawQueue.push({
          depth: 21.85 + 20.78 + 0.25,
          draw: () =>
            drawSculptedHuman(ctx, {
              x: recruit2Pos.x,
              y: recruit2Pos.y,
              facing: -1,
              tunic: '#1D4ED8',
              hat: '#EDE6D8',
              headgear: 'cap',
              weapon: 'scimitar_buckler',
              attackPhase: Math.max(0, -drillBeat),
              now: animNow + 320,
            }),
        });
      }

      // Combat / Garrison Units (archers perched atop curtain wall & gatehouse battlements; field troops grounded)
      let wallArcherIdx = 0;
      const wallElev = CASTLE_ENGINEERING.elevationsPx.curtainWallDeck + 0.6;
      const towerElev = CASTLE_ENGINEERING.elevationsPx.gateTowerDeck + 5;
      for (const u of state.units) {
        if (u.faction === 'player' && u.unitClass === 'archer') {
          const perch = getWallArcherGridPos(wallArcherIdx++);
          if (!isGridVisible(perch.gx, perch.gy)) continue;
          const perchElev = perch.onGateTower ? towerElev : wallElev;
          const archerDepth = perch.onGateTower
            ? perch.gx + perch.gy + 0.72
            : Math.floor(perch.gx) + Math.floor(perch.gy) + 0.72;
          drawQueue.push({
            depth: archerDepth,
            draw: () =>
              drawSimpleIsoUnit(ctx, u, perch.gx, perch.gy, animNow, perchElev, hasActiveSiege),
          });
        } else {
          const g = simPointToIsoGrid(u.x, u.y);
          if (!isGridVisible(g.gx, g.gy)) continue;
          drawQueue.push({
            depth: g.gx + g.gy + 0.12,
            draw: () => drawSimpleIsoUnit(ctx, u, g.gx, g.gy, animNow, 0, hasActiveSiege),
          });
        }
      }

      drawQueue.sort((a, b) => a.depth - b.depth);
      for (const item of drawQueue) {
        item.draw();
      }

      // Projectiles (feathered directional arrows & shadowed catapult boulders)
      for (const p of state.projectiles) {
        const g = simPointToIsoGrid(p.x, p.y);
        if (!isGridVisible(g.gx, g.gy)) continue;
        const tg = simPointToIsoGrid(p.targetX, p.targetY);
        const sg = simPointToIsoGrid(p.startX, p.startY);
        const iso = gridToIsoLocal(g.gx, g.gy);
        const tIso = gridToIsoLocal(tg.gx, tg.gy);
        const sIso = gridToIsoLocal(sg.gx, sg.gy);
        const arc = Math.sin(p.progress * Math.PI) * p.arcHeight * 0.65;

        ctx.fillStyle = 'rgba(18, 14, 10, 0.28)';
        ctx.beginPath();
        ctx.ellipse(iso.x, iso.y + 1, p.kind === 'boulder' ? 6 : 2.5, p.kind === 'boulder' ? 3 : 1.2, 0, 0, Math.PI * 2);
        ctx.fill();

        if (p.kind === 'boulder') {
          ctx.save();
          ctx.translate(iso.x, iso.y - arc);
          ctx.rotate(p.progress * 6);
          ctx.fillStyle = '#6B6254';
          ctx.beginPath();
          ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#9E9380';
          ctx.beginPath();
          ctx.arc(-1.6, -1.6, 2.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#3B332A';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        } else {
          const dx = tIso.x - sIso.x;
          const dy = (tIso.y - sIso.y) - Math.cos(p.progress * Math.PI) * p.arcHeight * 1.4;
          const ang = Math.atan2(dy, dx);
          ctx.save();
          ctx.translate(iso.x, iso.y - arc);
          ctx.rotate(ang);
          ctx.strokeStyle = '#E6C999';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-6, 0);
          ctx.lineTo(5, 0);
          ctx.stroke();
          ctx.fillStyle = '#CBD5E1';
          ctx.beginPath();
          ctx.moveTo(7, 0);
          ctx.lineTo(3.5, -1.8);
          ctx.lineTo(3.5, 1.8);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#DC2626';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(-6, -1.5);
          ctx.lineTo(-4, 0);
          ctx.lineTo(-6, 1.5);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Impact sparks, blood bursts, shockwave rings, embers, splinters & smoke plumes
      for (const pt of state.particles) {
        const isGroundDust = pt.kind === 'dust' && (pt.z ?? 0) < 5.5;
        if (isGroundDust || pt.kind === 'arrow_shard') continue;
        const g = simPointToIsoGrid(pt.x, pt.y);
        if (!isGridVisible(g.gx, g.gy)) continue;
        const iso = gridToIsoLocal(g.gx, g.gy);
        drawBattleParticle(ctx, pt, iso.x, iso.y);
      }
      ctx.globalAlpha = 1;

      ctx.restore();

      // 5A. Live Floating Delivery & Combat Texts (rendered crisp in screen space)
      for (const ft of state.floatingTexts) {
        const g =
          ft.gx !== undefined && ft.gy !== undefined
            ? { gx: ft.gx, gy: ft.gy }
            : simPointToIsoGrid(ft.x, ft.y);
        const iso = gridToIsoLocal(g.gx, g.gy);
        const rise = Math.max(0, 1.35 - ft.life) * 20;
        const sx =
          (iso.x - centerIso.x) * zoom + viewW * 0.5 + panRef.current.x;
        const sy =
          (iso.y - centerIso.y) * zoom +
          viewH * 0.5 +
          panRef.current.y -
          28 * zoom -
          rise;
        if (sx < -120 || sx > viewW + 120 || sy < -60 || sy > viewH + 60) continue;
        const alpha = Math.max(0, Math.min(1, ft.life * 1.15));
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.globalAlpha = alpha;
        ctx.font = '700 13px "IBM Plex Sans Arabic", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = 'rgba(16, 13, 10, 0.9)';
        ctx.strokeText(ft.text, sx, sy);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, sx, sy);
        ctx.restore();
      }

      // 5B. Click-only Building Name Label directly above clicked building
      if (clickedBuildingRef.current) {
        const cb = clickedBuildingRef.current;
        const iso = gridToIsoLocal(cb.gx, cb.gy);
        const screenX =
          (iso.x - centerIso.x) * zoom + viewW * 0.5 + panRef.current.x;
        const screenY =
          (iso.y - centerIso.y) * zoom + viewH * 0.5 + panRef.current.y - 46 * zoom;

        drawClampedArabicBanner(
          ctx,
          dpr,
          viewW,
          viewH,
          screenX,
          screenY,
          cb.label,
          '#D4A359'
        );
      }

      // 5C. Click-only Locked / Invalid Region Banner
      if (clickedBannerRef.current) {
        const cb = clickedBannerRef.current;
        const iso = gridToIsoLocal(cb.gx + 0.5, cb.gy + 0.5);
        const screenX =
          (iso.x - centerIso.x) * zoom + viewW * 0.5 + panRef.current.x;
        const screenY =
          (iso.y - centerIso.y) * zoom + viewH * 0.5 + panRef.current.y - 26;

        drawClampedArabicBanner(
          ctx,
          dpr,
          viewW,
          viewH,
          screenX,
          screenY,
          cb.text,
          '#E0A526'
        );
      }

      // Layer 8: Soft Cloud Shadows (<= 14% opacity) & Edge-to-Edge Birds (slower clouds, faster birds)
      drawCastleSkyAtmosphere(ctx, dpr, viewW, viewH, animNow);

      // 5D. North-up Cartographic Compass Crest matching WorldMapCanvas
      drawCastleNorthCompass(ctx, dpr, viewW);

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    const prewarmTimer = window.setTimeout(() => {
      const keepLvl = stateRef.current.structures.find((st) => st.id === 'keep_main')?.level ?? 1;
      const stg = Math.min(4, Math.max(1, keepLvl)) as 1 | 2 | 3 | 4;
      const activeSeed = stateRef.current.seed || 104729;
      const synced = getSyncedTerrain(activeSeed, stg);
      getCachedTerrainSurface(
        activeSeed,
        stg,
        !(zoomRef.current >= 0.85),
        synced,
        terrainCacheRef.current
      );
    }, 350);
    return () => {
      window.clearTimeout(prewarmTimer);
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      window.removeEventListener('resize', updateCanvasMetrics);
      window.removeEventListener('scroll', updateCanvasMetrics, true);
      canvas.removeEventListener('wheel', onNativeWheel);
    };
  }, [stateRef, wallRing, centerIso]);

  const screenToIsoLocal = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    canvasMetricsRef.current = {
      width: rect.width,
      height: rect.height,
      left: rect.left,
      top: rect.top,
    };
    const zoom = zoomRef.current;
    const sx = clientX - rect.left - rect.width * 0.5 - panRef.current.x;
    const sy = clientY - rect.top - rect.height * 0.5 - panRef.current.y;
    return {
      ix: sx / zoom + centerIso.x,
      iy: sy / zoom + centerIso.y,
    };
  };

  const findIsoInteractiveAt = (
    ix: number,
    iy: number
  ): { id: string; label: string; gx: number; gy: number; structure: CastleStructure | null } | null => {
    const structs = stateRef.current.structures;

    for (const defId of ['oil_gate', 'mangonel_west', 'mangonel_east'] as const) {
      const slot = DEFENSE_EMPLACEMENT_SLOTS[defId];
      const pos = gridToIsoLocal(slot.gx, slot.gy);
      const d = Math.hypot(ix - pos.x, iy - (pos.y - slot.elevPx - 8));
      if (d < 26) {
        const s = structs.find((item) => item.id === defId) ?? null;
        return {
          id: defId,
          label: s?.name ?? STAGE1_BUILDING_LABELS[defId] ?? defId,
          gx: slot.gx,
          gy: slot.gy,
          structure: s,
        };
      }
    }

    const builtHouseCount = Math.min(
      RESIDENTIAL_HOUSE_IDS.length,
      Math.max(0, stateRef.current.builtHouses ?? GAME_BALANCE.demographics.startingBuiltHouses)
    );
    const g = isoLocalToGrid(ix, iy);
    const tileBp = findBlueprintAtTile(Math.floor(g.gx), Math.floor(g.gy), builtHouseCount);
    if (tileBp) {
      const s = structs.find((item) => item.id === tileBp.id) ?? null;
      return {
        id: tileBp.id,
        label: s?.name ?? tileBp.labelAr,
        gx: tileBp.anchorGx,
        gy: tileBp.anchorGy,
        structure: s,
      };
    }

    let best: { id: string; label: string; gx: number; gy: number; structure: CastleStructure | null } | null = null;
    let bestDist = 48;

    for (const id of Object.keys(STAGE1_BLUEPRINTS)) {
      const anchor = stage1Anchor(id);
      if (!anchor) continue;
      if (id.startsWith('house_')) {
        const hIdx = Number(id.slice(6));
        if (!Number.isNaN(hIdx) && hIdx > builtHouseCount) continue;
      }
      if (isFreePlaceable(id) && !structs.some((st) => st.id === id && st.built)) continue;
      const bp = STAGE1_BLUEPRINTS[id];
      const elevOffset = bp ? Math.min(44, bp.heightPx * 0.35) : 16;
      const pos = gridToIsoLocal(anchor.gx, anchor.gy);
      const d = Math.hypot(ix - pos.x, iy - (pos.y - elevOffset));
      if (d < bestDist) {
        bestDist = d;
        const s = structs.find((item) => item.id === id) ?? null;
        best = {
          id,
          label: s?.name ?? STAGE1_BUILDING_LABELS[id] ?? id,
          gx: anchor.gx,
          gy: anchor.gy,
          structure: s,
        };
      }
    }

    if (!best) {
      for (const wt of wallRing) {
        const pos = gridToIsoLocal(wt.gx + 0.5, wt.gy + 0.5);
        const d = Math.hypot(ix - pos.x, iy - (pos.y - 18));
        if (d < 28) {
          const s = structs.find((item) => item.id === wt.structureId) ?? null;
          return {
            id: wt.structureId,
            label: s?.name ?? STAGE1_BUILDING_LABELS[wt.structureId] ?? 'السور الحجري',
            gx: wt.gx + 0.5,
            gy: wt.gy + 0.5,
            structure: s,
          };
        }
      }
    }

    return best;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    targetPanRef.current = null;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      originPanX: panRef.current.x,
      originPanY: panRef.current.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 4) {
        dragRef.current.moved = true;
      }
      const maxX = 1150 * Math.max(1, zoomRef.current);
      const maxY = 780 * Math.max(1, zoomRef.current);
      panRef.current = {
        x: Math.max(-maxX, Math.min(maxX, dragRef.current.originPanX + dx)),
        y: Math.max(-maxY, Math.min(maxY, dragRef.current.originPanY + dy)),
      };
      if (canvasRef.current) {
        canvasRef.current.style.cursor = 'grabbing';
      }
      return;
    }

    const iso = screenToIsoLocal(e.clientX, e.clientY);
    if (!iso) return;
    const grid = isoLocalToGrid(iso.ix, iso.iy);
    const gx = Math.floor(grid.gx);
    const gy = Math.floor(grid.gy);
    if (gx >= 0 && gx < ISO_GRID_SIZE && gy >= 0 && gy < ISO_GRID_SIZE) {
      hoverTileRef.current = { gx, gy };
    } else {
      hoverTileRef.current = null;
    }

    const hit = findIsoInteractiveAt(iso.ix, iso.iy);
    hoverStructIdRef.current = hit ? hit.id : null;
    if (canvasRef.current) {
      canvasRef.current.style.cursor = placingIdRef.current ? 'crosshair' : hit ? 'pointer' : 'grab';
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!wasMoved) {
      const iso = screenToIsoLocal(e.clientX, e.clientY);
      if (!iso) return;
      const keepLvl = stateRef.current.structures.find((st) => st.id === 'keep_main')?.level ?? 1;
      const activeStage = Math.min(4, Math.max(1, keepLvl)) as 1 | 2 | 3 | 4;
      const activeLookup = getSyncedTerrain(stateRef.current.seed || 104729, activeStage).lookup;
      const grid = isoLocalToGrid(iso.ix, iso.iy);
      const gx = Math.floor(grid.gx);
      const gy = Math.floor(grid.gy);
      const cell = activeLookup.get(`${gx},${gy}`);

      if (placingIdRef.current && onPlaceRef.current) {
        const pid = placingIdRef.current;
        const origin = placementOriginFromCursor(pid, gx, gy);
        const terrainCheck = origin
          ? footprintTerrainCheck(activeLookup, pid, origin)
          : { valid: false, reason: '' };
        if (!terrainCheck.valid) {
          setPlaceNotice(terrainCheck.reason);
          return;
        }
        setPlaceNotice('');
        onPlaceRef.current(gx, gy);
        return;
      }

      if (rallyModeRef.current && onPickRally) {
        const r = onPickRally(grid.gx, grid.gy);
        setRallyNotice(r.ok ? '' : r.reason ?? '');
        return;
      }

      const hit = findIsoInteractiveAt(iso.ix, iso.iy);
      if (hit) {
        clickedBannerRef.current = null;
        clickedBuildingRef.current = {
          id: hit.id,
          label: hit.label,
          gx: hit.gx,
          gy: hit.gy,
        };
        onSelectStructure(
          hit.structure
            ? hit.structure.id
            : hit.id === 'storage_yard' || hit.id.startsWith('house_')
            ? hit.id
            : null
        );
        return;
      }

      if (cell) {
        const v = validateTilePlacement(cell);
        if (!v.valid) {
          clickedBuildingRef.current = null;
          clickedBannerRef.current = { gx, gy, text: v.reason };
          onSelectStructure(null);
          return;
        }
      }

      clickedBannerRef.current = null;
      clickedBuildingRef.current = null;
      onSelectStructure(null);
    }
  };

  return (
    <div className="relative w-full h-full">
      {placingId && placeNotice && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 rounded-lg border border-[#FCA5A5]/60 bg-black/75 px-3 py-1.5 text-xs text-[#FCA5A5]">
          {placeNotice}
        </div>
      )}
      {rallyMode && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 rounded-lg border border-[#FBBF24]/60 bg-black/75 px-3 py-1.5 text-xs text-[#FDE68A]">
          {rallyNotice || 'وضع تحديد التجمع: انقر على أرض مفتوحة داخل الأسوار'}
        </div>
      )}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          hoverTileRef.current = null;
        }}
        className="w-full h-full block select-none touch-none"
      />

      {/* Smooth Camera Zoom & Return to Castle Controls */}
      <div
        className="ctl-dock pointer-events-auto absolute bottom-3 right-3 z-20 max-w-[calc(100%-24px)]"
        role="group"
        aria-label="التحكم في الكاميرا"
      >
        <button
          type="button"
          onClick={handleRecenter}
          title="الرجوع إلى القلعة"
          aria-label="الرجوع إلى القلعة"
          className="ctl command-btn-dark"
        >
          <LocateFixed className="w-4 h-4 text-[#E2B46C]" />
          <span className="hidden sm:inline">القلعة</span>
        </button>

        <span className="ctl-dock-sep" aria-hidden="true" />

        <button
          ref={zoomOutBtnRef}
          type="button"
          onClick={() => stepButtonZoom(-1)}
          aria-label="تصغير"
          title="تصغير"
          className="ctl ctl-icon command-btn-dark"
        >
          <ZoomOut className="w-4 h-4" />
        </button>

        <span ref={zoomLabelRef} dir="ltr" className="ctl-readout" aria-live="off">
          100%
        </span>

        <button
          ref={zoomInBtnRef}
          type="button"
          onClick={() => stepButtonZoom(1)}
          aria-label="تكبير"
          title="تكبير"
          className="ctl ctl-icon command-btn-dark"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});

function drawIsoDiamond(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  fill: string,
  stroke?: string
) {
  const top = gridToIsoLocal(gx, gy);
  const right = { x: top.x + ISO_TILE_W * 0.5, y: top.y + ISO_TILE_H * 0.5 };
  const bottom = { x: top.x, y: top.y + ISO_TILE_H };
  const left = { x: top.x - ISO_TILE_W * 0.5, y: top.y + ISO_TILE_H * 0.5 };

  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.lineTo(left.x, left.y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

function drawIsoTerrainGrid(
  ctx: CanvasRenderingContext2D,
  cells: IsoTerrainCell[],
  lookup: Map<string, IsoTerrainCell>,
  zoom: number
) {
  const showGridLines = zoom >= 0.85;
  for (const cell of cells) {
    const hash = ((cell.gx * 73856093) ^ (cell.gy * 19349663)) >>> 0;
    const inClearing = isCastleClearingIso(cell.gx, cell.gy);
    let color = '#D3B676'; // Desert
    if (cell.kind === 'courtyard') color = hash % 3 === 0 ? '#CEBF9E' : '#C5B69A';
    else if (cell.kind === 'rock') color = hash % 2 === 0 ? '#A3915F' : '#968454';
    else if (cell.kind === 'mount') color = hash % 2 === 0 ? '#857B6D' : '#776E61';
    else if (cell.kind === 'forest') color = hash % 2 === 0 ? '#4F7A37' : '#466E2F';
    else if (cell.kind === 'fertile') color = hash % 2 === 0 ? '#8AA550' : '#7F9B47';
    else if (cell.kind === 'water') color = cell.worldShore ? '#4D97AC' : '#2F6784';
    else if (cell.kind === 'road') color = '#B08547';
    else if (cell.kind === 'bridge') color = '#7C5A34';
    else if (cell.kind === 'sand') color = hash % 2 === 0 ? '#D3B676' : '#C8AA69';

    drawIsoDiamond(
      ctx,
      cell.gx,
      cell.gy,
      color,
      showGridLines ? 'rgba(35, 29, 21, 0.14)' : undefined
    );

    const p = gridToIsoLocal(cell.gx + 0.5, cell.gy + 0.5);

    if (cell.kind === 'courtyard' && showGridLines) {
      ctx.strokeStyle = 'rgba(90, 76, 56, 0.22)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(p.x - 10, p.y);
      ctx.lineTo(p.x + 10, p.y);
      ctx.moveTo(p.x, p.y - 4);
      ctx.lineTo(p.x, p.y + 4);
      ctx.stroke();
    } else if (cell.kind === 'fertile' && !cell.worldRes) {
      // Plain: 0-3 subtle grass tufts, occasional light flowers (0-2)
      const grassCount = hash % 4;
      if (grassCount > 0) {
        ctx.strokeStyle = '#5B7C2E';
        ctx.lineWidth = 1.25;
        for (let gi = 0; gi < grassCount; gi++) {
          const ox = -6 + ((hash >> (gi * 3)) % 12);
          const oy = -1 + ((hash >> (gi * 2 + 1)) % 4);
          ctx.beginPath();
          ctx.moveTo(p.x + ox, p.y + oy);
          ctx.lineTo(p.x + ox + (gi % 2 === 0 ? -1.8 : 1.8), p.y + oy - 3.6);
          ctx.stroke();
        }
      }
      if (hash % 6 === 0) {
        ctx.fillStyle = hash % 12 === 0 ? '#FDE047' : '#F8FAFC';
        ctx.fillRect(p.x + 4, p.y - 2, 2.2, 2.2);
        if (hash % 18 === 0) {
          ctx.fillRect(p.x - 5, p.y + 1, 2, 2);
        }
      }
    } else if (cell.kind === 'sand' && hash % 6 === 0) {
      // Pure desert ripples ONLY (zero oak, pine, flowers, or reeds)
      ctx.strokeStyle = 'rgba(148, 118, 74, 0.36)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(p.x - 6, p.y + 1);
      ctx.quadraticCurveTo(p.x, p.y - 1, p.x + 6, p.y + 1);
      ctx.stroke();
    } else if (cell.kind === 'rock' && hash % 4 === 0) {
      ctx.strokeStyle = 'rgba(55, 48, 38, 0.34)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(p.x - 6, p.y);
      ctx.lineTo(p.x + 2, p.y + 2);
      ctx.lineTo(p.x + 6, p.y - 1);
      ctx.stroke();
      // Stone boulders strictly forbidden inside castle clearing (16..32) or over resources
      if (hash % 8 === 0 && !inClearing && !cell.worldRes) {
        ctx.fillStyle = '#786F61';
        ctx.beginPath();
        ctx.ellipse(p.x - 3, p.y - 1, 4.2, 2.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (cell.kind === 'water') {
      // 3-step sandy shoreline rim where land borders water
      const nW = lookup.get(`${cell.gx - 1},${cell.gy}`);
      const nN = lookup.get(`${cell.gx},${cell.gy - 1}`);
      const nE = lookup.get(`${cell.gx + 1},${cell.gy}`);
      const nS = lookup.get(`${cell.gx},${cell.gy + 1}`);
      ctx.strokeStyle = '#D3C08C';
      ctx.lineWidth = 2.1;
      if (nN && nN.kind !== 'water' && nN.kind !== 'bridge') {
        const a = gridToIsoLocal(cell.gx, cell.gy);
        const b = gridToIsoLocal(cell.gx + 1, cell.gy);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      if (nW && nW.kind !== 'water' && nW.kind !== 'bridge') {
        const a = gridToIsoLocal(cell.gx, cell.gy);
        const b = gridToIsoLocal(cell.gx, cell.gy + 1);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      if (nE && nE.kind !== 'water' && nE.kind !== 'bridge') {
        const a = gridToIsoLocal(cell.gx + 1, cell.gy);
        const b = gridToIsoLocal(cell.gx + 1, cell.gy + 1);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      if (nS && nS.kind !== 'water' && nS.kind !== 'bridge') {
        const a = gridToIsoLocal(cell.gx, cell.gy + 1);
        const b = gridToIsoLocal(cell.gx + 1, cell.gy + 1);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      if (hash % 3 === 0) {
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(p.x - 5, p.y);
        ctx.lineTo(p.x + 5, p.y + 2);
        ctx.stroke();
      }
    } else if (cell.kind === 'road') {
      const top = gridToIsoLocal(cell.gx + 0.2, cell.gy + 0.38);
      const end = gridToIsoLocal(cell.gx + 0.85, cell.gy + 0.38);
      const top2 = gridToIsoLocal(cell.gx + 0.2, cell.gy + 0.66);
      const end2 = gridToIsoLocal(cell.gx + 0.85, cell.gy + 0.66);
      ctx.strokeStyle = 'rgba(92, 66, 32, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(end.x, end.y);
      ctx.moveTo(top2.x, top2.y);
      ctx.lineTo(end2.x, end2.y);
      ctx.stroke();
    } else if (cell.kind === 'bridge') {
      for (const offset of [0.22, 0.48, 0.74]) {
        const p1 = gridToIsoLocal(cell.gx + offset, cell.gy + 0.14);
        const p2 = gridToIsoLocal(cell.gx + offset, cell.gy + 0.86);
        ctx.strokeStyle = '#52381E';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
      const r1a = gridToIsoLocal(cell.gx, cell.gy + 0.08);
      const r1b = gridToIsoLocal(cell.gx + 1, cell.gy + 0.08);
      ctx.strokeStyle = '#422C16';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(r1a.x, r1a.y - 3);
      ctx.lineTo(r1b.x, r1b.y - 3);
      ctx.stroke();
    }
  }
}

/**
 * Draws the exact w×h tile blueprint outline for selected/hovered structures.
 */
function drawBlueprintFootprintHighlight(
  ctx: CanvasRenderingContext2D,
  bp: BuildingBlueprint,
  strokeColor: string
) {
  const n = gridToIsoLocal(bp.minGx, bp.minGy);
  const e = gridToIsoLocal(bp.minGx + bp.w, bp.minGy);
  const s = gridToIsoLocal(bp.minGx + bp.w, bp.minGy + bp.h);
  const w = gridToIsoLocal(bp.minGx, bp.minGy + bp.h);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(n.x, n.y);
  ctx.lineTo(e.x, e.y);
  ctx.lineTo(s.x, s.y);
  ctx.lineTo(w.x, w.y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(224, 165, 38, 0.14)';
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2.1;
  ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.restore();
}

function drawBlueprintPlinth(
  ctx: CanvasRenderingContext2D,
  bp: BuildingBlueprint,
  topColor: string,
  leftColor: string,
  rightColor: string,
  outlineColor?: string,
  heightPx: number = CASTLE_ENGINEERING.elevationsPx.foundationPlinth
) {
  drawIsoPrism(
    ctx,
    bp.anchorGx,
    bp.anchorGy,
    bp.w - 0.08,
    bp.h - 0.08,
    heightPx,
    topColor,
    leftColor,
    rightColor,
    outlineColor
  );
}

/**
 * Tile-based roads: cobbled streets inside the walls (Royal Avenue, keep plaza,
 * district lanes) and packed-earth cart tracks outside the gate.
 */
function drawLogisticsRoads(ctx: CanvasRenderingContext2D) {
  const rnd = (gx: number, gy: number, k: number) => {
    const v = Math.sin(gx * 127.1 + gy * 311.7 + k * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const diamondPath = (gx: number, gy: number, inset = 0) => {
    const t = gridToIsoLocal(gx, gy);
    const hw = ISO_TILE_W * 0.5 - inset * 2;
    const hh = ISO_TILE_H * 0.5 - inset;
    ctx.beginPath();
    ctx.moveTo(t.x, t.y + inset);
    ctx.lineTo(t.x + hw, t.y + ISO_TILE_H * 0.5);
    ctx.lineTo(t.x, t.y + ISO_TILE_H - inset);
    ctx.lineTo(t.x - hw, t.y + ISO_TILE_H * 0.5);
    ctx.closePath();
    void hh;
  };
  const has = (set: ReadonlySet<string>, gx: number, gy: number) => set.has(`${gx},${gy}`);

  // Outside: dirt cart tracks
  OUTSIDE_ROAD_TILES.forEach((key) => {
    const [gx, gy] = key.split(',').map(Number);
    diamondPath(gx, gy);
    ctx.fillStyle = rnd(gx, gy, 1) > 0.5 ? 'rgba(150,112,64,0.88)' : 'rgba(138,102,58,0.88)';
    ctx.fill();
    const t = gridToIsoLocal(gx, gy);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = `rgba(${90 + rnd(gx, gy, i) * 30},${66 + rnd(gx, gy, i + 9) * 20},40,0.45)`;
      ctx.fillRect(
        t.x + (rnd(gx, gy, i + 3) - 0.5) * ISO_TILE_W * 0.5,
        t.y + ISO_TILE_H * (0.25 + rnd(gx, gy, i + 5) * 0.5),
        2.2,
        1.4
      );
    }
  });

  // Inside: cobbled paving with stone curbs on the open sides
  COURTYARD_PAVED_TILES.forEach((key) => {
    const [gx, gy] = key.split(',').map(Number);
    diamondPath(gx, gy);
    const l = 0.5 + rnd(gx, gy, 2) * 0.12;
    ctx.fillStyle = `rgb(${Math.round(172 * l * 1.5)},${Math.round(160 * l * 1.5)},${Math.round(140 * l * 1.5)})`;
    ctx.fill();
    const t = gridToIsoLocal(gx, gy);
    ctx.strokeStyle = 'rgba(70,60,48,0.32)';
    ctx.lineWidth = 0.7;
    for (let r = 1; r <= 3; r++) {
      const yy = t.y + (ISO_TILE_H * r) / 4;
      const half = ISO_TILE_W * 0.5 * (1 - Math.abs(r - 2) / 2) * (r === 2 ? 1 : 0.5);
      ctx.beginPath();
      ctx.moveTo(t.x - half, yy);
      ctx.lineTo(t.x + half, yy);
      ctx.stroke();
    }
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = 'rgba(60,52,42,0.25)';
      ctx.fillRect(t.x + (rnd(gx, gy, i + 7) - 0.5) * ISO_TILE_W * 0.45, t.y + ISO_TILE_H * (0.3 + rnd(gx, gy, i) * 0.4), 2, 1.2);
    }
    // curbs
    const hw = ISO_TILE_W * 0.5;
    const hh = ISO_TILE_H * 0.5;
    const edges: Array<[number, number, number, number, number, number]> = [
      [gx, gy - 1, t.x, t.y, t.x + hw, t.y + hh], // north-east edge
      [gx + 1, gy, t.x + hw, t.y + hh, t.x, t.y + ISO_TILE_H], // south-east edge
      [gx, gy + 1, t.x, t.y + ISO_TILE_H, t.x - hw, t.y + hh], // south-west edge
      [gx - 1, gy, t.x - hw, t.y + hh, t.x, t.y], // north-west edge
    ];
    ctx.strokeStyle = 'rgba(214,204,182,0.7)';
    ctx.lineWidth = 1.6;
    for (const [nx, ny, x1, y1, x2, y2] of edges) {
      if (has(COURTYARD_PAVED_TILES, nx, ny)) continue;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  });
  void FORGE_TO_DEPOT_PATH;
}

function drawRallyBanner(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  now: number,
  highlight: boolean
) {
  const p = gridToIsoLocal(gx, gy);
  const pulse = 0.5 + Math.sin(now * 0.004) * 0.5;
  ctx.save();
  ctx.strokeStyle = highlight ? 'rgba(253,230,138,0.9)' : 'rgba(251,191,36,0.55)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, 30 + pulse * 3, 15 + pulse * 1.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(251,191,36,0.14)';
  ctx.fill();
  // standard: wooden pole + crimson pennon with gold finial
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 1, 6, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6B4A2B';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x, p.y - 40);
  ctx.stroke();
  const wave = Math.sin(now * 0.006) * 2.2;
  ctx.fillStyle = '#B91C1C';
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - 39);
  ctx.quadraticCurveTo(p.x + 11, p.y - 40 + wave, p.x + 20, p.y - 34 + wave);
  ctx.lineTo(p.x + 12, p.y - 30 + wave * 0.6);
  ctx.lineTo(p.x + 20, p.y - 26 + wave);
  ctx.quadraticCurveTo(p.x + 10, p.y - 27 + wave, p.x, p.y - 24);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#FBBF24';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#FBBF24';
  ctx.beginPath();
  ctx.arc(p.x, p.y - 41, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawUnlockedBoundary(ctx: CanvasRenderingContext2D, stage: 1 | 2 | 3 | 4) {
  const { min, max } = getUnlockedBounds(stage);
  const n = gridToIsoLocal(min, min);
  const e = gridToIsoLocal(max + 1, min);
  const s = gridToIsoLocal(max + 1, max + 1);
  const w = gridToIsoLocal(min, max + 1);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(n.x, n.y);
  ctx.lineTo(e.x, e.y);
  ctx.lineTo(s.x, s.y);
  ctx.lineTo(w.x, w.y);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(212, 163, 89, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawEnvironmentProps(
  ctx: CanvasRenderingContext2D,
  now: number,
  cullMinX: number,
  cullMaxX: number,
  cullMinY: number,
  cullMaxY: number,
  terrain: SyncedTerrainStageData
) {
  // 1. Animated water shimmer lines moving smoothly along water channels
  ctx.lineWidth = 1.2;
  for (const wc of terrain.waterCells) {
    if ((wc.gx + wc.gy) % 2 !== 0) continue;
    const shift = ((now * 0.00075 + wc.gx * 0.37) % 1) * 0.55;
    const p = gridToIsoLocal(wc.gx + 0.5, wc.gy + 0.35 + shift);
    if (p.x < cullMinX || p.x > cullMaxX || p.y < cullMinY || p.y > cullMaxY) continue;

    ctx.strokeStyle = 'rgba(226, 244, 252, 0.36)';
    ctx.beginPath();
    ctx.moveTo(p.x - 7, p.y);
    ctx.lineTo(p.x + 7, p.y + 2.5);
    ctx.stroke();
  }

  // 2. River & Lake Reeds strictly clear of desert neighbors
  ctx.strokeStyle = '#4B6329';
  ctx.lineWidth = 1.3;
  for (const rc of terrain.reedCells) {
    const reed = gridToIsoLocal(rc.gx + 0.22, rc.gy + 0.72);
    if (reed.x < cullMinX || reed.x > cullMaxX || reed.y < cullMinY || reed.y > cullMaxY) continue;
    ctx.beginPath();
    ctx.moveTo(reed.x, reed.y);
    ctx.lineTo(reed.x - 1, reed.y - 6);
    ctx.moveTo(reed.x + 3, reed.y + 1);
    ctx.lineTo(reed.x + 4, reed.y - 5);
    ctx.stroke();
  }
}

function drawSyncedSupplyBarge(ctx: CanvasRenderingContext2D, bargeCell: IsoTerrainCell, now: number) {
  const bargePos = gridToIsoLocal(bargeCell.gx + 0.5, bargeCell.gy + 0.45);
  const bob = Math.sin(now * 0.0024) * 1.4;
  ctx.save();
  ctx.translate(bargePos.x, bargePos.y + bob);
  ctx.strokeStyle = 'rgba(214, 238, 245, 0.42)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(0, 3, 18, 7.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#5E3E22';
  ctx.beginPath();
  ctx.moveTo(-15, -2);
  ctx.lineTo(0, 5);
  ctx.lineTo(15, -2);
  ctx.lineTo(11, -7);
  ctx.lineTo(-11, -7);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#3B2514';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#9C7349';
  ctx.beginPath();
  ctx.moveTo(-11, -4);
  ctx.lineTo(0, 1);
  ctx.lineTo(11, -4);
  ctx.lineTo(0, -8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#B45309';
  ctx.fillRect(-5, -8, 5, 4);
  ctx.fillStyle = '#E0A526';
  ctx.fillRect(1, -7.5, 4, 3.5);
  ctx.strokeStyle = '#6B4226';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -5);
  ctx.lineTo(0, -21);
  ctx.stroke();
  ctx.fillStyle = '#EDE6D8';
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(9, -15);
  ctx.lineTo(0, -11);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCourtyardLanternPost(ctx: CanvasRenderingContext2D, lx: number, ly: number, now: number) {
  const lp = gridToIsoLocal(lx, ly);
  ctx.fillStyle = '#52493D';
  ctx.fillRect(lp.x - 1.3, lp.y - 11, 2.6, 11);
  const glow = 0.65 + Math.sin(now * 0.008 + lx) * 0.2;
  ctx.fillStyle = `rgba(251, 191, 36, ${glow})`;
  ctx.beginPath();
  ctx.arc(lp.x, lp.y - 12, 2.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawIsoForestTree(
  ctx: CanvasRenderingContext2D,
  tree: SyncedTerrainStageData['forestCells'][number],
  now: number
) {
  const p = gridToIsoLocal(tree.gx, tree.gy);
  const s = tree.scale;
  const sway = Math.sin(now * 0.002 + tree.gx * 1.7 + tree.gy) * 1.35; // Crown-only gentle sway (1-2px)

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(s, s);

  ctx.fillStyle = 'rgba(18, 16, 14, 0.28)';
  ctx.beginPath();
  ctx.ellipse(4, 3, 10.5, 4.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stationary sturdy trunk (#5B3D23)
  ctx.fillStyle = '#5B3D23';
  ctx.fillRect(-2.1, -14, 4.2, 15);

  if (tree.kind === 'pine') {
    for (let tier = 0; tier < 3; tier++) {
      const tyBase = -10 - tier * 7;
      const wSpan = 10.5 - tier * 2.4;
      const tierSway = sway * (0.4 + tier * 0.3);
      ctx.fillStyle = tier === 0 ? '#2F6130' : tier === 1 ? '#3D7836' : '#4D8A3C';
      ctx.beginPath();
      ctx.moveTo(-wSpan + tierSway * 0.3, tyBase);
      ctx.lineTo(tierSway, tyBase - 12);
      ctx.lineTo(wSpan + tierSway * 0.3, tyBase);
      ctx.closePath();
      ctx.fill();
    }
  } else if (tree.kind === 'cypress') {
    ctx.fillStyle = '#2B4C22';
    ctx.beginPath();
    ctx.ellipse(sway * 0.5, -21, 5.2, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#436B32';
    ctx.beginPath();
    ctx.ellipse(-1.2 + sway * 0.6, -22, 2.8, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#3F7430';
    ctx.beginPath();
    ctx.arc(-4 + sway * 0.6, -17, 8.4, 0, Math.PI * 2);
    ctx.arc(4 + sway * 0.6, -16, 7.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#5B9440';
    ctx.beginPath();
    ctx.arc(sway * 0.8, -23, 8.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#75AE56';
    ctx.beginPath();
    ctx.arc(-2 + sway * 0.9, -25, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawIsoDesertPalm(ctx: CanvasRenderingContext2D, pc: IsoTerrainCell, now: number) {
  const p = gridToIsoLocal(pc.gx + 0.5, pc.gy + 0.5);
  const sway = Math.sin(now * 0.0021 + pc.gx) * 1.4;
  ctx.save();

  ctx.fillStyle = 'rgba(18, 16, 14, 0.22)';
  ctx.beginPath();
  ctx.ellipse(p.x + 4, p.y + 3, 8.5, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#5B3D23';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p.x, p.y + 1);
  ctx.quadraticCurveTo(p.x + 4, p.y - 11, p.x + 2 + sway * 0.4, p.y - 22);
  ctx.stroke();

  const crownX = p.x + 2 + sway * 0.4;
  const crownY = p.y - 22;
  ctx.strokeStyle = '#4F772D';
  ctx.lineWidth = 2.2;
  for (const [fx, fy] of [
    [-11, 2],
    [-8, -7],
    [0, -9],
    [9, -6],
    [11, 3],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(crownX, crownY);
    ctx.quadraticCurveTo(crownX + fx * 0.55, crownY + fy - 3, crownX + fx + sway * 0.5, crownY + fy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSyncedIsoResourceDeposit(ctx: CanvasRenderingContext2D, rc: IsoTerrainCell, now: number) {
  if (!rc.worldRes) return;
  const p = gridToIsoLocal(rc.gx + 0.5, rc.gy + 0.5);
  const spec = WORLD_RESOURCE_BY_ID[rc.worldRes];
  if (!spec) return;

  ctx.save();

  if (rc.worldRes === 'wheat') {
    const sway = Math.sin(now * 0.003 + rc.gx) * 1.1;
    // Wooden fence border around wheat plot
    ctx.strokeStyle = '#78502A';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(p.x - 9, p.y - 2, 18, 7);
    ctx.strokeStyle = '#EAB308';
    ctx.lineWidth = 1.4;
    for (let sx = -6; sx <= 6; sx += 3) {
      ctx.beginPath();
      ctx.moveTo(p.x + sx, p.y + 3);
      ctx.lineTo(p.x + sx + sway, p.y - 6);
      ctx.stroke();
    }
  } else if (rc.worldRes === 'horse') {
    // 2 grazing horses
    for (const [ox, oy, tint] of [
      [-5, -1, '#78350F'],
      [4, 2, '#4A2B14'],
    ] as const) {
      const graze = Math.sin(now * 0.0022 + rc.gx + ox) * 0.9;
      ctx.fillStyle = 'rgba(18,16,14,0.22)';
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy + 4, 5.5, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = tint;
      ctx.fillRect(p.x + ox - 4, p.y + oy - 3, 7.5, 4);
      ctx.fillRect(p.x + ox + 2.5, p.y + oy - 5.5 + graze, 2.5, 3);
      ctx.fillRect(p.x + ox - 3.5, p.y + oy + 1, 1.3, 2.6);
      ctx.fillRect(p.x + ox + 1.8, p.y + oy + 1, 1.3, 2.6);
    }
  } else if (rc.worldRes === 'iron' || rc.worldRes === 'gold') {
    // Mine opening + red/yellow veins
    ctx.fillStyle = '#3B342D';
    ctx.beginPath();
    ctx.arc(p.x, p.y + 3, 6, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = rc.worldRes === 'gold' ? '#FBBF24' : '#F87171';
    ctx.fillRect(p.x - 5.5, p.y + 1, 3, 2.2);
    ctx.fillRect(p.x + 2.5, p.y + 1.5, 2.8, 2);
  } else if (rc.worldRes === 'salt') {
    // White evaporation salt pans
    ctx.fillStyle = 'rgba(248, 250, 252, 0.82)';
    ctx.fillRect(p.x - 9, p.y - 3, 8, 5);
    ctx.fillRect(p.x + 1, p.y - 1, 8, 5);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(p.x - 9, p.y - 3, 8, 5);
  } else if (rc.worldRes === 'clay') {
    ctx.fillStyle = '#8C4B28';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 2, 9.5, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#B86A3D';
    ctx.beginPath();
    ctx.ellipse(p.x - 1, p.y + 1, 5.5, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (rc.worldRes === 'fish') {
    const r = 4 + ((now * 0.008 + rc.gy) % 6);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.48)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 2, r * 1.4, r * 0.65, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Small fishing skiff + jumping fish
    ctx.fillStyle = '#5B3D23';
    ctx.beginPath();
    ctx.moveTo(p.x - 6, p.y + 2);
    ctx.lineTo(p.x + 6, p.y + 2);
    ctx.lineTo(p.x + 3.5, p.y + 5);
    ctx.lineTo(p.x - 3.5, p.y + 5);
    ctx.closePath();
    ctx.fill();
    const jp = (now * 0.0012 + rc.gx * 0.4) % 2.2;
    if (jp < 0.75) {
      const arc = Math.sin((jp / 0.75) * Math.PI) * 7.5;
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.ellipse(p.x + (jp - 0.37) * 8, p.y - arc - 1, 3, 1.3, 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (rc.worldRes === 'stone') {
    ctx.fillStyle = '#A8A095';
    ctx.fillRect(p.x - 7, p.y - 2, 6, 4.2);
    ctx.fillStyle = '#D6D0C4';
    ctx.fillRect(p.x - 1, p.y - 4.5, 6.5, 4.4);
  } else if (rc.worldRes === 'wood') {
    // Cut logs & stacked timber pile
    ctx.fillStyle = '#5B3D23';
    ctx.fillRect(p.x - 7, p.y + 0.5, 11, 3.2);
    ctx.fillStyle = '#7A5230';
    ctx.fillRect(p.x - 5.5, p.y - 2.6, 9.5, 2.9);
    ctx.fillStyle = '#C79F69';
    ctx.fillRect(p.x + 4, p.y + 0.7, 1.6, 2.6);
  }

  // Resource emblem badge for territory resources clear of citadel walls (16..32)
  if ((rc.gx < 16 || rc.gx > 32 || rc.gy < 16 || rc.gy > 32) && (rc.gx + rc.gy) % 2 === 0) {
    const by = rc.kind === 'mount' ? p.y - 28 : p.y - 14;
    ctx.fillStyle = 'rgba(17, 13, 10, 0.88)';
    ctx.beginPath();
    ctx.arc(p.x, by, 7.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = spec.color;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.fillStyle = spec.color;
    ctx.font = '700 8.5px "IBM Plex Sans Arabic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.letter, p.x, by + 0.5);
  }

  ctx.restore();
}

function drawGrazingSheep(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  phase: number,
  now: number
) {
  const p = gridToIsoLocal(gx, gy);
  const bob = Math.sin(now * 0.003 + phase) * 0.6;
  ctx.save();
  ctx.fillStyle = 'rgba(18, 16, 14, 0.22)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 2, 4.2, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#F5F2EB';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 1 + bob, 4.2, 2.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3E2723';
  ctx.fillRect(p.x + 2.8, p.y - 2.4 + bob, 2, 2);
  ctx.restore();
}

function drawCastleSkyAtmosphere(
  ctx: CanvasRenderingContext2D,
  dpr: number,
  viewW: number,
  viewH: number,
  now: number
) {
  ctx.save();
  ctx.scale(dpr, dpr);

  // 4 slow drifting cloud shadows (< 20% opacity: 0.13)
  ctx.fillStyle = 'rgba(12, 10, 8, 0.13)';
  for (let i = 0; i < 4; i++) {
    const cx = (((now * (0.012 + i * 0.002) + i * 280) % (viewW + 260)) - 130);
    const cy = 65 + ((i * 155) % Math.max(120, viewH - 130));
    ctx.beginPath();
    ctx.ellipse(cx, cy, 92 + (i % 2) * 28, 32 + (i % 3) * 9, 0.16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Flock of 5 gliding V-wing birds moving faster than clouds edge-to-edge above UI
  const flockX = ((now * 0.032) % (viewW + 180)) - 90;
  const flockY = 74 + Math.sin(now * 0.0008) * 24;
  ctx.strokeStyle = 'rgba(26, 20, 15, 0.68)';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  for (let b = 0; b < 5; b++) {
    const bx = flockX - b * 15 - (b % 2) * 6;
    const by = flockY + (b - 2) * 10 + Math.sin(now * 0.006 + b) * 2;
    const flap = Math.sin(now * 0.012 + b * 0.9) * 3.4;
    ctx.beginPath();
    ctx.moveTo(bx - 6, by + flap);
    ctx.quadraticCurveTo(bx - 2.2, by - 2.6, bx, by);
    ctx.quadraticCurveTo(bx + 2.2, by - 2.6, bx + 6, by + flap);
    ctx.stroke();
  }

  ctx.restore();
}

function drawIsoMountainPeak(ctx: CanvasRenderingContext2D, cell: IsoTerrainCell) {
  const p = gridToIsoLocal(cell.gx + 0.5, cell.gy + 0.5);
  const hash = ((cell.gx * 73856093) ^ (cell.gy * 19349663)) >>> 0;
  const peakH = 24 + (hash % 12);
  const baseW = 24 + (hash % 4);
  const baseD = 12 + (hash % 3);

  ctx.save();

  // Soft directional mountain shadow cast SE
  ctx.fillStyle = 'rgba(18, 15, 12, 0.28)';
  ctx.beginPath();
  ctx.ellipse(p.x + 6, p.y + 4, baseW * 0.9, baseD * 0.85, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Sunlit western/left face (#A39A8B)
  ctx.fillStyle = '#A39A8B';
  ctx.beginPath();
  ctx.moveTo(p.x - baseW, p.y + 2);
  ctx.lineTo(p.x, p.y - peakH);
  ctx.lineTo(p.x, p.y + baseD);
  ctx.closePath();
  ctx.fill();

  // Shadowed eastern/right face (#746D63)
  ctx.fillStyle = '#746D63';
  ctx.beginPath();
  ctx.moveTo(p.x + baseW, p.y + 2);
  ctx.lineTo(p.x, p.y - peakH);
  ctx.lineTo(p.x, p.y + baseD);
  ctx.closePath();
  ctx.fill();

  // Snow cap strictly top 30% of mountains ONLY (#FBF8F0)
  const snowRatio = 0.3;
  const leftSnowX = p.x - baseW * snowRatio;
  const rightSnowX = p.x + baseW * snowRatio;
  const snowY = p.y - peakH + (peakH + 2) * snowRatio;
  const centerSnowY = p.y - peakH + (peakH + baseD) * snowRatio;

  ctx.fillStyle = '#FBF8F0';
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - peakH);
  ctx.lineTo(leftSnowX, snowY);
  ctx.lineTo(p.x, centerSnowY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#EAE4D7';
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - peakH);
  ctx.lineTo(rightSnowX, snowY);
  ctx.lineTo(p.x, centerSnowY);
  ctx.closePath();
  ctx.fill();

  // Metallic mineral glint for synced gold/iron mountains
  if (cell.worldRes === 'gold' || cell.worldRes === 'iron') {
    ctx.fillStyle = cell.worldRes === 'gold' ? '#FBBF24' : '#F87171';
    ctx.fillRect(p.x - 5, p.y - 6, 3, 2.2);
    ctx.fillRect(p.x + 2, p.y - 3, 2.5, 2);
  }

  // Sharp ridge crest outline
  ctx.strokeStyle = 'rgba(34, 29, 24, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(p.x - baseW, p.y + 2);
  ctx.lineTo(p.x, p.y - peakH);
  ctx.lineTo(p.x + baseW, p.y + 2);
  ctx.stroke();

  ctx.restore();
}

function drawCastleNorthCompass(
  ctx: CanvasRenderingContext2D,
  dpr: number,
  viewW: number
) {
  void viewW;
  ctx.save();
  ctx.scale(dpr, dpr);
  const cx = 32;
  const cy = 32;

  ctx.fillStyle = 'rgba(20, 16, 13, 0.84)';
  ctx.strokeStyle = 'rgba(212, 163, 89, 0.42)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Gold North needle pointing straight up (matches North-up WorldMapCanvas)
  ctx.fillStyle = '#E0A526';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 11);
  ctx.lineTo(cx + 4.2, cy - 1);
  ctx.lineTo(cx, cy - 3.2);
  ctx.lineTo(cx - 4.2, cy - 1);
  ctx.closePath();
  ctx.fill();

  // South needle tail
  ctx.fillStyle = 'rgba(200, 188, 168, 0.45)';
  ctx.beginPath();
  ctx.moveTo(cx, cy + 10);
  ctx.lineTo(cx + 3.2, cy + 1);
  ctx.lineTo(cx, cy + 3);
  ctx.lineTo(cx - 3.2, cy + 1);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FFF8EB';
  ctx.font = '700 9px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ش', cx, cy + 1);

  ctx.restore();
}

function drawIsoPrism(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  spanX: number,
  spanY: number,
  heightPx: number,
  topColor: string,
  leftColor: string,
  rightColor: string,
  outlineColor?: string,
  withMasonry = false,
  baseElevPx = 0
) {
  const n = gridToIsoLocal(gx - spanX * 0.5, gy - spanY * 0.5);
  const e = gridToIsoLocal(gx + spanX * 0.5, gy - spanY * 0.5);
  const s = gridToIsoLocal(gx + spanX * 0.5, gy + spanY * 0.5);
  const w = gridToIsoLocal(gx - spanX * 0.5, gy + spanY * 0.5);

  if (baseElevPx <= 0) {
    ctx.fillStyle = 'rgba(20, 16, 12, 0.25)';
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(e.x + heightPx * 0.42, e.y + heightPx * 0.21);
    ctx.lineTo(s.x + heightPx * 0.42, s.y + heightPx * 0.21);
    ctx.lineTo(w.x + heightPx * 0.42, w.y + heightPx * 0.21);
    ctx.lineTo(w.x, w.y);
    ctx.lineTo(s.x, s.y);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = leftColor;
  ctx.beginPath();
  ctx.moveTo(w.x, w.y - baseElevPx);
  ctx.lineTo(s.x, s.y - baseElevPx);
  ctx.lineTo(s.x, s.y - heightPx);
  ctx.lineTo(w.x, w.y - heightPx);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = rightColor;
  ctx.beginPath();
  ctx.moveTo(s.x, s.y - baseElevPx);
  ctx.lineTo(e.x, e.y - baseElevPx);
  ctx.lineTo(e.x, e.y - heightPx);
  ctx.lineTo(s.x, s.y - heightPx);
  ctx.closePath();
  ctx.fill();

  const visibleH = heightPx - baseElevPx;
  if (withMasonry && visibleH >= 12) {
    const stepH = visibleH >= 36 ? 7 : 6;
    ctx.strokeStyle = 'rgba(36, 28, 20, 0.27)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    let row = 0;
    for (let h = baseElevPx + stepH; h < heightPx - 2; h += stepH) {
      ctx.moveTo(w.x, w.y - h);
      ctx.lineTo(s.x, s.y - h);
      ctx.lineTo(e.x, e.y - h);

      // Staggered vertical stone ashlar joints for authentic cut-masonry blocks
      const prevH = h - stepH;
      const offsetFrac = row % 2 === 0 ? 0.25 : 0.12;
      const segs = Math.max(2, Math.round(spanX * 2.4));
      for (let k = 0; k < segs; k++) {
        const t = (k + offsetFrac) / segs;
        if (t > 0.08 && t < 0.92) {
          const lx = w.x + (s.x - w.x) * t;
          const ly = w.y + (s.y - w.y) * t;
          ctx.moveTo(lx, ly - prevH);
          ctx.lineTo(lx, ly - h);
          const rx = s.x + (e.x - s.x) * t;
          const ry = s.y + (e.y - s.y) * t;
          ctx.moveTo(rx, ry - prevH);
          ctx.lineTo(rx, ry - h);
        }
      }
      row++;
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 248, 235, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - baseElevPx);
    ctx.lineTo(s.x, s.y - heightPx);
    ctx.stroke();
  }

  ctx.fillStyle = topColor;
  ctx.beginPath();
  ctx.moveTo(n.x, n.y - heightPx);
  ctx.lineTo(e.x, e.y - heightPx);
  ctx.lineTo(s.x, s.y - heightPx);
  ctx.lineTo(w.x, w.y - heightPx);
  ctx.closePath();
  ctx.fill();

  if (outlineColor) {
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }
}

function drawWallAccessStairs(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  axis: 'north_wall' | 'west_wall'
) {
  const stepCount = 6;
  const wallDeck = CASTLE_ENGINEERING.elevationsPx.curtainWallDeck;
  for (let i = 0; i < stepCount; i++) {
    const t = (i + 1) / stepCount;
    const h = Math.round(wallDeck * t);
    if (axis === 'north_wall') {
      const stepGx = gx - 0.8 + i * 0.28;
      drawIsoPrism(
        ctx,
        stepGx,
        gy,
        0.34,
        0.46,
        h,
        '#CFC6B4',
        '#9E937E',
        '#786E5C'
      );
    } else {
      const stepGy = gy - 0.8 + i * 0.28;
      drawIsoPrism(
        ctx,
        gx,
        stepGy,
        0.46,
        0.34,
        h,
        '#CFC6B4',
        '#9E937E',
        '#786E5C'
      );
    }
  }
}

function drawMasonryCracksAndHp(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  elevPx: number,
  hpRatio: number,
  now = typeof performance !== 'undefined' ? performance.now() : 0
) {
  if (hpRatio >= 0.995) return;
  const clamped = Math.max(0, Math.min(1, hpRatio));
  const p = gridToIsoLocal(gx, gy);

  // Structural masonry fissure cracks & scorch stains visible on damaged walls/buildings
  if (clamped < 0.88) {
    ctx.save();
    ctx.strokeStyle = clamped < 0.45 ? 'rgba(20, 14, 10, 0.88)' : 'rgba(32, 24, 18, 0.65)';
    ctx.lineWidth = clamped < 0.45 ? 1.8 : 1.15;
    ctx.beginPath();
    ctx.moveTo(p.x - 6, p.y - Math.max(8, elevPx * 0.56));
    ctx.lineTo(p.x - 1, p.y - Math.max(4, elevPx * 0.38));
    ctx.lineTo(p.x + 5, p.y - Math.max(6, elevPx * 0.22));
    if (clamped < 0.58) {
      ctx.moveTo(p.x + 7, p.y - Math.max(10, elevPx * 0.64));
      ctx.lineTo(p.x + 2, p.y - Math.max(5, elevPx * 0.42));
      ctx.lineTo(p.x + 8, p.y - Math.max(2, elevPx * 0.18));
    }
    ctx.stroke();
    ctx.restore();
  }

  // Active flames and rising dark smoke plumes when heavily damaged (< 68% HP) or collapsed (0% HP)
  if (clamped < 0.68) {
    const severity = Math.min(1, (0.68 - clamped) / 0.68);
    const flameCount = clamped <= 0.01 ? 3 : severity > 0.55 ? 2 : 1;
    const baseFlameY = p.y - Math.max(8, elevPx * (clamped <= 0.01 ? 0.3 : 0.62));

    for (let f = 0; f < flameCount; f++) {
      const fx = p.x + (f - (flameCount - 1) * 0.5) * 9;
      const flicker = 0.85 + Math.sin(now * 0.018 + f * 2.1 + gx) * 0.25;
      const fh = (8 + severity * 7) * flicker;
      const fw = 3.8 + severity * 2.4;

      // Smoke plume puff drifting skyward
      const smokePhase = ((now * 0.0011 + f * 0.37 + gx * 0.2) % 1);
      ctx.fillStyle = `rgba(38, 34, 30, ${(1 - smokePhase) * (0.35 + severity * 0.25)})`;
      ctx.beginPath();
      ctx.arc(
        fx + Math.sin(smokePhase * 5 + f) * 4,
        baseFlameY - fh - smokePhase * 22,
        3.5 + smokePhase * 6.5,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Outer orange-red fire tongue
      ctx.fillStyle = 'rgba(234, 88, 12, 0.88)';
      ctx.beginPath();
      ctx.moveTo(fx - fw, baseFlameY);
      ctx.quadraticCurveTo(fx - fw * 0.3, baseFlameY - fh * 0.7, fx + Math.sin(now * 0.02 + f) * 1.6, baseFlameY - fh);
      ctx.quadraticCurveTo(fx + fw * 0.3, baseFlameY - fh * 0.7, fx + fw, baseFlameY);
      ctx.closePath();
      ctx.fill();

      // Inner bright yellow fire core
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(fx - fw * 0.45, baseFlameY);
      ctx.lineTo(fx, baseFlameY - fh * 0.58);
      ctx.lineTo(fx + fw * 0.45, baseFlameY);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Crisp structural HP bar perched cleanly above structure apex (hidden once completely collapsed)
  if (clamped > 0.01) {
    const barW = 28;
    const barH = 3.6;
    const bx = p.x - barW * 0.5;
    const by = p.y - elevPx - 10;
    ctx.fillStyle = 'rgba(18, 14, 10, 0.86)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = clamped > 0.5 ? '#22C55E' : clamped > 0.25 ? '#F59E0B' : '#EF4444';
    ctx.fillRect(bx, by, Math.max(1.5, barW * clamped), barH);
  }
}

function drawMangonelEmplacement(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  elevPx: number,
  structure: CastleStructure | undefined,
  isSelected: boolean,
  isHovered: boolean,
  now: number
) {
  const pos = gridToIsoLocal(gx, gy);
  const built = Boolean(structure?.built);
  const level = structure?.level ?? 1;
  const hpRatio = structure && structure.built && structure.maxHp > 0 ? structure.hp / structure.maxHp : 1;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(28, 22, 16, 0.55)';

  ctx.save();
  ctx.translate(pos.x, pos.y - elevPx);

  if (!built) {
    // Dedicated empty stone mounting pad on battlement so player sees where mangonel mounts
    ctx.fillStyle = 'rgba(180, 162, 130, 0.52)';
    ctx.strokeStyle = isSelected || isHovered ? outline : 'rgba(224, 165, 38, 0.65)';
    ctx.lineWidth = isSelected ? 2 : 1.2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(12, 0);
    ctx.lineTo(0, 6);
    ctx.lineTo(-12, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#785834';
    for (const [sx, sy] of [[-7, 0], [7, 0], [0, -4]]) {
      ctx.fillRect(sx - 1, sy - 3, 2, 3);
    }
    ctx.restore();
    return;
  }

  // Timber base sled & heavy frame
  ctx.fillStyle = 'rgba(18, 14, 10, 0.3)';
  ctx.beginPath();
  ctx.ellipse(2, 2, 13, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#5E3E22';
  ctx.strokeStyle = outline;
  ctx.lineWidth = isSelected || isHovered ? 1.6 : 1;
  ctx.beginPath();
  ctx.moveTo(-11, 0);
  ctx.lineTo(0, 5.5);
  ctx.lineTo(12, -0.5);
  ctx.lineTo(1, -6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Iron-bound side uprights & axle cog
  ctx.strokeStyle = '#7A5634';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-4, 1);
  ctx.lineTo(-1, -13);
  ctx.lineTo(4, -2);
  ctx.stroke();

  // Firing recoil animation when cooldown > 2.2s
  const cd = structure?.cooldown ?? 0;
  const firing = cd > 2.2 ? Math.sin((cd - 2.2) * 3.2) : 0;
  const armAngle = -0.75 + firing * 0.85;

  ctx.save();
  ctx.translate(0, -10);
  ctx.rotate(armAngle);
  ctx.strokeStyle = '#8F6338';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.lineTo(6, 0);
  ctx.stroke();
  // Boulder cup & stone projectile
  ctx.fillStyle = '#374151';
  ctx.beginPath();
  ctx.arc(-13, 0, 3.3, 0, Math.PI * 2);
  ctx.fill();
  if (cd < 0.8) {
    ctx.fillStyle = '#9E9380';
    ctx.beginPath();
    ctx.arc(-13, -1, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Level 2+ gilded shield brace on mangonel frame
  if (level >= 2) {
    ctx.fillStyle = '#E0A526';
    ctx.fillRect(-3.5, -6, 6, 3.5);
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-3.5, -6, 6, 3.5);
  }

  // Crew engineer silhouette beside winch
  const nod = Math.sin(now * 0.005 + gx) * 0.4;
  ctx.fillStyle = '#B45309';
  ctx.fillRect(6, -10 + nod, 4, 7);
  ctx.fillStyle = '#F3EAD8';
  ctx.beginPath();
  ctx.arc(8, -12 + nod, 2.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  drawMasonryCracksAndHp(ctx, gx, gy, elevPx + 18, hpRatio);
}

function drawBoilingOilEmplacement(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  elevPx: number,
  structure: CastleStructure | undefined,
  isSelected: boolean,
  isHovered: boolean,
  now: number
) {
  const pos = gridToIsoLocal(gx, gy);
  const built = Boolean(structure?.built);
  const level = structure?.level ?? 1;
  const hpRatio = structure && structure.built && structure.maxHp > 0 ? structure.hp / structure.maxHp : 1;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(28, 22, 16, 0.6)';

  ctx.save();
  ctx.translate(pos.x, pos.y - elevPx);

  if (!built) {
    ctx.strokeStyle = isSelected || isHovered ? outline : 'rgba(249, 115, 22, 0.72)';
    ctx.lineWidth = isSelected ? 2 : 1.3;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.ellipse(0, -1, 7.5, 4, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    return;
  }

  // Glowing coal brazier under cauldron
  const glow = 0.75 + Math.sin(now * 0.015) * 0.2;
  ctx.fillStyle = `rgba(249, 115, 22, ${glow * 0.65})`;
  ctx.beginPath();
  ctx.ellipse(0, 1, 7.5, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Iron tripod support arms
  ctx.strokeStyle = level >= 2 ? '#D4A359' : '#334155';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-7, 0);
  ctx.lineTo(-4, -12);
  ctx.lineTo(4, -12);
  ctx.lineTo(7, 0);
  ctx.stroke();

  // Cast-iron cauldron bowl
  ctx.fillStyle = '#1E293B';
  ctx.strokeStyle = outline;
  ctx.lineWidth = isSelected || isHovered ? 1.7 : 1;
  ctx.beginPath();
  ctx.ellipse(0, -6, 6.8, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Bubbling amber oil surface
  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.ellipse(0, -9, 5.2, 2.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FEF08A';
  ctx.beginPath();
  ctx.arc(Math.sin(now * 0.012) * 2.2, -9.2, 1.3, 0, Math.PI * 2);
  ctx.fill();

  // Active cascading fiery oil splash over gatehouse front during firing cooldown
  const cd = structure?.cooldown ?? 0;
  if (cd > 3.1) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.72)';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(2, -7);
    ctx.quadraticCurveTo(10, 2, 12, 24);
    ctx.stroke();
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(2, -7);
    ctx.quadraticCurveTo(8, 0, 9, 14);
    ctx.stroke();
  }

  ctx.restore();
  drawMasonryCracksAndHp(ctx, gx, gy, elevPx + 14, hpRatio);
}

function drawGatehouseLowerPassage(
  ctx: CanvasRenderingContext2D,
  wt: WallRingTile,
  isSelected: boolean,
  isHovered: boolean,
  gateOpen: boolean,
  level = 1,
  hpRatio = 1,
  now = 0
) {
  const cx = wt.gx + 0.5;
  const gateCenterY = 25.0;
  const doorHeight = CASTLE_ENGINEERING.elevationsPx.gateArchOpening - 2;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(40, 32, 24, 0.48)';
  const bandColor = level >= 2 ? '#D4A359' : '#374151';

  // Breached Gatehouse Ruin: shattered oak beams & scorched stone threshold
  if (hpRatio <= 0.01) {
    const p = gridToIsoLocal(cx, gateCenterY);
    ctx.fillStyle = 'rgba(24, 18, 14, 0.5)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 26, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    // Shattered oak gate planks lying across the breach
    ctx.strokeStyle = '#5D3C20';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(p.x - 16, p.y - 3);
    ctx.lineTo(p.x - 3, p.y + 4);
    ctx.moveTo(p.x + 15, p.y - 4);
    ctx.lineTo(p.x + 2, p.y + 5);
    ctx.stroke();
    drawIsoPrism(ctx, cx - 0.15, gateCenterY - 0.72, 0.48, 0.48, 8, '#8B7F6E', '#6E6354', '#4F463B');
    drawIsoPrism(ctx, cx + 0.12, gateCenterY + 0.74, 0.46, 0.44, 7, '#8B7F6E', '#6E6354', '#4F463B');
    void now;
    return;
  }

  // Recessed stone archway threshold
  const a0 = gridToIsoLocal(cx - 0.5, gateCenterY - 0.94);
  const a1 = gridToIsoLocal(cx + 0.5, gateCenterY - 0.94);
  const a2 = gridToIsoLocal(cx + 0.5, gateCenterY + 0.94);
  const a3 = gridToIsoLocal(cx - 0.5, gateCenterY + 0.94);
  ctx.fillStyle = 'rgba(28, 22, 16, 0.22)';
  ctx.beginPath();
  ctx.moveTo(a0.x, a0.y);
  ctx.lineTo(a1.x, a1.y);
  ctx.lineTo(a2.x, a2.y);
  ctx.lineTo(a3.x, a3.y);
  ctx.closePath();
  ctx.fill();

  if (gateOpen) {
    // Swung-open iron-strapped oak leaves folded neatly against inner jambs
    drawIsoPrism(ctx, cx - 0.26, gateCenterY - 0.86, 0.72, 0.16, doorHeight, '#8D643C', '#6E4A29', '#4D3219', outline);
    drawIsoPrism(ctx, cx - 0.26, gateCenterY + 0.86, 0.72, 0.16, doorHeight, '#8D643C', '#6E4A29', '#4D3219', outline);
    for (const doorY of [gateCenterY - 0.77, gateCenterY + 0.95]) {
      const h1 = gridToIsoLocal(cx - 0.56, doorY);
      const h2 = gridToIsoLocal(cx + 0.04, doorY);
      ctx.strokeStyle = bandColor;
      ctx.lineWidth = level >= 2 ? 2.1 : 1.6;
      ctx.beginPath();
      ctx.moveTo(h1.x, h1.y - 9);
      ctx.lineTo(h2.x, h2.y - 9);
      ctx.moveTo(h1.x, h1.y - 20);
      ctx.lineTo(h2.x, h2.y - 20);
      ctx.stroke();
    }
  } else {
    // Lowered heavy barred oak doors across the 2-tile archway
    drawIsoPrism(ctx, cx, gateCenterY - 0.48, 0.54, 0.9, doorHeight, '#8D643C', '#6E4A29', '#4D3219', outline);
    drawIsoPrism(ctx, cx, gateCenterY + 0.48, 0.54, 0.9, doorHeight, '#8D643C', '#6E4A29', '#4D3219', outline);

    const seamMid = gridToIsoLocal(cx + 0.28, gateCenterY);
    ctx.strokeStyle = '#2E343B';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(seamMid.x, seamMid.y);
    ctx.lineTo(seamMid.x, seamMid.y - doorHeight);
    ctx.stroke();

    for (const yOff of [-0.52, 0.48]) {
      const b1 = gridToIsoLocal(cx + 0.29, gateCenterY + yOff - 0.34);
      const b2 = gridToIsoLocal(cx + 0.29, gateCenterY + yOff + 0.34);
      ctx.strokeStyle = bandColor;
      ctx.lineWidth = level >= 2 ? 2.3 : 1.8;
      ctx.beginPath();
      ctx.moveTo(b1.x, b1.y - 9);
      ctx.lineTo(b2.x, b2.y - 9);
      ctx.moveTo(b1.x, b1.y - 19);
      ctx.lineTo(b2.x, b2.y - 19);
      ctx.stroke();
    }
  }

  // Dressed voussoir stones framing the arch (outer face) + iron portcullis grid when open
  {
    for (let k = 0; k < 7; k++) {
      const yy = gateCenterY - 0.9 + (k * 1.8) / 6;
      const v1 = gridToIsoLocal(cx + 0.5, yy - 0.13);
      const v2 = gridToIsoLocal(cx + 0.5, yy + 0.13);
      ctx.fillStyle = k % 2 ? '#CFC6B4' : '#A79C87';
      ctx.beginPath();
      ctx.moveTo(v1.x, v1.y - doorHeight);
      ctx.lineTo(v2.x, v2.y - doorHeight);
      ctx.lineTo(v2.x, v2.y - doorHeight - 6);
      ctx.lineTo(v1.x, v1.y - doorHeight - 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(50,40,30,0.4)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    if (gateOpen) {
      ctx.strokeStyle = '#2B3138';
      ctx.lineWidth = 1.3;
      for (let k = 0; k < 6; k++) {
        const yy = gateCenterY - 0.8 + (k * 1.6) / 5;
        const g = gridToIsoLocal(cx + 0.46, yy);
        ctx.beginPath();
        ctx.moveTo(g.x, g.y - doorHeight);
        ctx.lineTo(g.x, g.y - doorHeight + 9);
        ctx.stroke();
      }
      const gl = gridToIsoLocal(cx + 0.46, gateCenterY - 0.8);
      const gr = gridToIsoLocal(cx + 0.46, gateCenterY + 0.8);
      ctx.beginPath();
      ctx.moveTo(gl.x, gl.y - doorHeight + 4);
      ctx.lineTo(gr.x, gr.y - doorHeight + 4);
      ctx.stroke();
    }
  }
}

function drawGatehouseArchBridge(
  ctx: CanvasRenderingContext2D,
  wt: WallRingTile,
  isSelected: boolean,
  isHovered: boolean,
  gateOpen: boolean,
  now: number,
  level = 1,
  hpRatio = 1
) {
  const cx = wt.gx + 0.5;
  const gateCenterY = 25.0;
  const archBottom = CASTLE_ENGINEERING.elevationsPx.gateArchOpening;
  const archTop = CASTLE_ENGINEERING.elevationsPx.gatehouseDeck;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(40, 32, 24, 0.52)';

  // Breached Gatehouse Arch: collapsed masonry rubble & smoldering embers
  if (hpRatio <= 0.01) {
    drawIsoPrism(ctx, cx, gateCenterY - 0.65, 0.65, 0.55, 11, '#8C8170', '#6E6456', '#524A3E', outline);
    drawIsoPrism(ctx, cx, gateCenterY + 0.68, 0.62, 0.52, 10, '#8C8170', '#6E6456', '#524A3E', outline);
    drawMasonryCracksAndHp(ctx, cx, gateCenterY, 24, 0, now);
    return;
  }

  const ln = gridToIsoLocal(cx - 0.52, gateCenterY - 1.0);
  const le = gridToIsoLocal(cx + 0.52, gateCenterY - 1.0);
  const ls = gridToIsoLocal(cx + 0.52, gateCenterY + 1.0);
  const lw = gridToIsoLocal(cx - 0.52, gateCenterY + 1.0);

  // Raised iron portcullis spikes peeking beneath the arch when open
  if (gateOpen) {
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    for (const syOff of [-0.58, -0.2, 0.18, 0.56]) {
      const sp = gridToIsoLocal(cx + 0.48, gateCenterY + syOff);
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - archBottom - 1);
      ctx.lineTo(sp.x, sp.y - archBottom + 5);
      ctx.stroke();
    }
  }

  // Outer right fascia spanning overhead above the cart roadway
  ctx.fillStyle = level >= 2 ? '#9E927B' : '#8F8470';
  ctx.beginPath();
  ctx.moveTo(ls.x, ls.y - archBottom);
  ctx.lineTo(le.x, le.y - archBottom);
  ctx.lineTo(le.x, le.y - archTop);
  ctx.lineTo(ls.x, ls.y - archTop);
  ctx.closePath();
  ctx.fill();

  // Inner courtyard lintel soffit
  ctx.fillStyle = '#746A58';
  ctx.beginPath();
  ctx.moveTo(lw.x, lw.y - archBottom);
  ctx.lineTo(ls.x, ls.y - archBottom);
  ctx.lineTo(ls.x, ls.y - archTop);
  ctx.lineTo(lw.x, lw.y - archTop);
  ctx.closePath();
  ctx.fill();

  // Top Gatehouse Walkway Deck
  ctx.fillStyle = level >= 2 ? '#DBD2C1' : '#CFC6B4';
  ctx.beginPath();
  ctx.moveTo(ln.x, ln.y - archTop);
  ctx.lineTo(le.x, le.y - archTop);
  ctx.lineTo(ls.x, ls.y - archTop);
  ctx.lineTo(lw.x, lw.y - archTop);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Royal Crest Keystone centered above the Gate Archway (larger gold crown trim at level 2+)
  const archKey = gridToIsoLocal(cx + 0.52, gateCenterY);
  ctx.fillStyle = '#1F5AA6';
  ctx.strokeStyle = level >= 2 ? '#FBBF24' : '#E0A526';
  ctx.lineWidth = level >= 2 ? 1.8 : 1.2;
  ctx.fillRect(archKey.x - 4, archKey.y - archTop + 5, 8, 7.5);
  ctx.strokeRect(archKey.x - 4, archKey.y - archTop + 5, 8, 7.5);

  // Small crenellated parapet teeth perched neatly ON TOP of the 50px bridge deck (50..56px)
  const toothBottom = archTop;
  const toothTop = archTop + 6;
  for (const my of [-0.62, 0, 0.62]) {
    const tn = gridToIsoLocal(cx + 0.24, gateCenterY + my - 0.15);
    const te = gridToIsoLocal(cx + 0.52, gateCenterY + my - 0.15);
    const ts = gridToIsoLocal(cx + 0.52, gateCenterY + my + 0.15);
    const tw = gridToIsoLocal(cx + 0.24, gateCenterY + my + 0.15);

    ctx.fillStyle = '#A79C87';
    ctx.beginPath();
    ctx.moveTo(tw.x, tw.y - toothBottom);
    ctx.lineTo(ts.x, ts.y - toothBottom);
    ctx.lineTo(ts.x, ts.y - toothTop);
    ctx.lineTo(tw.x, tw.y - toothTop);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#7F7462';
    ctx.beginPath();
    ctx.moveTo(ts.x, ts.y - toothBottom);
    ctx.lineTo(te.x, te.y - toothBottom);
    ctx.lineTo(te.x, te.y - toothTop);
    ctx.lineTo(ts.x, ts.y - toothTop);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#DFD6C6';
    ctx.beginPath();
    ctx.moveTo(tn.x, tn.y - toothTop);
    ctx.lineTo(te.x, te.y - toothTop);
    ctx.lineTo(ts.x, ts.y - toothTop);
    ctx.lineTo(tw.x, tw.y - toothTop);
    ctx.closePath();
    ctx.fill();
  }

  // Twin Iron Wall Braziers flanking the Gatehouse piers
  for (const ty of [gateCenterY - 0.96, gateCenterY + 0.96]) {
    const tp = gridToIsoLocal(cx + 0.56, ty);
    const flicker = 0.85 + Math.sin(now * 0.014 + ty * 7) * 0.15;
    const haloR = 16 * flicker;
    ctx.fillStyle = 'rgba(249, 115, 22, 0.18)';
    ctx.beginPath();
    ctx.arc(tp.x, tp.y - 25, haloR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(253, 224, 71, 0.34)';
    ctx.beginPath();
    ctx.arc(tp.x, tp.y - 25, haloR * 0.55, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#52381E';
    ctx.fillRect(tp.x - 1.2, tp.y - 25, 2.4, 8);
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.arc(tp.x, tp.y - 26, 3.3 * flicker, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(tp.x, tp.y - 27, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  drawMasonryCracksAndHp(ctx, cx, gateCenterY, archTop + 8, hpRatio, now);
}

function drawAutoWallTile(
  ctx: CanvasRenderingContext2D,
  wt: WallRingTile,
  isSelected: boolean,
  isHovered: boolean,
  _gateOpen = true,
  now = 0,
  built = true,
  level = 1,
  hpRatio = 1
) {
  const cx = wt.gx + 0.5;
  const cy = wt.gy + 0.5;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(40, 32, 24, 0.48)';

  const e = CASTLE_ENGINEERING.elevationsPx;

  if (wt.kind === 'gate_tower') {
    drawIsoPrism(ctx, cx, cy, 1.12, 1.12, e.gateTowerDeck, '#CFC6B4', '#A69A84', '#857964', outline, true);
    drawIsoPrism(ctx, cx, cy, 0.78, 0.78, e.gateTowerDeck + 5, '#C8BDA8', '#9A8F79', '#7A705D', undefined, false, e.gateTowerDeck - 0.5);

    for (const [mx, my] of [
      [-0.36, -0.36],
      [0.36, -0.36],
      [-0.36, 0.36],
      [0.36, 0.36],
    ]) {
      drawIsoPrism(
        ctx,
        cx + mx,
        cy + my,
        0.24,
        0.24,
        e.gateTowerMerlon + (level >= 2 ? 3 : 0),
        '#DFD6C6',
        '#A79C87',
        '#7F7462',
        undefined,
        false,
        e.gateTowerDeck - 0.5
      );
    }

    // Plinth ring + ashlar courses on the two visible faces
    drawIsoPrism(ctx, cx, cy, 1.26, 1.26, 7, '#B7AC96', '#8C8068', '#6F6552', outline);
    {
      const c0 = gridToIsoLocal(cx, cy);
      const hw = ISO_TILE_W * 0.56 * 0.5;
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = 'rgba(60,50,38,0.35)';
      for (let h = 12; h < e.gateTowerDeck - 2; h += 6) {
        // left (south-west) face
        ctx.beginPath();
        ctx.moveTo(c0.x - hw * 2 + 1, c0.y + ISO_TILE_H * 0.3 - h);
        ctx.lineTo(c0.x, c0.y + ISO_TILE_H * 0.58 - h);
        // right (south-east) face
        ctx.lineTo(c0.x + hw * 2 - 1, c0.y + ISO_TILE_H * 0.3 - h);
        ctx.stroke();
      }
    }
    const slit = gridToIsoLocal(cx + 0.42, cy + 0.15);
    ctx.fillStyle = '#241D15';
    ctx.fillRect(slit.x - 1.6, slit.y - 44, 3.2, 13);
    const slit2 = gridToIsoLocal(cx - 0.1, cy + 0.5);
    ctx.fillRect(slit2.x - 1.6, slit2.y - 40, 3.2, 12);

    const flagBase = gridToIsoLocal(cx, cy);
    const wave = Math.sin(now * 0.006 + cy) * 1.8;
    ctx.strokeStyle = level >= 2 ? '#FBBF24' : '#FFF8EB';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(flagBase.x, flagBase.y - e.gateTowerDeck - 5);
    ctx.lineTo(flagBase.x, flagBase.y - e.gateBannerApex);
    ctx.stroke();
    ctx.fillStyle = VISUAL_PALETTE.playerBanner;
    ctx.beginPath();
    ctx.moveTo(flagBase.x, flagBase.y - e.gateBannerApex);
    ctx.lineTo(flagBase.x + 14, flagBase.y - e.gateBannerApex + 4 + wave);
    ctx.lineTo(flagBase.x, flagBase.y - e.gateBannerApex + 9);
    ctx.closePath();
    ctx.fill();
    drawMasonryCracksAndHp(ctx, cx, cy, e.gateTowerMerlon + 4, hpRatio);
    return;
  }

  if (wt.kind === 'corner') {
    if (!built) {
      // Unbuilt corner tower foundation stump + timber scaffolding posts
      drawIsoPrism(ctx, cx, cy, 1.12, 1.12, 24, '#B8AD98', '#8F8470', '#6E6452', outline, true);
      const scPos = gridToIsoLocal(cx, cy);
      ctx.strokeStyle = '#7A5634';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(scPos.x - 12, scPos.y - 24);
      ctx.lineTo(scPos.x - 12, scPos.y - 42);
      ctx.moveTo(scPos.x + 12, scPos.y - 24);
      ctx.lineTo(scPos.x + 12, scPos.y - 40);
      ctx.moveTo(scPos.x - 13, scPos.y - 36);
      ctx.lineTo(scPos.x + 13, scPos.y - 36);
      ctx.stroke();
      return;
    }

    drawIsoPrism(
      ctx,
      cx,
      cy,
      1.16,
      1.16,
      e.cornerTowerDeck,
      VISUAL_PALETTE.stoneLight,
      VISUAL_PALETTE.stone,
      VISUAL_PALETTE.stoneDark,
      outline,
      true
    );
    drawIsoPrism(ctx, cx, cy, 0.82, 0.82, e.cornerTowerDeck + 2.2, '#CFC5B2', '#9E937E', '#7F7462', undefined, false, e.cornerTowerDeck - 0.5);
    for (const [mx, my] of [
      [-0.38, -0.38],
      [0.38, -0.38],
      [-0.38, 0.38],
      [0.38, 0.38],
    ]) {
      drawIsoPrism(
        ctx,
        cx + mx,
        cy + my,
        0.24,
        0.24,
        e.cornerTowerMerlon + (level >= 2 ? 3 : 0),
        '#DFD6C6',
        '#A79C87',
        '#7F7462',
        undefined,
        false,
        e.cornerTowerDeck - 0.5
      );
    }

    if (level >= 2) {
      const fBase = gridToIsoLocal(cx, cy);
      const wave = Math.sin(now * 0.006 + cx) * 1.6;
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(fBase.x, fBase.y - e.cornerTowerDeck - 3);
      ctx.lineTo(fBase.x, fBase.y - e.cornerTowerDeck - 22);
      ctx.stroke();
      ctx.fillStyle = VISUAL_PALETTE.playerBanner;
      ctx.beginPath();
      ctx.moveTo(fBase.x, fBase.y - e.cornerTowerDeck - 22);
      ctx.lineTo(fBase.x + 11, fBase.y - e.cornerTowerDeck - 18 + wave);
      ctx.lineTo(fBase.x, fBase.y - e.cornerTowerDeck - 14);
      ctx.closePath();
      ctx.fill();
    }

    drawMasonryCracksAndHp(ctx, cx, cy, e.cornerTowerMerlon + 4, hpRatio);
    return;
  }

  // Collapsed wall breach rubble when HP hits 0
  if (hpRatio <= 0.01 && wt.kind === 'wall') {
    drawIsoPrism(ctx, cx - 0.15, cy - 0.1, 0.65, 0.58, 9, '#9C907D', '#7C705F', '#5E5446', outline);
    drawIsoPrism(ctx, cx + 0.18, cy + 0.12, 0.52, 0.48, 6, '#877B69', '#6C6152', '#4E463B');
    drawMasonryCracksAndHp(ctx, cx, cy, 18, 0, now);
    return;
  }

  // Standard 1×1 Curtain Wall Segment: Seamless Dressed Stone & Timber Soldier Walkway (38.6px)
  const isNorthEdge = wt.gy === CITADEL_RING.minY;
  const isSouthEdge = wt.gy === CITADEL_RING.maxY;
  const isWestEdge = wt.gx === CITADEL_RING.minX;
  const isEastEdge = wt.gx === CITADEL_RING.maxX;
  const isNorthSouthEdge = isNorthEdge || isSouthEdge;
  const spanX = isNorthSouthEdge ? 1.04 : 0.96;
  const spanY = isNorthSouthEdge ? 0.96 : 1.04;

  // 1. Continuous Solid Stone Wall Core (no tile-to-tile white grid borders on walkway!)
  drawIsoPrism(
    ctx,
    cx,
    cy,
    spanX,
    spanY,
    e.curtainWallDeck,
    level >= 2 ? '#D9CFC0' : '#CBC1AF',
    VISUAL_PALETTE.stone,
    VISUAL_PALETTE.stoneDark,
    undefined,
    true
  );

  // 2. Seamless Dressed Sandstone Fighting Terrace + Timber Duckboard Plank Runner for Soldiers
  const walkShift = isNorthEdge ? 0.12 : isSouthEdge ? -0.12 : isWestEdge ? 0.12 : -0.12;
  const walkCx = isNorthSouthEdge ? cx : cx + walkShift;
  const walkCy = isNorthSouthEdge ? cy + walkShift : cy;
  const walkSpanX = isNorthSouthEdge ? 1.04 : 0.58;
  const walkSpanY = isNorthSouthEdge ? 0.58 : 1.04;
  drawIsoPrism(
    ctx,
    walkCx,
    walkCy,
    walkSpanX,
    walkSpanY,
    e.curtainWallDeck + 0.6,
    '#DFD4BE',
    '#B5A992',
    '#918672',
    undefined,
    false,
    e.curtainWallDeck - 0.5
  );

  // Cedar wood plank duckboard strip running cleanly down the soldier walkway center
  const plankSpanX = isNorthSouthEdge ? 1.04 : 0.34;
  const plankSpanY = isNorthSouthEdge ? 0.34 : 1.04;
  drawIsoPrism(
    ctx,
    walkCx,
    walkCy,
    plankSpanX,
    plankSpanY,
    e.curtainWallDeck + 0.9,
    '#A88356',
    '#85643D',
    '#644A2B',
    undefined,
    false,
    e.curtainWallDeck + 0.4
  );

  // Subtle longitudinal plank seams + sandstone coping highlight (continuous along wall, never across joints!)
  const pA = isNorthSouthEdge
    ? gridToIsoLocal(cx - 0.52, walkCy)
    : gridToIsoLocal(walkCx, cy - 0.52);
  const pB = isNorthSouthEdge
    ? gridToIsoLocal(cx + 0.52, walkCy)
    : gridToIsoLocal(walkCx, cy + 0.52);
  ctx.strokeStyle = 'rgba(56, 36, 18, 0.36)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(pA.x, pA.y - (e.curtainWallDeck + 0.9));
  ctx.lineTo(pB.x, pB.y - (e.curtainWallDeck + 0.9));
  ctx.stroke();

  // Subtle soldier combat stance pad + arrow quiver barrel on alternating fighting positions
  if ((wt.gx + wt.gy) % 2 === 1) {
    const pad = gridToIsoLocal(walkCx, walkCy);
    ctx.strokeStyle = 'rgba(104, 84, 58, 0.32)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(pad.x, pad.y - (e.curtainWallDeck + 1.0), 5.5, 2.7, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  if ((wt.gx + wt.gy) % 5 === 0) {
    const qOff = isNorthSouthEdge ? -0.34 : 0.34;
    const qb = gridToIsoLocal(
      isNorthSouthEdge ? cx + qOff : walkCx - (isEastEdge ? 0.18 : -0.18),
      isNorthSouthEdge ? walkCy + (isSouthEdge ? -0.18 : 0.18) : cy + qOff
    );
    ctx.fillStyle = '#6B4226';
    ctx.fillRect(qb.x - 2.2, qb.y - (e.curtainWallDeck + 5.5), 4.4, 4.8);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(qb.x - 1.2, qb.y - (e.curtainWallDeck + 7.2), 1.0, 2.0);
    ctx.fillRect(qb.x + 0.4, qb.y - (e.curtainWallDeck + 7.4), 1.0, 2.2);
  }

  // Low Inner Courtyard Coping Curb (frames the inside edge of the walkway cleanly)
  const curbShift = isNorthEdge ? 0.42 : isSouthEdge ? -0.42 : isWestEdge ? 0.42 : -0.42;
  drawIsoPrism(
    ctx,
    isNorthSouthEdge ? cx : cx + curbShift,
    isNorthSouthEdge ? cy + curbShift : cy,
    isNorthSouthEdge ? 1.04 : 0.12,
    isNorthSouthEdge ? 0.12 : 1.04,
    e.curtainWallDeck + 2.2,
    isSelected || isHovered ? outline : '#DDD3BF',
    '#AFA48F',
    '#857A67',
    undefined,
    false,
    e.curtainWallDeck - 0.5
  );

  // North & West walls draw their outer battlements behind the walkway so sentries patrol cleanly in front
  if (isNorthEdge || isWestEdge) {
    drawAutoWallOuterParapet(ctx, wt, isSelected, isHovered, level, hpRatio, now);
  }
}

function drawAutoWallOuterParapet(
  ctx: CanvasRenderingContext2D,
  wt: WallRingTile,
  isSelected: boolean,
  isHovered: boolean,
  level = 1,
  hpRatio = 1,
  now = 0
) {
  const cx = wt.gx + 0.5;
  const cy = wt.gy + 0.5;
  const e = CASTLE_ENGINEERING.elevationsPx;
  const deckH = e.curtainWallDeck;
  const breastworkH = deckH + 3.6;
  const merlonTop = e.curtainWallMerlon + (level >= 2 ? 2.5 : 0);
  const topHighlight = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : '#EAE0CD';

  const isNorth = wt.gy === CITADEL_RING.minY;
  const isSouth = wt.gy === CITADEL_RING.maxY;
  const isWest = wt.gx === CITADEL_RING.minX;
  const isEast = wt.gx === CITADEL_RING.maxX;

  if (isNorth || isSouth) {
    const outY = isNorth ? cy - 0.39 : cy + 0.39;
    // Continuous Low Stone Breastwork Parapet seated ON TOP of wall deck
    drawIsoPrism(
      ctx,
      cx,
      outY,
      1.04,
      0.18,
      breastworkH,
      topHighlight,
      '#B5AA95',
      '#877B67',
      undefined,
      false,
      deckH - 0.5
    );
    // Flanking Crenellated Merlons seated ON TOP of Breastwork (leaving wide center embrasure for soldier!)
    for (const mx of [-0.34, 0.34]) {
      drawIsoPrism(
        ctx,
        cx + mx,
        outY,
        0.24,
        0.18,
        merlonTop,
        topHighlight,
        '#A89D88',
        '#7D725F',
        undefined,
        false,
        breastworkH - 0.5
      );
    }
  } else if (isWest || isEast) {
    const outX = isWest ? cx - 0.39 : cx + 0.39;
    drawIsoPrism(
      ctx,
      outX,
      cy,
      0.18,
      1.04,
      breastworkH,
      topHighlight,
      '#B5AA95',
      '#877B67',
      undefined,
      false,
      deckH - 0.5
    );
    for (const my of [-0.34, 0.34]) {
      drawIsoPrism(
        ctx,
        outX,
        cy + my,
        0.18,
        0.24,
        merlonTop,
        topHighlight,
        '#A89D88',
        '#7D725F',
        undefined,
        false,
        breastworkH - 0.5
      );
    }
  }

  drawMasonryCracksAndHp(ctx, cx, cy, merlonTop + 3, hpRatio, now);
}

function drawDistinctiveBuilding(
  ctx: CanvasRenderingContext2D,
  id: string,
  gx: number,
  gy: number,
  isSelected: boolean,
  isHovered: boolean,
  now: number,
  workersAssigned = 0,
  level = 1,
  hpRatio = 1,
  workshopOpts?: {
    inventory?: WorkshopInventory;
    ironStock?: number;
    hasActiveForgeCart?: boolean;
  }
) {
  const pos = gridToIsoLocal(gx, gy);
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(28, 22, 16, 0.55)';

  // Realistic, level-specific models (each upgrade level has its own silhouette)
  if (TIERED_BUILDING_IDS.has(id)) {
    const tbp = STAGE1_BLUEPRINTS[id as keyof typeof STAGE1_BLUEPRINTS];
    if (tbp && (isSelected || isHovered)) drawBlueprintFootprintHighlight(ctx, tbp, outline);
    drawTieredBuilding(ctx, id, gx, gy, {
      level,
      now,
      workers: workersAssigned,
      hpRatio,
      outline,
      plinth: (top, left, right, heightPx) => {
        if (tbp) drawBlueprintPlinth(ctx, tbp, top, left, right, outline, heightPx);
      },
      damage: (dgx, dgy, elev) => drawMasonryCracksAndHp(ctx, dgx, dgy, elev, hpRatio),
      parkedOxCart: (cgx, cgy) => drawMovingOxCart(ctx, cgx, cgy, 1, 0, false, 0),
      camel: (cgx, cgy) => drawIsoCamel(ctx, cgx, cgy, now),
      workshop:
        id === 'forge_1'
          ? {
              craftedTools: workshopOpts?.inventory?.craftedTools ?? 14,
              forgedWeapons: workshopOpts?.inventory?.forgedWeapons ?? 10,
              ironStock: workshopOpts?.ironStock ?? 40,
              cartActive: !!workshopOpts?.hasActiveForgeCart,
            }
          : undefined,
      handCart: (cgx, cgy, cargo) => drawParkedTransportCart(ctx, cgx, cgy, 'handcart', cargo, 1),
    });
    return;
  }

  if (id === 'keep_main') {
    const bp = STAGE1_BLUEPRINTS.keep_main;
    const e = CASTLE_ENGINEERING.elevationsPx;
    const bastionH = 42;
    const donjonH = e.keepDonjonWall; // 84px
    const turretH = 58;

    // 1. Wide Stepped Stone Foundation Plinth (grounded onto courtyard cobbles)
    if (bp) drawBlueprintPlinth(ctx, bp, '#C5BA9E', '#9B8F78', '#756A57', outline, 6);

    // 2. Compact Connected Descending Stone Grand Staircase + Royal Crimson Carpet
    // Fits snugly against the Keep entrance so pack mules & porters on Royal Avenue have full clearance
    const stairGy = gy + 0.02;
    drawIsoPrism(ctx, gx + 1.30, stairGy, 0.28, 0.84, 6.2, '#D4CBB8', '#A59A84', '#7E7461');
    drawIsoPrism(ctx, gx + 1.48, stairGy, 0.24, 0.88, 4.0, '#CFC6B4', '#9E937E', '#786E5C');
    drawIsoPrism(ctx, gx + 1.64, stairGy, 0.22, 0.92, 2.0, '#C6BCA8', '#968B77', '#706655');

    // Low stone stair balustrades flanking the entrance steps
    for (const balOff of [-0.43, 0.43]) {
      drawIsoPrism(ctx, gx + 1.46, stairGy + balOff, 0.48, 0.12, 7.2, '#DDD4C3', '#A69A84', '#7F7462');
    }

    // Crimson Velvet Royal Carpet flowing smoothly down the stone steps
    {
      const cTopL = gridToIsoLocal(gx + 1.20, stairGy - 0.20);
      const cTopR = gridToIsoLocal(gx + 1.20, stairGy + 0.20);
      const cBotL = gridToIsoLocal(gx + 1.76, stairGy - 0.20);
      const cBotR = gridToIsoLocal(gx + 1.76, stairGy + 0.20);
      ctx.fillStyle = '#881337';
      ctx.beginPath();
      ctx.moveTo(cTopL.x, cTopL.y - 6.2);
      ctx.lineTo(cTopR.x, cTopR.y - 6.2);
      ctx.lineTo(cBotR.x, cBotR.y - 0.5);
      ctx.lineTo(cBotL.x, cBotL.y - 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#E0A526';
      ctx.lineWidth = 1.0;
      ctx.stroke();
    }

    // 3. Rear North Bastion Corner Turret (drawn behind central donjon for clean 3D occlusion)
    drawIsoPrism(ctx, gx - 1.06, gy - 1.06, 0.60, 0.60, turretH + 6, '#DFD6C6', '#B8AD98', '#8F8470', outline, true);
    drawPeakedIsoRoof(ctx, gx - 1.06, gy - 1.06, 0.66, 0.66, turretH + 6, 13, '#9B2C24', '#7C2019', '#5E1610');

    // 4. Lower Fortified Curtain Ward (42px tall) + Damp-Course + Stone Cornice Band
    drawIsoPrism(ctx, gx, gy, 2.58, 2.58, bastionH, '#CFC6B4', '#B8AD98', '#8E836E', outline, true);
    drawIsoPrism(ctx, gx, gy, 2.61, 2.61, 8, 'rgba(0,0,0,0)', '#8F8470', '#6E6351');
    // Elevated stone parapet cornice molding at bastion rim
    drawIsoPrism(ctx, gx, gy, 2.66, 2.66, bastionH + 2.5, '#DED5C4', '#A79C87', '#7F7462', undefined, false, bastionH - 1.5);
    // Recessed walkable stone bastion deck
    drawIsoPrism(ctx, gx, gy, 2.34, 2.34, bastionH + 2.8, '#BEB4A1', '#9E937E', '#827765', undefined, false, bastionH + 0.5);

    // Flanking East & West Corner Bastion Turrets (crenellated stone watch-turrets — zero roof clipping!)
    for (const [tx, ty] of [
      [gx + 1.04, gy - 1.04],
      [gx - 1.04, gy + 1.04],
    ]) {
      drawIsoPrism(ctx, tx, ty, 0.62, 0.62, turretH, '#DDD4C3', '#B8AD98', '#8F8470', outline, true);
      drawIsoPrism(ctx, tx, ty, 0.68, 0.68, turretH + 2, '#E2DAC9', '#A89D88', '#807563', undefined, false, turretH - 2);
      for (const [mx, my] of [
        [-0.21, -0.21],
        [0.21, -0.21],
        [-0.21, 0.21],
        [0.21, 0.21],
      ]) {
        drawIsoPrism(ctx, tx + mx, ty + my, 0.15, 0.15, turretH + 7, '#E6DFD0', '#AFA48F', '#847966', undefined, false, turretH + 2);
      }
      const tSlit = gridToIsoLocal(tx + 0.23, ty + 0.23);
      ctx.fillStyle = '#241D15';
      ctx.fillRect(tSlit.x - 1.2, tSlit.y - turretH + 10, 2.4, 10);

      if (level >= 2) {
        const tp = gridToIsoLocal(tx, ty);
        const fWave = Math.sin(now * 0.006 + tx) * 1.5;
        ctx.strokeStyle = '#FBBF24';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(tp.x, tp.y - turretH - 2);
        ctx.lineTo(tp.x, tp.y - turretH - 19);
        ctx.stroke();
        ctx.fillStyle = '#1F5AA6';
        ctx.beginPath();
        ctx.moveTo(tp.x, tp.y - turretH - 19);
        ctx.lineTo(tp.x + 11, tp.y - turretH - 15 + fWave);
        ctx.lineTo(tp.x, tp.y - turretH - 11);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 5. Central Royal Great Hall Donjon (1.76 x 1.76) with True Elevated Cornice & Stringcourse
    drawIsoPrism(ctx, gx, gy, 1.76, 1.76, donjonH, '#E3DBC9', '#C7BCA8', '#9B8F7B', outline, true);
    // Protruding mid-height stone stringcourse belt (drawn ONLY from 56..60px elevation!)
    drawIsoPrism(ctx, gx, gy, 1.83, 1.83, 60, '#DED5C4', '#B2A791', '#877C68', undefined, false, 56.5);
    // Top overhanging machicolation stone cornice beneath upper battlements
    drawIsoPrism(ctx, gx, gy, 1.86, 1.86, donjonH + 2.5, '#DED5C4', '#A79C87', '#7F7462', undefined, false, donjonH - 2);

    // Warm lit arched lancet windows on BOTH visible faces (SE facing Royal Ave + SW facing Forge)
    for (const wyOff of [-0.38, 0.38]) {
      const winSE = gridToIsoLocal(gx + 0.89, gy + wyOff);
      ctx.fillStyle = '#4B3E2F';
      ctx.beginPath();
      ctx.roundRect(winSE.x - 3.6, winSE.y - 75, 7.2, 13, [3.6, 3.6, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.roundRect(winSE.x - 2.3, winSE.y - 73.5, 4.6, 10.5, [2.3, 2.3, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#D4CBB8';
      ctx.fillRect(winSE.x - 4.2, winSE.y - 62, 8.4, 2.0);

      const winSW = gridToIsoLocal(gx + wyOff, gy + 0.89);
      ctx.fillStyle = '#4B3E2F';
      ctx.beginPath();
      ctx.roundRect(winSW.x - 3.6, winSW.y - 75, 7.2, 13, [3.6, 3.6, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#D97706';
      ctx.beginPath();
      ctx.roundRect(winSW.x - 2.3, winSW.y - 73.5, 4.6, 10.5, [2.3, 2.3, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#D4CBB8';
      ctx.fillRect(winSW.x - 4.2, winSW.y - 62, 8.4, 2.0);
    }

    // Royal Heraldic Crest Shield & Crimson Tapestry Standards on SW & SE Upper Facades
    for (const [cxOff, cyOff] of [
      [0.0, 0.89],
      [0.89, 0.0],
    ]) {
      const crest = gridToIsoLocal(gx + cxOff, gy + cyOff);
      ctx.fillStyle = '#881337';
      ctx.fillRect(crest.x - 6.5, crest.y - 54, 13, 14);
      ctx.strokeStyle = '#E0A526';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(crest.x - 6.5, crest.y - 54, 13, 14);
      ctx.fillStyle = '#1F5AA6';
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(crest.x - 4.6, crest.y - 52);
      ctx.lineTo(crest.x + 4.6, crest.y - 52);
      ctx.lineTo(crest.x + 4.6, crest.y - 45.5);
      ctx.lineTo(crest.x, crest.y - 42);
      ctx.lineTo(crest.x - 4.6, crest.y - 45.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 6. Roof & Watch-Lantern Assembly (clean 3D order: Rear merlons -> Pitched roof -> Elevated Lantern Cupola -> Front merlons!)
    // Rear Donjon merlons behind roof
    drawIsoPrism(ctx, gx - 0.83, gy - 0.72, 0.16, 0.22, donjonH + 8, '#EBE4D6', '#B3A893', '#877C68', undefined, false, donjonH + 2.5);
    drawIsoPrism(ctx, gx - 0.72, gy - 0.83, 0.22, 0.16, donjonH + 8, '#EBE4D6', '#B3A893', '#877C68', undefined, false, donjonH + 2.5);
    drawIsoPrism(ctx, gx - 0.83, gy - 0.24, 0.16, 0.22, donjonH + 8, '#EBE4D6', '#B3A893', '#877C68', undefined, false, donjonH + 2.5);
    drawIsoPrism(ctx, gx - 0.24, gy - 0.83, 0.22, 0.16, donjonH + 8, '#EBE4D6', '#B3A893', '#877C68', undefined, false, donjonH + 2.5);

    // Recessed Royal Pitched Terracotta Roof seated inside Donjon parapet
    drawPeakedIsoRoof(ctx, gx, gy, 1.54, 1.54, donjonH + 2.5, 19, '#9E2A22', '#7C1E17', '#5C140F');

    // Elevated Stone Watch-Lantern Cupola resting cleanly ON TOP of the pitched roof ridge (baseElevPx = donjonH + 14)
    drawIsoPrism(ctx, gx, gy, 0.62, 0.62, donjonH + 26, '#E8E0D1', '#C2B7A3', '#968B77', outline, false, donjonH + 13);
    // Tiny arched lantern louver windows on SE & SW faces of cupola
    for (const [lxOff, lyOff] of [
      [0.32, 0.0],
      [0.0, 0.32],
    ]) {
      const lp = gridToIsoLocal(gx + lxOff, gy + lyOff);
      ctx.fillStyle = '#3E2D1E';
      ctx.beginPath();
      ctx.roundRect(lp.x - 2.0, lp.y - (donjonH + 24), 4.0, 6.0, [2, 2, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(lp.x - 1.1, lp.y - (donjonH + 22.5), 2.2, 3.8);
    }
    drawPeakedIsoRoof(ctx, gx, gy, 0.70, 0.70, donjonH + 26, 11, '#B45309', '#92400E', '#78350F');

    // Front SE & SW Donjon Battlements drawn AFTER roof so they cleanly crown and frame the roof eaves!
    for (const mOff of [-0.74, -0.25, 0.25, 0.74]) {
      drawIsoPrism(ctx, gx + mOff, gy + 0.83, 0.22, 0.16, donjonH + 8.5, '#EFE9DC', '#B7AC97', '#8B806C', undefined, false, donjonH + 2.5);
      drawIsoPrism(ctx, gx + 0.83, gy + mOff, 0.16, 0.22, donjonH + 8.5, '#EFE9DC', '#B7AC97', '#8B806C', undefined, false, donjonH + 2.5);
    }

    // Golden Spire Finial & Fluttering Royal Flag at 140px Apex
    const apexBaseY = donjonH + 37;
    const wave = Math.sin(now * 0.005) * 3;
    ctx.fillStyle = '#E0A526';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y - apexBaseY, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#FFF8EB';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y - apexBaseY);
    ctx.lineTo(pos.x, pos.y - e.keepBannerApex);
    ctx.stroke();

    ctx.fillStyle = VISUAL_PALETTE.playerBanner;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y - e.keepBannerApex);
    ctx.lineTo(pos.x + 28, pos.y - e.keepBannerApex + 8 + wave);
    ctx.lineTo(pos.x, pos.y - e.keepBannerApex + 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#E0A526';
    ctx.fillRect(pos.x + 6, pos.y - e.keepBannerApex + 5 + wave * 0.2, 6, 4.5);

    // 7. Visible Lower Bastion Battlements + Front South Corner Turret (drawn in front of Donjon!)
    for (const mOff of [-0.62, -0.20, 0.22, 0.62]) {
      drawIsoPrism(ctx, gx + mOff, gy + 1.22, 0.22, 0.15, bastionH + 7.5, '#E6DFD0', '#AFA48F', '#847966', undefined, false, bastionH + 2.5);
    }
    for (const mOff of [-0.64, 0.64]) {
      drawIsoPrism(ctx, gx + 1.22, gy + mOff, 0.15, 0.22, bastionH + 7.5, '#E6DFD0', '#AFA48F', '#847966', undefined, false, bastionH + 2.5);
    }

    // Front South Corner Turret (anchors the front-center bastion corner cleanly)
    drawIsoPrism(ctx, gx + 1.04, gy + 1.04, 0.62, 0.62, turretH, '#E2DAC9', '#B8AD98', '#8F8470', outline, true);
    drawIsoPrism(ctx, gx + 1.04, gy + 1.04, 0.68, 0.68, turretH + 2, '#E6DFD0', '#A89D88', '#807563', undefined, false, turretH - 2);
    for (const [mx, my] of [
      [-0.21, -0.21],
      [0.21, -0.21],
      [-0.21, 0.21],
      [0.21, 0.21],
    ]) {
      drawIsoPrism(ctx, gx + 1.04 + mx, gy + 1.04 + my, 0.15, 0.15, turretH + 7, '#EDE6D8', '#B3A893', '#877C68', undefined, false, turretH + 2);
    }
    const fSlit = gridToIsoLocal(gx + 1.23, gy + 1.23);
    ctx.fillStyle = '#241D15';
    ctx.fillRect(fSlit.x - 1.2, fSlit.y - turretH + 11, 2.4, 10);

    // 8. Grounded Royal Entrance Portico & Arched Double-Oak Doors on SE Bastion Face!
    drawIsoPrism(ctx, gx + 1.15, stairGy, 0.22, 0.84, 33, '#DDD4C3', '#A79C87', '#7F7462', outline);
    drawIsoPrism(ctx, gx + 1.15, stairGy, 0.28, 0.90, 35.5, '#E6DFD0', '#B3A893', '#8A7E6B', undefined, false, 32.5);
    for (const pm of [-0.28, 0.0, 0.28]) {
      drawIsoPrism(ctx, gx + 1.20, stairGy + pm, 0.13, 0.17, 39, '#EDE6D8', '#B8AD98', '#8F8470', undefined, false, 35.5);
    }
    const portal = gridToIsoLocal(gx + 1.26, stairGy);
    ctx.fillStyle = '#2A180B';
    ctx.beginPath();
    ctx.roundRect(portal.x - 8.5, portal.y - 29.5, 17, 23.5, [8.5, 8.5, 0, 0]);
    ctx.fill();
    ctx.strokeStyle = level >= 2 ? '#FBBF24' : '#D4A359';
    ctx.lineWidth = level >= 2 ? 2.0 : 1.4;
    ctx.stroke();
    ctx.fillStyle = '#4E2F17';
    ctx.beginPath();
    ctx.roundRect(portal.x - 7.0, portal.y - 28.0, 14, 22.0, [7, 7, 0, 0]);
    ctx.fill();
    ctx.strokeStyle = '#1E1B18';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(portal.x, portal.y - 27.5);
    ctx.lineTo(portal.x, portal.y - 6);
    ctx.moveTo(portal.x - 6.0, portal.y - 18.5);
    ctx.lineTo(portal.x + 6.0, portal.y - 18.5);
    ctx.moveTo(portal.x - 6.0, portal.y - 11.5);
    ctx.lineTo(portal.x + 6.0, portal.y - 11.5);
    ctx.stroke();

    // Twin flaming iron wall sconces spaced wider cleanly off the doorway piers
    for (const sOff of [-0.46, 0.46]) {
      const sc = gridToIsoLocal(gx + 1.27, stairGy + sOff);
      const flick = 0.85 + Math.sin(now * 0.015 + sOff * 8) * 0.15;
      ctx.fillStyle = 'rgba(249, 115, 22, 0.20)';
      ctx.beginPath();
      ctx.arc(sc.x, sc.y - 23.5, 6.5 * flick, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.fillRect(sc.x - 1, sc.y - 22.5, 2, 5);
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.arc(sc.x, sc.y - 24, 2.4 * flick, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(sc.x, sc.y - 24.5, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    drawMasonryCracksAndHp(ctx, gx, gy, apexBaseY + 4, hpRatio);
    return;
  }

  if (id === 'barracks_1') {
    const bp = STAGE1_BLUEPRINTS.barracks_1;
    const e = CASTLE_ENGINEERING.elevationsPx;
    if (bp) drawBlueprintPlinth(ctx, bp, '#D8B676', '#B59558', '#8F733E', outline, 3);

    drawIsoPrism(ctx, gx - 0.55, gy - 0.55, 1.75, 1.5, e.workshopEaves, '#B8AD98', '#8E7F6B', '#6E6150', outline, true);
    drawPeakedIsoRoof(ctx, gx - 0.55, gy - 0.55, 1.9, 1.65, e.workshopEaves, e.workshopRoofPeak - e.workshopEaves, '#2C63A8', '#1F4980', '#16355E');

    const bDoor = gridToIsoLocal(gx - 0.55, gy + 0.2);
    ctx.fillStyle = '#4A311B';
    ctx.fillRect(bDoor.x - 4.5, bDoor.y - e.workshopDoor, 9, e.workshopDoor);

    if (level >= 2) {
      const bTop = gridToIsoLocal(gx - 0.55, gy - 0.55);
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(bTop.x, bTop.y - e.workshopRoofPeak);
      ctx.lineTo(bTop.x, bTop.y - e.workshopRoofPeak - 14);
      ctx.stroke();
      ctx.fillStyle = '#2563EB';
      ctx.beginPath();
      ctx.moveTo(bTop.x, bTop.y - e.workshopRoofPeak - 14);
      ctx.lineTo(bTop.x + 11, bTop.y - e.workshopRoofPeak - 10);
      ctx.lineTo(bTop.x, bTop.y - e.workshopRoofPeak - 6);
      ctx.closePath();
      ctx.fill();
    }

    const tgt = gridToIsoLocal(gx + 0.95, gy - 0.15);
    ctx.strokeStyle = '#6B4C2B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tgt.x - 4, tgt.y);
    ctx.lineTo(tgt.x, tgt.y - 10);
    ctx.lineTo(tgt.x + 4, tgt.y);
    ctx.stroke();
    ctx.fillStyle = '#E8D29D';
    ctx.beginPath();
    ctx.arc(tgt.x, tgt.y - 11, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(tgt.x, tgt.y - 11, 2, 0, Math.PI * 2);
    ctx.fill();

    const d1 = gridToIsoLocal(gx + 0.72, gy + 0.72);
    ctx.strokeStyle = '#6B4C2B';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(d1.x, d1.y);
    ctx.lineTo(d1.x, d1.y - 13);
    ctx.moveTo(d1.x - 5, d1.y - 9);
    ctx.lineTo(d1.x + 5, d1.y - 9);
    ctx.stroke();
    ctx.fillStyle = '#D9B675';
    ctx.beginPath();
    ctx.arc(d1.x, d1.y - 14, 2.8, 0, Math.PI * 2);
    ctx.fill();

    for (const [rxOff, ryOff] of [
      [-0.2, 0.78],
      [0.35, 1.05],
    ]) {
      const rPos = gridToIsoLocal(gx + rxOff, gy + ryOff);
      ctx.strokeStyle = '#5D4026';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rPos.x - 10, rPos.y);
      ctx.lineTo(rPos.x - 10, rPos.y - 11);
      ctx.moveTo(rPos.x + 10, rPos.y);
      ctx.lineTo(rPos.x + 10, rPos.y - 11);
      ctx.moveTo(rPos.x - 11, rPos.y - 8);
      ctx.lineTo(rPos.x + 11, rPos.y - 8);
      ctx.stroke();

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      for (let i = -6; i <= 3; i += 4.5) {
        ctx.beginPath();
        ctx.moveTo(rPos.x + i, rPos.y);
        ctx.lineTo(rPos.x + i + 1.5, rPos.y - 14);
        ctx.stroke();
      }
      ctx.fillStyle = '#1F5AA6';
      ctx.strokeStyle = '#E0A526';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(rPos.x + 7, rPos.y - 5, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    drawMasonryCracksAndHp(ctx, gx - 0.55, gy - 0.55, e.workshopRoofPeak + 4, hpRatio);
    return;
  }

  if (id === 'forge_1') {
    const bp = STAGE1_BLUEPRINTS.forge_1;
    const e = CASTLE_ENGINEERING.elevationsPx;
    const active = workersAssigned > 0;
    const craftedTools = workshopOpts?.inventory?.craftedTools ?? 14;
    const forgedWeapons = workshopOpts?.inventory?.forgedWeapons ?? 10;
    const ironStock = workshopOpts?.ironStock ?? 40;

    // 1. Stone & Cinder Foundation Plinth (exact 2×2 tile footprint: 19..20, 26..27)
    if (bp) drawBlueprintPlinth(ctx, bp, '#7D7265', '#5C5349', '#443D35', outline, 4);

    // Dark soot-stained stone hearth floor & cobbled apron
    const apronN = gridToIsoLocal(gx - 0.85, gy + 0.05);
    const apronE = gridToIsoLocal(gx + 0.85, gy + 0.05);
    const apronS = gridToIsoLocal(gx + 0.85, gy + 0.88);
    const apronW = gridToIsoLocal(gx - 0.85, gy + 0.88);
    ctx.fillStyle = 'rgba(32, 27, 23, 0.36)';
    ctx.beginPath();
    ctx.moveTo(apronN.x, apronN.y - 4);
    ctx.lineTo(apronE.x, apronE.y - 4);
    ctx.lineTo(apronS.x, apronS.y - 4);
    ctx.lineTo(apronW.x, apronW.y - 4);
    ctx.closePath();
    ctx.fill();

    // 2. North-East Open-Bay Tool & Armory Warehouse Shed (مخزن الأدوات والأسلحة)
    // Back timber wall + 2:1 isometric open shed roof so interior tool/weapon racks & chests are unobstructed
    drawIsoPrism(
      ctx,
      gx + 0.44,
      gy - 0.68,
      0.92,
      0.34,
      19,
      '#8C663F',
      '#6E4E2E',
      '#52381F',
      outline,
      false
    );
    // Front timber corner posts supporting the Tool Warehouse eaves
    for (const [px, py] of [
      [gx + 0.04, gy - 0.04],
      [gx + 0.88, gy - 0.04],
    ]) {
      const post = gridToIsoLocal(px, py);
      ctx.strokeStyle = '#5C3D22';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(post.x, post.y - 4);
      ctx.lineTo(post.x, post.y - 19);
      ctx.stroke();
    }
    // Tool Warehouse Floor Deck
    drawIsoPrism(
      ctx,
      gx + 0.45,
      gy - 0.34,
      0.88,
      0.66,
      5,
      '#A67F54',
      '#82613B',
      '#614628'
    );

    // True 2:1 Isometric Tool Pegboard Rail inside Warehouse (pickaxes, axes, scythes, hammers)
    const railL = gridToIsoLocal(gx + 0.06, gy - 0.46);
    const railR = gridToIsoLocal(gx + 0.82, gy - 0.46);
    ctx.strokeStyle = '#C79B63';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(railL.x, railL.y - 14);
    ctx.lineTo(railR.x, railR.y - 14);
    ctx.stroke();
    const visibleTools = Math.min(5, Math.max(2, Math.floor(craftedTools / 5)));
    for (let ti = 0; ti < visibleTools; ti++) {
      const frac = (ti + 0.5) / visibleTools;
      const hx = railL.x + (railR.x - railL.x) * frac;
      const hy = railL.y + (railR.y - railL.y) * frac;
      ctx.strokeStyle = '#9C7349';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(hx, hy - 14);
      ctx.lineTo(hx, hy - 7);
      ctx.stroke();
      ctx.fillStyle = ti % 2 === 0 ? '#E2E8F0' : '#CBD5E1';
      ctx.fillRect(hx - 1.8, hy - 14.5, 3.6, 2.0);
    }

    // Stacked Oak Tool Chests inside Tool Warehouse
    const chestCount = Math.min(3, Math.max(1, Math.floor(craftedTools / 10)));
    for (let ci = 0; ci < chestCount; ci++) {
      const cp = gridToIsoLocal(gx + 0.14 + ci * 0.24, gy - 0.18);
      ctx.fillStyle = ci % 2 === 0 ? '#8B5A2B' : '#734720';
      ctx.fillRect(cp.x - 3.5, cp.y - 8, 6.4, 4.4);
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(cp.x - 3.5, cp.y - 8, 6.4, 4.4);
    }

    // Sloped Timber-Shingle Warehouse Roof over back posts
    drawPeakedIsoRoof(
      ctx,
      gx + 0.45,
      gy - 0.42,
      1.04,
      0.94,
      19,
      9,
      '#8B5A2B',
      '#6E451E',
      '#523314'
    );

    // Open Forged Weapons & Shield Rack on East Porch of Tool Warehouse
    const wRackL = gridToIsoLocal(gx + 0.84, gy - 0.28);
    const wRackR = gridToIsoLocal(gx + 0.84, gy + 0.14);
    ctx.strokeStyle = '#5C3D22';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(wRackL.x, wRackL.y - 4);
    ctx.lineTo(wRackL.x, wRackL.y - 14);
    ctx.moveTo(wRackR.x, wRackR.y - 4);
    ctx.lineTo(wRackR.x, wRackR.y - 14);
    ctx.moveTo(wRackL.x, wRackL.y - 12);
    ctx.lineTo(wRackR.x, wRackR.y - 12);
    ctx.stroke();
    const visibleWeapons = Math.min(4, Math.max(2, Math.floor(forgedWeapons / 4)));
    for (let wi = 0; wi < visibleWeapons; wi++) {
      const frac = (wi + 0.5) / visibleWeapons;
      const wx = wRackL.x + (wRackR.x - wRackL.x) * frac;
      const wy = wRackL.y + (wRackR.y - wRackL.y) * frac;
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(wx, wy - 4);
      ctx.lineTo(wx + 0.6, wy - 15.2);
      ctx.stroke();
      ctx.fillStyle = '#E0A526';
      ctx.fillRect(wx - 1.3, wy - 6.6, 2.8, 1.1);
    }
    // Bossed Royal Heater Shield leaning on weapon stand
    ctx.fillStyle = '#1E3A8A';
    ctx.strokeStyle = '#E0A526';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(wRackR.x + 2.5, wRackR.y - 7.5, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Stacked Silver-Grey Iron Ingots outside warehouse threshold
    const ingotPile = gridToIsoLocal(gx + 0.48, gy + 0.08);
    const ingotRows = Math.min(3, Math.max(1, Math.floor(ironStock / 25) + 1));
    for (let ir = 0; ir < ingotRows; ir++) {
      ctx.fillStyle = ir % 2 === 0 ? '#CBD5E1' : '#94A3B8';
      ctx.fillRect(ingotPile.x - 4 + ir * 1.2, ingotPile.y - 4 - ir * 2.2, 7.8, 2.1);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.6;
      ctx.strokeRect(ingotPile.x - 4 + ir * 1.2, ingotPile.y - 4 - ir * 2.2, 7.8, 2.1);
    }

    // 3. West/Back Zone: Heavy Stone Blast Furnace & Iron-Strapped Cupola Chimney (المسبك)
    drawIsoPrism(
      ctx,
      gx - 0.45,
      gy - 0.42,
      0.92,
      0.86,
      23,
      '#80766B',
      '#5E564E',
      '#47403A',
      outline,
      true
    );
    // Horizontal black iron binding straps around smelting kiln
    for (const bandH of [10, 18]) {
      const bW = gridToIsoLocal(gx - 0.91, gy + 0.01);
      const bS = gridToIsoLocal(gx + 0.01, gy + 0.01);
      const bE = gridToIsoLocal(gx + 0.01, gy - 0.85);
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(bW.x, bW.y - bandH);
      ctx.lineTo(bS.x, bS.y - bandH);
      ctx.lineTo(bE.x, bE.y - bandH);
      ctx.stroke();
    }

    // Tall Tapered Stone & Brick Cupola Chimney Stack
    const chimH = e.workshopRoofPeak + (level >= 2 ? 7 : 2);
    drawIsoPrism(ctx, gx - 0.54, gy - 0.52, 0.56, 0.56, 30, '#6E665E', '#524B45', '#3D3732');
    drawIsoPrism(ctx, gx - 0.54, gy - 0.52, 0.44, 0.44, chimH, '#9A3412', '#7C2D12', '#571D0C');
    const chimTop = gridToIsoLocal(gx - 0.54, gy - 0.52);
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(chimTop.x - 7.5, chimTop.y - chimH - 1.5, 15, 2.4);

    // Rising smoke & hot ember sparks
    const smokeIntensity = active ? 1 : 0.3;
    for (let sIdx = 0; sIdx < 4; sIdx++) {
      const cycle = (now * (active ? 0.00085 : 0.00045) + sIdx * 0.25) % 1;
      ctx.fillStyle = active
        ? `rgba(145, 138, 132, ${(1 - cycle) * 0.52 * smokeIntensity})`
        : `rgba(180, 174, 168, ${(1 - cycle) * 0.35})`;
      ctx.beginPath();
      ctx.arc(
        chimTop.x + Math.sin(cycle * 5 + sIdx) * 3.5,
        chimTop.y - (chimH + 2) - cycle * 21,
        2.6 + cycle * 4.0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      if (active && sIdx % 2 === 0) {
        ctx.fillStyle = `rgba(251, 146, 60, ${(1 - cycle) * 0.9})`;
        ctx.fillRect(
          chimTop.x + Math.cos(cycle * 9 + sIdx) * 4,
          chimTop.y - (chimH + 3) - cycle * 15,
          1.6,
          1.6
        );
      }
    }

    // 4. Elevated Compact Rear Canopy over Quench & Hearth Side (kept clear of foreground anvil/furnace!)
    const canopyCenter = { gx: gx - 0.16, gy: gy + 0.18 };
    for (const [pxOff, pyOff] of [
      [-0.32, -0.22],
      [0.32, -0.22],
      [-0.32, 0.22],
      [0.32, 0.22],
    ]) {
      const post = gridToIsoLocal(canopyCenter.gx + pxOff, canopyCenter.gy + pyOff);
      ctx.strokeStyle = '#5C3D22';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(post.x, post.y - 3);
      ctx.lineTo(post.x, post.y - 21);
      ctx.stroke();
    }
    drawPeakedIsoRoof(
      ctx,
      canopyCenter.gx,
      canopyCenter.gy,
      0.82,
      0.66,
      21,
      8,
      '#475569',
      '#334155',
      '#1E293B'
    );

    // Arched Brick Furnace Throat + Glowing Molten Fire (clear foreground view on east-south face)
    const hearth = gridToIsoLocal(gx - 0.14, gy + 0.04);
    const bellowsPump = active ? Math.sin(now * 0.012) : 0;
    const glow = active ? 0.84 + bellowsPump * 0.15 : 0.55 + Math.sin(now * 0.006) * 0.12;
    const fHaloR = active ? 22 : 14;
    ctx.fillStyle = `rgba(251, 146, 60, ${0.24 * glow})`;
    ctx.beginPath();
    ctx.arc(hearth.x, hearth.y - 8, fHaloR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(253, 224, 71, ${0.28 * glow})`;
    ctx.beginPath();
    ctx.arc(hearth.x, hearth.y - 8, fHaloR * 0.52, 0, Math.PI * 2);
    ctx.fill();

    // Brick arch surround
    ctx.fillStyle = '#7C2D12';
    ctx.beginPath();
    ctx.roundRect(hearth.x - 6.8, hearth.y - 15.5, 13.6, 11.5, [6, 6, 0, 0]);
    ctx.fill();
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 1.0;
    ctx.stroke();
    // Molten orange-yellow hearth coals
    ctx.fillStyle = `rgba(249, 115, 22, ${glow})`;
    ctx.beginPath();
    ctx.roundRect(hearth.x - 4.8, hearth.y - 13.5, 9.6, 9.2, [4.5, 4.5, 0, 0]);
    ctx.fill();
    ctx.fillStyle = active ? '#FEF08A' : '#FDBA74';
    ctx.fillRect(hearth.x - 2.6, hearth.y - 9.5, 5.2, 4.5);

    // Molten Slag & Cast Ingot Molds right before furnace throat
    const moldPos = gridToIsoLocal(gx - 0.16, gy + 0.24);
    ctx.fillStyle = '#334155';
    ctx.fillRect(moldPos.x - 6, moldPos.y - 6, 12, 4.2);
    for (let mi = 0; mi < 3; mi++) {
      ctx.fillStyle = active ? '#FB923C' : '#94A3B8';
      ctx.fillRect(moldPos.x - 4.8 + mi * 3.6, moldPos.y - 5.3, 2.6, 2.5);
    }

    // 5. Animated Mechanical Leather & Oak Bellows (المنفاخ) beside Furnace
    const bellowsPos = gridToIsoLocal(gx - 0.72, gy + 0.24);
    const pumpShift = active ? (bellowsPump + 1) * 1.5 : 0;
    ctx.strokeStyle = '#5C3D22';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(bellowsPos.x - 5, bellowsPos.y - 3);
    ctx.lineTo(bellowsPos.x - 2, bellowsPos.y - 10);
    ctx.lineTo(bellowsPos.x + 2, bellowsPos.y - 3);
    ctx.stroke();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(bellowsPos.x + 2, bellowsPos.y - 9);
    ctx.lineTo(bellowsPos.x + 9, bellowsPos.y - 10);
    ctx.stroke();
    ctx.fillStyle = '#451A03';
    ctx.beginPath();
    ctx.moveTo(bellowsPos.x - 7, bellowsPos.y - 10 - pumpShift);
    ctx.lineTo(bellowsPos.x + 3, bellowsPos.y - 10);
    ctx.lineTo(bellowsPos.x + 3, bellowsPos.y - 7);
    ctx.lineTo(bellowsPos.x - 7, bellowsPos.y - 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(bellowsPos.x - 8, bellowsPos.y - 10.5 - pumpShift);
    ctx.lineTo(bellowsPos.x + 3, bellowsPos.y - 10);
    ctx.stroke();

    // Charcoal & Iron Ore Fuel Bunker
    const oreBin = gridToIsoLocal(gx - 0.68, gy + 0.68);
    ctx.fillStyle = '#6B4626';
    ctx.fillRect(oreBin.x - 6, oreBin.y - 8, 12, 5.5);
    ctx.strokeStyle = '#3F2714';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(oreBin.x - 6, oreBin.y - 8, 12, 5.5);
    ctx.fillStyle = '#1C1917';
    ctx.beginPath();
    ctx.arc(oreBin.x - 2.5, oreBin.y - 8.5, 2.2, 0, Math.PI * 2);
    ctx.arc(oreBin.x + 1.5, oreBin.y - 9, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.arc(oreBin.x + 3.5, oreBin.y - 8, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // 6. Iron-Hooped Water Quenching Barrel + Steam Wisps
    const barrel = gridToIsoLocal(gx + 0.14, gy + 0.34);
    ctx.fillStyle = '#6B4226';
    ctx.fillRect(barrel.x - 3.8, barrel.y - 10.5, 7.6, 7.5);
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(barrel.x - 3.8, barrel.y - 8.2);
    ctx.lineTo(barrel.x + 3.8, barrel.y - 8.2);
    ctx.moveTo(barrel.x - 3.8, barrel.y - 5.2);
    ctx.lineTo(barrel.x + 3.8, barrel.y - 5.2);
    ctx.stroke();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.ellipse(barrel.x, barrel.y - 10.5, 3.6, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
    if (active) {
      const steamT = (now * 0.0012) % 1;
      ctx.fillStyle = `rgba(226, 232, 240, ${(1 - steamT) * 0.45})`;
      ctx.beginPath();
      ctx.arc(barrel.x + Math.sin(steamT * 4) * 1.5, barrel.y - 12 - steamT * 8, 2 + steamT * 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Spinning Sandstone Grindstone Wheel (unobstructed foreground-left)
    const grind = gridToIsoLocal(gx - 0.12, gy + 0.72);
    ctx.strokeStyle = '#6B4626';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(grind.x - 4, grind.y - 3);
    ctx.lineTo(grind.x - 1, grind.y - 8);
    ctx.lineTo(grind.x + 3, grind.y - 3);
    ctx.stroke();
    ctx.fillStyle = '#A8A29E';
    ctx.strokeStyle = '#57534E';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(grind.x, grind.y - 9.5, 4.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const wheelAng = active ? now * 0.015 : 0.4;
    ctx.strokeStyle = '#44403C';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(grind.x - Math.cos(wheelAng) * 3.2, grind.y - 9.5 - Math.sin(wheelAng) * 3.2);
    ctx.lineTo(grind.x + Math.cos(wheelAng) * 3.2, grind.y - 9.5 + Math.sin(wheelAng) * 3.2);
    ctx.stroke();
    if (active && Math.sin(now * 0.025) > 0.2) {
      ctx.fillStyle = '#FDBA74';
      ctx.fillRect(grind.x + 3.5, grind.y - 11, 1.5, 1.5);
      ctx.fillRect(grind.x + 5, grind.y - 9, 1.3, 1.3);
    }

    // 8. Detailed Steel Horn-Anvil on Iron-Banded Oak Stump (unobstructed foreground-center)
    const anvil = gridToIsoLocal(gx + 0.40, gy + 0.54);
    ctx.fillStyle = '#5C3D22';
    ctx.fillRect(anvil.x - 3.6, anvil.y - 8.5, 7.2, 5.5);
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(anvil.x - 3.8, anvil.y - 7.2, 7.6, 1.2);
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(anvil.x - 4.6, anvil.y - 8.5);
    ctx.lineTo(anvil.x + 3.6, anvil.y - 8.5);
    ctx.lineTo(anvil.x + 2.6, anvil.y - 11.2);
    ctx.lineTo(anvil.x + 6.4, anvil.y - 11.8);
    ctx.lineTo(anvil.x + 2.4, anvil.y - 12.8);
    ctx.lineTo(anvil.x - 4.4, anvil.y - 12.8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#64748B';
    ctx.fillRect(anvil.x - 4.4, anvil.y - 13.2, 7.0, 1.5);
    if (active) {
      ctx.fillStyle = '#FB923C';
      ctx.fillRect(anvil.x - 3.2, anvil.y - 14.1, 6.2, 1.4);
      if (Math.sin(now * 0.018) > 0.6) {
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(anvil.x + 3.5, anvil.y - 15.2, 1.8, 0, Math.PI * 2);
        ctx.arc(anvil.x - 2.8, anvil.y - 16.0, 1.4, 0, Math.PI * 2);
        ctx.arc(anvil.x + 1.0, anvil.y - 17.0, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 9. Staged Blacksmith Transport Cart at South-East Loading Apron (عربة المسبك والأدوات)
    drawParkedTransportCart(
      ctx,
      gx + 0.74,
      gy + 0.74,
      'handcart',
      workshopOpts?.hasActiveForgeCart ? 'tools' : 'iron_tools',
      1
    );

    drawMasonryCracksAndHp(ctx, gx - 0.12, gy - 0.12, chimH + 2, hpRatio);
    return;
  }

  if (id === 'quarry_1') {
    const bp = STAGE1_BLUEPRINTS.quarry_1;
    if (bp) drawBlueprintPlinth(ctx, bp, '#968C7C', '#786F61', '#5C5449', outline, 3);

    drawIsoPrism(ctx, gx - 0.1, gy - 0.55, 2.3, 1.4, 28, '#9E9484', '#7D7364', '#635B4E', outline, true);
    drawIsoPrism(ctx, gx - 0.65, gy - 0.55, 1.25, 1.05, 38, '#B3A896', '#8D8270', '#6E6455', undefined, true);
    drawIsoPrism(ctx, gx + 0.58, gy - 0.45, 0.85, 0.8, 20, '#8A8070', '#6F6557', '#564E43');

    const qTop = gridToIsoLocal(gx - 0.65, gy - 0.55);
    ctx.strokeStyle = 'rgba(35, 28, 20, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(qTop.x - 10, qTop.y - 30);
    ctx.lineTo(qTop.x + 5, qTop.y - 18);
    ctx.lineTo(qTop.x - 3, qTop.y - 6);
    ctx.moveTo(qTop.x + 8, qTop.y - 25);
    ctx.lineTo(qTop.x + 16, qTop.y - 12);
    ctx.stroke();

    const craneBase = gridToIsoLocal(gx + 0.15, gy - 0.15);
    const hoistOffset = workersAssigned > 0 ? Math.sin(now * 0.0038) * 5.5 : 0;
    const armShift = workersAssigned > 0 ? Math.cos(now * 0.0022) * 2.2 : 0;
    ctx.strokeStyle = '#6B4C2B';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(craneBase.x, craneBase.y);
    ctx.lineTo(craneBase.x, craneBase.y - 36);
    ctx.lineTo(craneBase.x + 16 + armShift, craneBase.y - 42);
    ctx.moveTo(craneBase.x, craneBase.y - 25);
    ctx.lineTo(craneBase.x + 10 + armShift * 0.6, craneBase.y - 38);
    ctx.stroke();
    ctx.strokeStyle = '#D6C4A4';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(craneBase.x + 16 + armShift, craneBase.y - 42);
    ctx.lineTo(craneBase.x + 16 + armShift, craneBase.y - 26 + hoistOffset);
    ctx.stroke();
    ctx.fillStyle = '#CFC6B4';
    ctx.fillRect(craneBase.x + 12 + armShift, craneBase.y - 26 + hoistOffset, 8, 7);

    drawIsoPrism(ctx, gx + 0.3, gy + 0.45, 0.72, 0.6, level >= 2 ? 11 : 8, '#DBD4C6', '#BEB4A2', '#948977');
    drawIsoPrism(ctx, gx + 1.0, gy + 0.45, 0.55, 0.5, level >= 2 ? 9 : 6, '#DBD4C6', '#BEB4A2', '#948977');

    if (workersAssigned <= 0) {
      drawMovingOxCart(ctx, gx + 1.15, gy + 1.05, 1, 0, false, 0);
    }
    drawMasonryCracksAndHp(ctx, gx, gy - 0.55, 42, hpRatio);
    return;
  }

  if (id === 'lumber_1') {
    const bp = STAGE1_BLUEPRINTS.lumber_1;
    const e = CASTLE_ENGINEERING.elevationsPx;
    if (bp) drawBlueprintPlinth(ctx, bp, '#967A52', '#755C3B', '#58442A', outline, 3);

    drawIsoPrism(ctx, gx - 0.2, gy - 0.2, 1.55, 1.4, e.civilianEaves, '#967148', '#735331', '#573D22', outline);
    drawPeakedIsoRoof(ctx, gx - 0.2, gy - 0.2, 1.7, 1.55, e.civilianEaves, e.civilianRoofPeak - e.civilianEaves, '#6B4B2A', '#563B20', '#422C16');

    const lDoor = gridToIsoLocal(gx - 0.2, gy + 0.5);
    ctx.fillStyle = '#3B2312';
    ctx.fillRect(lDoor.x - 4, lDoor.y - e.civilianDoor, 8, e.civilianDoor);

    drawIsoPrism(ctx, gx + 0.85, gy + 0.25, 0.9, 0.6, level >= 2 ? 10 : 7, '#A67F54', '#82613B', '#614628');
    const logFace = gridToIsoLocal(gx + 1.3, gy + 0.25);
    ctx.fillStyle = '#E6C999';
    ctx.beginPath();
    ctx.arc(logFace.x - 4, logFace.y - 3, 2.3, 0, Math.PI * 2);
    ctx.arc(logFace.x + 1, logFace.y - 4, 2.3, 0, Math.PI * 2);
    ctx.fill();

    const stump = gridToIsoLocal(gx - 0.9, gy + 0.75);
    ctx.fillStyle = '#7A5634';
    ctx.fillRect(stump.x - 4, stump.y - 5, 8, 6);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(stump.x, stump.y - 5);
    ctx.lineTo(stump.x + 5, stump.y - 12);
    ctx.stroke();
    drawMasonryCracksAndHp(ctx, gx - 0.2, gy - 0.2, e.civilianRoofPeak + 4, hpRatio);
    return;
  }

  if (id === 'farm_1') {
    const bp = STAGE1_BLUEPRINTS.farm_1;
    const e = CASTLE_ENGINEERING.elevationsPx;
    if (bp) drawBlueprintPlinth(ctx, bp, '#6F8E3B', '#57702C', '#435820', outline, 3);

    for (const row of [-0.45, -0.05, 0.35, 0.75, 1.1]) {
      const sway = Math.sin(now * 0.0036 + row * 4.5) * 1.4;
      const w1 = gridToIsoLocal(gx - 0.75, gy + row);
      const w2 = gridToIsoLocal(gx + 0.75, gy + row);
      ctx.strokeStyle = '#E0B44A';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(w1.x, w1.y - 3);
      ctx.quadraticCurveTo((w1.x + w2.x) * 0.5 + sway, (w1.y + w2.y) * 0.5 - 5.5, w2.x + sway, w2.y - 3.5);
      ctx.stroke();
    }
    drawIsoPrism(ctx, gx - 0.15, gy - 0.75, 1.35, 1.15, e.civilianEaves, '#C7B89E', '#9C8B74', '#7A6B57', outline);
    drawPeakedIsoRoof(ctx, gx - 0.15, gy - 0.75, 1.5, 1.3, e.civilianEaves, e.civilianRoofPeak - e.civilianEaves, '#C78A3B', '#A36D28', '#7D511B');
    const gDoor = gridToIsoLocal(gx - 0.15, gy - 0.17);
    ctx.fillStyle = '#4A2E17';
    ctx.fillRect(gDoor.x - 4, gDoor.y - e.civilianDoor + 1, 8, e.civilianDoor - 1);

    if (level >= 2) {
      drawIsoPrism(ctx, gx + 0.85, gy - 0.65, 0.58, 0.58, 12, '#EAB308', '#CA8A04', '#A16207');
    }

    const sc = gridToIsoLocal(gx + 0.45, gy + 0.9);
    ctx.strokeStyle = '#6B4C2B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sc.x, sc.y);
    ctx.lineTo(sc.x, sc.y - 13);
    ctx.moveTo(sc.x - 5, sc.y - 9);
    ctx.lineTo(sc.x + 5, sc.y - 9);
    ctx.stroke();
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(sc.x, sc.y - 14, 2.5, 0, Math.PI * 2);
    ctx.fill();
    drawMasonryCracksAndHp(ctx, gx - 0.15, gy - 0.75, e.civilianRoofPeak + 4, hpRatio);
    return;
  }

  if (id === 'market_1') {
    const bp = STAGE1_BLUEPRINTS.market_1;
    const deckElev = 3.5;
    if (bp) drawBlueprintPlinth(ctx, bp, '#D9C398', '#B79C6C', '#8F774B', outline, deckElev);

    const active = workersAssigned > 0;
    const lerpPt = (a: { x: number; y: number }, b: { x: number; y: number }, t: number) => ({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    });

    const drawStripedAwning = (
      bW: { x: number; y: number },
      bE: { x: number; y: number },
      fW: { x: number; y: number },
      fE: { x: number; y: number },
      topH: number,
      frontH: number,
      palette: string[],
      fringeColor: string,
      stripes = 7
    ) => {
      // Cast shadow underneath canopy
      ctx.fillStyle = 'rgba(28, 18, 10, 0.22)';
      ctx.beginPath();
      ctx.moveTo(bW.x, bW.y - deckElev);
      ctx.lineTo(bE.x, bE.y - deckElev);
      ctx.lineTo(fE.x + 2, fE.y - deckElev + 1.5);
      ctx.lineTo(fW.x + 2, fW.y - deckElev + 1.5);
      ctx.closePath();
      ctx.fill();

      for (let i = 0; i < stripes; i++) {
        const t0 = i / stripes;
        const t1 = (i + 1) / stripes;
        const p0 = lerpPt(bW, bE, t0);
        const p1 = lerpPt(bW, bE, t1);
        const p2 = lerpPt(fW, fE, t1);
        const p3 = lerpPt(fW, fE, t0);

        ctx.fillStyle = palette[i % palette.length];
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y - topH);
        ctx.lineTo(p1.x, p1.y - topH);
        ctx.lineTo(p2.x, p2.y - frontH);
        ctx.lineTo(p3.x, p3.y - frontH);
        ctx.closePath();
        ctx.fill();

        // Scalloped hanging valance fringe tab along front eave
        ctx.fillStyle = i % 2 === 0 ? palette[i % palette.length] : fringeColor;
        ctx.beginPath();
        ctx.moveTo(p3.x, p3.y - frontH);
        ctx.lineTo(p2.x, p2.y - frontH);
        ctx.lineTo((p2.x + p3.x) * 0.5, (p2.y + p3.y) * 0.5 - frontH + 3.0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(42, 26, 14, 0.45)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(bW.x, bW.y - topH);
      ctx.lineTo(bE.x, bE.y - topH);
      ctx.lineTo(fE.x, fE.y - frontH);
      ctx.lineTo(fW.x, fW.y - frontH);
      ctx.closePath();
      ctx.stroke();
    };

    const drawAmphora = (ax: number, ay: number, glaze: string, trim: string, scale = 1) => {
      ctx.fillStyle = 'rgba(20, 14, 10, 0.22)';
      ctx.beginPath();
      ctx.ellipse(ax + 1, ay, 3.6 * scale, 1.5 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = glaze;
      ctx.beginPath();
      ctx.ellipse(ax, ay - 4.4 * scale, 3.3 * scale, 4.4 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      // Neck & flared lip
      ctx.fillRect(ax - 1.3 * scale, ay - 9.8 * scale, 2.6 * scale, 2.2 * scale);
      ctx.fillStyle = trim;
      ctx.beginPath();
      ctx.ellipse(ax, ay - 9.8 * scale, 1.9 * scale, 0.8 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      // Specular ceramic highlight
      ctx.fillStyle = 'rgba(255, 248, 235, 0.45)';
      ctx.beginPath();
      ctx.ellipse(ax - 1.1 * scale, ay - 5.4 * scale, 0.7 * scale, 1.8 * scale, -0.25, 0, Math.PI * 2);
      ctx.fill();
    };

    // 1. Flagstone Courtyard Paving Seams & Central Woven Caravanserai Kilim Rug
    ctx.strokeStyle = 'rgba(118, 92, 54, 0.34)';
    ctx.lineWidth = 0.8;
    for (const px of [-0.9, -0.3, 0.3, 0.9]) {
      const a = gridToIsoLocal(gx + px, gy - 0.92);
      const b = gridToIsoLocal(gx + px, gy + 0.92);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - deckElev);
      ctx.lineTo(b.x, b.y - deckElev);
      ctx.stroke();
    }
    for (const py of [-0.45, 0.05, 0.55]) {
      const a = gridToIsoLocal(gx - 1.42, gy + py);
      const b = gridToIsoLocal(gx + 1.42, gy + py);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - deckElev);
      ctx.lineTo(b.x, b.y - deckElev);
      ctx.stroke();
    }

    // Ornate Crimson, Gold & Lapis Trade Carpet in Courtyard Center
    const rugCx = gx - 0.08;
    const rugCy = gy + 0.24;
    const rN = gridToIsoLocal(rugCx - 0.55, rugCy - 0.36);
    const rE = gridToIsoLocal(rugCx + 0.55, rugCy - 0.36);
    const rS = gridToIsoLocal(rugCx + 0.55, rugCy + 0.36);
    const rW = gridToIsoLocal(rugCx - 0.55, rugCy + 0.36);
    ctx.fillStyle = '#8C2323';
    ctx.beginPath();
    ctx.moveTo(rN.x, rN.y - deckElev);
    ctx.lineTo(rE.x, rE.y - deckElev);
    ctx.lineTo(rS.x, rS.y - deckElev);
    ctx.lineTo(rW.x, rW.y - deckElev);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#E0A526';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Inner lapis medallion inside carpet
    const mN = gridToIsoLocal(rugCx - 0.26, rugCy - 0.17);
    const mE = gridToIsoLocal(rugCx + 0.26, rugCy - 0.17);
    const mS = gridToIsoLocal(rugCx + 0.26, rugCy + 0.17);
    const mW = gridToIsoLocal(rugCx - 0.26, rugCy + 0.17);
    ctx.fillStyle = '#1E3A8A';
    ctx.beginPath();
    ctx.moveTo(mN.x, mN.y - deckElev);
    ctx.lineTo(mE.x, mE.y - deckElev);
    ctx.lineTo(mS.x, mS.y - deckElev);
    ctx.lineTo(mW.x, mW.y - deckElev);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#F5EFE6';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Carved Sandstone Corner Bollards along Courtyard Perimeter
    for (const [bx, by] of [
      [-1.34, -0.84],
      [1.34, -0.84],
      [-1.34, 0.84],
      [1.34, 0.84],
    ]) {
      drawIsoPrism(ctx, gx + bx, gy + by, 0.18, 0.18, 7.5, '#EFE3CC', '#C4AE85', '#998460', undefined, false, deckElev);
    }

    // 2. Main Arab Merchant Khan Pavilion (Back-Left: Arched Masonry + Parapet + Ribbed Dome + Striped Silk Awning)
    const khanGx = gx - 0.62;
    const khanGy = gy - 0.26;
    drawIsoPrism(
      ctx,
      khanGx,
      khanGy,
      1.32,
      1.1,
      18,
      '#EADBBF',
      '#C9B289',
      '#9B845E',
      outline,
      true,
      deckElev
    );

    // Dark cedar timber cornice tie-beam + crenellated roof parapet
    drawIsoPrism(
      ctx,
      khanGx,
      khanGy,
      1.38,
      1.16,
      20.2,
      '#EFE5D0',
      '#7C522B',
      '#5C3B1D',
      undefined,
      false,
      17.5
    );
    for (const [mx, my] of [
      [-0.54, -0.44],
      [0.0, -0.44],
      [0.54, -0.44],
      [-0.54, 0.44],
      [0.0, 0.44],
      [0.54, 0.44],
      [0.54, 0.0],
    ]) {
      drawIsoPrism(ctx, khanGx + mx, khanGy + my, 0.2, 0.18, 22.8, '#F5EFE2', '#CAB48D', '#9E8762', undefined, false, 20.0);
    }

    // Horseshoe Archway Alcove on the SW Courtyard Face of Khan
    const archCenter = gridToIsoLocal(khanGx, khanGy + 0.56);
    ctx.fillStyle = '#331E10';
    ctx.beginPath();
    ctx.roundRect(archCenter.x - 7.5, archCenter.y - 14.5, 15, 11, [7.5, 7.5, 0, 0]);
    ctx.fill();
    ctx.strokeStyle = '#F3E8D2';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Warm interior lantern & brass platter glint inside alcove
    ctx.fillStyle = 'rgba(251, 191, 36, 0.72)';
    ctx.beginPath();
    ctx.arc(archCenter.x, archCenter.y - 10.5, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Ribbed Arab Dome & Drum crowning the Khan Roof
    drawIsoPrism(
      ctx,
      khanGx,
      khanGy,
      0.74,
      0.68,
      24.5,
      '#EFE3CC',
      '#C4AE85',
      '#998460',
      undefined,
      false,
      20.0
    );
    if (level >= 2) {
      drawIsoPrism(
        ctx,
        khanGx,
        khanGy,
        0.77,
        0.71,
        25.8,
        '#14B8A6',
        '#0D9488',
        '#0F766E',
        undefined,
        false,
        23.2
      );
    }
    const domeCenter = gridToIsoLocal(khanGx, khanGy);
    const domeBaseY = domeCenter.y - (level >= 2 ? 25.5 : 24.5);
    const domeApexY = domeBaseY - (level >= 2 ? 13.5 : 11.5);
    // Pointed Ogee Arab Dome body (lit left + shaded right)
    ctx.fillStyle = '#D4943A';
    ctx.beginPath();
    ctx.moveTo(domeCenter.x - 10.5, domeBaseY);
    ctx.quadraticCurveTo(domeCenter.x - 11.5, domeBaseY - 8, domeCenter.x, domeApexY);
    ctx.lineTo(domeCenter.x, domeBaseY + 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#B06E1F';
    ctx.beginPath();
    ctx.moveTo(domeCenter.x, domeApexY);
    ctx.quadraticCurveTo(domeCenter.x + 11.5, domeBaseY - 8, domeCenter.x + 10.5, domeBaseY);
    ctx.lineTo(domeCenter.x, domeBaseY + 2);
    ctx.closePath();
    ctx.fill();
    // Subtle dome rib seams & sunlit highlight
    ctx.strokeStyle = 'rgba(255, 244, 214, 0.42)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(domeCenter.x - 5.2, domeBaseY + 0.5);
    ctx.quadraticCurveTo(domeCenter.x - 5.5, domeBaseY - 6.5, domeCenter.x, domeApexY);
    ctx.stroke();

    // Brass Finial Spire & Crescent on Dome Apex
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(domeCenter.x, domeApexY);
    ctx.lineTo(domeCenter.x, domeApexY - 6.5);
    ctx.stroke();
    ctx.fillStyle = '#FBBF24';
    ctx.beginPath();
    ctx.arc(domeCenter.x, domeApexY - 4.0, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(domeCenter.x, domeApexY - 7.3, 2.3, 0.4, Math.PI * 1.85);
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Striped Saffron-Lapis-Cream Awning extending off Khan front eave onto Courtyard
    const awBw = gridToIsoLocal(khanGx - 0.68, khanGy + 0.54);
    const awBe = gridToIsoLocal(khanGx + 0.68, khanGy + 0.54);
    const awFw = gridToIsoLocal(khanGx - 0.68, khanGy + 0.86);
    const awFe = gridToIsoLocal(khanGx + 0.68, khanGy + 0.86);
    for (const postPt of [awFw, awFe]) {
      ctx.strokeStyle = '#5C3D22';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(postPt.x, postPt.y - deckElev);
      ctx.lineTo(postPt.x, postPt.y - 15.2);
      ctx.stroke();
    }
    drawStripedAwning(
      awBw,
      awBe,
      awFw,
      awFe,
      19.2,
      15.2,
      ['#E0A526', '#1F5AA6', '#F5EFE6'],
      '#8C2323',
      7
    );

    // 3. Open-Air Spice, Silk & Pottery Souk Stall (Back-Right)
    const stallGx = gx + 0.68;
    const stallGy = gy - 0.28;
    // Back stone stall screen wall
    drawIsoPrism(
      ctx,
      stallGx,
      stallGy - 0.42,
      1.06,
      0.26,
      17.0,
      '#E2D2B4',
      '#BFA87E',
      '#947E58',
      outline,
      true,
      deckElev
    );

    // Wooden Merchant Counter & Display Bench underneath Canopy
    drawIsoPrism(
      ctx,
      stallGx,
      stallGy + 0.24,
      0.98,
      0.42,
      7.6,
      '#A87B49',
      '#7E5730',
      '#5C3D1F',
      undefined,
      false,
      deckElev
    );

    // Three Open Burlap Spice Sacks (Saffron Gold, Sumac Crimson, Herb Green) on Counter
    const spiceColors = ['#F59E0B', '#DC2626', '#16A34A'];
    for (let si = 0; si < 3; si++) {
      const sp = gridToIsoLocal(stallGx - 0.30 + si * 0.30, stallGy + 0.30);
      ctx.fillStyle = '#9C7A4C';
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y - 8.0, 3.4, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spiceColors[si];
      ctx.beginPath();
      ctx.moveTo(sp.x - 2.6, sp.y - 8.7);
      ctx.quadraticCurveTo(sp.x, sp.y - 13.4, sp.x + 2.6, sp.y - 8.7);
      ctx.closePath();
      ctx.fill();
    }

    // Rolled Damascus Silk Bolts beside Counter
    const silkPos = gridToIsoLocal(stallGx + 0.34, stallGy + 0.02);
    for (const [dy, col] of [
      [0, '#4338CA'],
      [-2.8, '#047857'],
      [-5.4, '#B91C1C'],
    ] as const) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(silkPos.x - 4.2, silkPos.y - 9.0 + dy, 8.4, 2.5, 1.2);
      ctx.fill();
      ctx.fillStyle = '#FDE68A';
      ctx.fillRect(silkPos.x - 1.2, silkPos.y - 9.0 + dy, 1.2, 2.5);
    }

    // Four Cedar Timber Posts supporting Souk Stall Canopy (elevated for clear counter view)
    for (const [pxOff, pyOff, ph] of [
      [-0.5, -0.45, 22.0],
      [0.5, -0.45, 22.0],
      [-0.5, 0.36, 17.8],
      [0.5, 0.36, 17.8],
    ]) {
      const post = gridToIsoLocal(stallGx + pxOff, stallGy + pyOff);
      ctx.strokeStyle = '#5C3D22';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(post.x, post.y - deckElev);
      ctx.lineTo(post.x, post.y - ph);
      ctx.stroke();
    }
    const stBw = gridToIsoLocal(stallGx - 0.56, stallGy - 0.50);
    const stBe = gridToIsoLocal(stallGx + 0.56, stallGy - 0.50);
    const stFw = gridToIsoLocal(stallGx - 0.56, stallGy + 0.40);
    const stFe = gridToIsoLocal(stallGx + 0.56, stallGy + 0.40);
    drawStripedAwning(
      stBw,
      stBe,
      stFw,
      stFe,
      22.0,
      17.8,
      ['#A83228', '#F4EBD9', '#D97706'],
      '#7C2D12',
      6
    );

    // Fluttering Crimson & Gold Caravan Banner Flag at North-East Court Corner
    const flagPole = gridToIsoLocal(gx + 1.26, gy - 0.72);
    const flagTopY = flagPole.y - (level >= 2 ? 33 : 28);
    const flagWave = Math.sin(now * 0.0052) * 2.4;
    ctx.strokeStyle = '#5C3D22';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(flagPole.x, flagPole.y - deckElev);
    ctx.lineTo(flagPole.x, flagTopY);
    ctx.stroke();
    ctx.fillStyle = '#FBBF24';
    ctx.beginPath();
    ctx.arc(flagPole.x, flagTopY, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = active ? '#B91C1C' : '#9E2A2B';
    ctx.beginPath();
    ctx.moveTo(flagPole.x, flagTopY + 1);
    ctx.lineTo(flagPole.x + 14, flagTopY + 4.5 + flagWave);
    ctx.lineTo(flagPole.x, flagTopY + 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(flagPole.x + 3.5, flagTopY + 3.8 + flagWave * 0.25, 3.2, 2.2);

    // 4. Timber Lantern Arch & Swaying Glowing Brass Souk Lanterns over Central Aisle
    const archL = gridToIsoLocal(gx - 0.06, gy - 0.54);
    const archR = gridToIsoLocal(gx + 0.26, gy - 0.14);
    ctx.strokeStyle = '#5C3D22';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(archL.x, archL.y - deckElev);
    ctx.lineTo(archL.x, archL.y - 20);
    ctx.moveTo(archR.x, archR.y - deckElev);
    ctx.lineTo(archR.x, archR.y - 20);
    ctx.moveTo(archL.x - 1, archL.y - 19);
    ctx.lineTo(archR.x + 1, archR.y - 19);
    ctx.stroke();
    for (const frac of [0.35, 0.7]) {
      const lx = archL.x + (archR.x - archL.x) * frac;
      const ly = archL.y + (archR.y - archL.y) * frac - 19;
      const sway = Math.sin(now * 0.0028 + frac * 6) * 1.1;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + sway, ly + 3.2);
      ctx.stroke();
      ctx.fillStyle = active ? 'rgba(251, 191, 36, 0.28)' : 'rgba(251, 191, 36, 0.14)';
      ctx.beginPath();
      ctx.arc(lx + sway, ly + 5.0, active ? 5.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(lx + sway - 1.3, ly + 3.4, 2.6, 3.2);
    }

    // 5. Foreground-Left: Brass-Bound Merchant Chests, Strapped Caravan Bale & Glazed Amphorae
    drawIsoPrism(ctx, gx - 1.04, gy + 0.54, 0.52, 0.42, 9.2, '#8F5C2C', '#6B421D', '#4E2F13', undefined, false, deckElev);
    // Brass chest lock & straps
    const chestFront = gridToIsoLocal(gx - 0.92, gy + 0.74);
    ctx.fillStyle = '#E0A526';
    ctx.fillRect(chestFront.x - 2, chestFront.y - 7.5, 3.2, 2.0);
    // Rope-bound caravan burlap bale beside chest
    drawIsoPrism(ctx, gx - 0.58, gy + 0.72, 0.36, 0.32, 7.6, '#D4B47C', '#B3925B', '#8C7042', undefined, false, deckElev);

    if (level >= 2) {
      // Ornate Gilded Treasury Coffer on Carpet Edge at Level 2+
      drawIsoPrism(ctx, gx - 0.26, gy + 0.16, 0.34, 0.28, 7.8, '#FBBF24', '#D97706', '#92400E', undefined, false, deckElev);
    }

    // Glazed Ceramic & Terracotta Amphorae Cluster
    const amph1 = gridToIsoLocal(gx - 0.12, gy + 0.64);
    const amph2 = gridToIsoLocal(gx + 0.04, gy + 0.72);
    const amph3 = gridToIsoLocal(gx - 0.22, gy + 0.78);
    drawAmphora(amph1.x, amph1.y - deckElev, '#0F766E', '#5EEAD4', 1.0);
    drawAmphora(amph2.x, amph2.y - deckElev, '#B85D3B', '#E29578', 0.88);
    drawAmphora(amph3.x, amph3.y - deckElev, '#C88D44', '#F3D098', 0.78);

    // 6. Foreground-Right: Carved Stone Camel Water Trough & Sculpted Caravan Camel
    drawIsoPrism(ctx, gx + 0.42, gy + 0.66, 0.46, 0.32, 7.2, '#C8BCAA', '#9E9280', '#7D7262', undefined, false, deckElev);
    const troughTop = gridToIsoLocal(gx + 0.42, gy + 0.66);
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.ellipse(troughTop.x, troughTop.y - 7.3, 6.2, 2.7, 0, 0, Math.PI * 2);
    ctx.fill();

    drawIsoCamel(ctx, gx + 0.96, gy + 0.56, now);
    drawMasonryCracksAndHp(ctx, khanGx, khanGy, level >= 2 ? 37 : 33, hpRatio);
  }
}

function drawIsoCamel(ctx: CanvasRenderingContext2D, gx: number, gy: number, now = 0) {
  const p = gridToIsoLocal(gx, gy);
  const headNod = now > 0 ? Math.sin(now * 0.0022) * 0.9 : 0;
  const tailSwish = now > 0 ? Math.sin(now * 0.0036) * 1.4 : 0;
  ctx.save();
  ctx.translate(p.x, p.y - 3.5);
  // Contact shadow
  ctx.fillStyle = 'rgba(20, 16, 12, 0.28)';
  ctx.beginPath();
  ctx.ellipse(2, 2.5, 11.5, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Four tapered legs + padded feet
  ctx.strokeStyle = '#8F6736';
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  for (const [hx, fx] of [
    [-5, -6.2],
    [-2, -1.5],
    [3, 2.2],
    [6, 6.8],
  ]) {
    ctx.beginPath();
    ctx.moveTo(hx, -6.5);
    ctx.lineTo(fx, 1.5);
    ctx.stroke();
  }

  // Barrel torso & fluffy hump
  ctx.fillStyle = '#C9985A';
  ctx.beginPath();
  ctx.ellipse(0, -9.2, 8.2, 4.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#B88446';
  ctx.beginPath();
  ctx.arc(-0.8, -12.4, 4.2, Math.PI, Math.PI * 2);
  ctx.fill();

  // Woven crimson & gold caravan saddle blanket + side silk pack
  ctx.fillStyle = '#9E2A2B';
  ctx.beginPath();
  ctx.roundRect(-4.8, -13.6, 8, 5, 1.5);
  ctx.fill();
  ctx.fillStyle = '#E0A526';
  ctx.fillRect(-3.6, -13.4, 1.5, 4.6);
  ctx.fillRect(0.6, -13.4, 1.5, 4.6);
  ctx.fillStyle = '#1E4E9C';
  ctx.beginPath();
  ctx.roundRect(-2.4, -14.8, 4.4, 2.0, 0.8);
  ctx.fill();

  // Curved neck, sculpted camel head, muzzle & bridle rein
  ctx.strokeStyle = '#C9985A';
  ctx.lineWidth = 2.9;
  ctx.beginPath();
  ctx.moveTo(6.2, -9);
  ctx.quadraticCurveTo(10.5, -10.5, 11.4, -17.5 + headNod);
  ctx.stroke();

  ctx.fillStyle = '#C9985A';
  ctx.beginPath();
  ctx.ellipse(12.8, -18.3 + headNod, 3.6, 1.9, 0.12, 0, Math.PI * 2);
  ctx.fill();
  // Red leather bridle strap
  ctx.strokeStyle = '#9E2A2B';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(11.6, -19.2 + headNod);
  ctx.lineTo(13.6, -17.3 + headNod);
  ctx.stroke();
  // Ear & dark eye
  ctx.fillStyle = '#A1743D';
  ctx.beginPath();
  ctx.arc(10.4, -19.8 + headNod, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#291D14';
  ctx.fillRect(12.2, -19 + headNod, 1, 1);

  // Thin swishing tail
  ctx.strokeStyle = '#8F6736';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-8, -9);
  ctx.quadraticCurveTo(-10.5 + tailSwish * 0.4, -7, -9.8 + tailSwish, -3.5);
  ctx.stroke();
  ctx.restore();
}

function drawPeakedIsoRoof(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  spanX: number,
  spanY: number,
  baseHeightPx: number,
  roofHeightPx: number,
  leftSlopeColor: string,
  rightSlopeColor: string,
  backSlopeColor: string
) {
  const n = gridToIsoLocal(gx - spanX * 0.5, gy - spanY * 0.5);
  const e = gridToIsoLocal(gx + spanX * 0.5, gy - spanY * 0.5);
  const s = gridToIsoLocal(gx + spanX * 0.5, gy + spanY * 0.5);
  const w = gridToIsoLocal(gx - spanX * 0.5, gy + spanY * 0.5);
  const peak = gridToIsoLocal(gx, gy);
  const peakY = peak.y - baseHeightPx - roofHeightPx;

  ctx.fillStyle = backSlopeColor;
  ctx.beginPath();
  ctx.moveTo(n.x, n.y - baseHeightPx);
  ctx.lineTo(e.x, e.y - baseHeightPx);
  ctx.lineTo(peak.x, peakY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = leftSlopeColor;
  ctx.beginPath();
  ctx.moveTo(w.x, w.y - baseHeightPx);
  ctx.lineTo(s.x, s.y - baseHeightPx);
  ctx.lineTo(peak.x, peakY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = rightSlopeColor;
  ctx.beginPath();
  ctx.moveTo(s.x, s.y - baseHeightPx);
  ctx.lineTo(e.x, e.y - baseHeightPx);
  ctx.lineTo(peak.x, peakY);
  ctx.closePath();
  ctx.fill();
}

function drawIsoDiamondPlate(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  spanX: number,
  spanY: number,
  elevPx: number,
  fill: string,
  stroke?: string
) {
  const n = gridToIsoLocal(gx - spanX * 0.5, gy - spanY * 0.5);
  const e = gridToIsoLocal(gx + spanX * 0.5, gy - spanY * 0.5);
  const s = gridToIsoLocal(gx + spanX * 0.5, gy + spanY * 0.5);
  const w = gridToIsoLocal(gx - spanX * 0.5, gy + spanY * 0.5);
  ctx.beginPath();
  ctx.moveTo(n.x, n.y - elevPx);
  ctx.lineTo(e.x, e.y - elevPx);
  ctx.lineTo(s.x, s.y - elevPx);
  ctx.lineTo(w.x, w.y - elevPx);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }
}

function drawStoneStorageDepot(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  resources: GameState['resources'],
  isSelected: boolean,
  isHovered: boolean,
  workshopInventory?: WorkshopInventory,
  carriers?: LogisticsCarrier[],
  now = 0,
  evacuationActive = false
) {
  const bp = STAGE1_BLUEPRINTS.storage_yard;
  const e = CASTLE_ENGINEERING.elevationsPx;
  const elev = e.foundationPlinth;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(35, 25, 16, 0.48)';

  // 1. Dressed-Stone Foundation Retaining Plinth (3x2 blueprint) + Recessed Timber Floor
  if (bp) {
    drawBlueprintPlinth(ctx, bp, '#A79981', '#827560', '#635847', outline, elev);
  } else {
    drawIsoPrism(ctx, gx, gy, 2.9, 1.9, elev, '#A79981', '#827560', '#635847', outline);
  }

  // Timber platform deck recessed cleanly inside stone retaining curb
  drawIsoDiamondPlate(ctx, gx, gy, 2.72, 1.72, elev, '#8F7049', 'rgba(46, 33, 18, 0.35)');

  // Subtle bay divider sleepers on the wooden deck (keeps Granary, Stone, Wood, Armory bays distinct)
  ctx.strokeStyle = 'rgba(62, 43, 24, 0.48)';
  ctx.lineWidth = 1.25;
  const divN = gridToIsoLocal(gx - 0.12, gy - 0.86);
  const divS = gridToIsoLocal(gx - 0.12, gy + 0.86);
  const divW = gridToIsoLocal(gx - 1.36, gy + 0.08);
  const divE = gridToIsoLocal(gx + 1.36, gy + 0.08);
  ctx.beginPath();
  ctx.moveTo(divN.x, divN.y - elev);
  ctx.lineTo(divS.x, divS.y - elev);
  ctx.moveTo(divW.x, divW.y - elev);
  ctx.lineTo(divE.x, divE.y - elev);
  ctx.stroke();

  // North-East wooden unloading ramp facing the logistics street (gy = 26.6)
  drawIsoDiamondPlate(ctx, gx + 0.28, gy - 0.94, 1.15, 0.24, 1.8, '#9D7B4E', 'rgba(54, 38, 22, 0.45)');

  // 2. Back-West Vaulted Granary & Provision Pavilion (protects food/grain from sun & rain)
  const shedGx = gx - 0.78;
  const shedGy = gy - 0.36;
  drawIsoPrism(
    ctx,
    shedGx,
    shedGy,
    1.18,
    0.96,
    elev + 14,
    '#BFA98B',
    '#B2A38C',
    '#8A7C67',
    outline,
    true,
    elev
  );
  drawPeakedIsoRoof(
    ctx,
    shedGx,
    shedGy,
    1.34,
    1.12,
    elev + 14,
    9,
    '#9A4D2E',
    '#7B3B21',
    '#5E2B17'
  );
  // Open Granary Loading Door & Timber Porch Awning
  const doorBase = gridToIsoLocal(shedGx + 0.59, shedGy + 0.08);
  ctx.fillStyle = '#332214';
  ctx.fillRect(doorBase.x - 3.6, doorBase.y - elev - 10, 7.2, 10);
  ctx.strokeStyle = '#6B4829';
  ctx.lineWidth = 1.1;
  ctx.strokeRect(doorBase.x - 3.6, doorBase.y - elev - 10, 7.2, 10);

  // Warm hanging porch lantern beside granary doorway
  const glowPulse = 0.78 + Math.sin(now * 0.005) * 0.16;
  ctx.fillStyle = `rgba(251, 191, 36, ${glowPulse})`;
  ctx.fillRect(doorBase.x + 4.8, doorBase.y - elev - 9.5, 2.2, 2.8);

  // 3. Provision Bay (Food Grain Sacks & Hooped Barrels — ZERO when food < 1)
  const foodAmt = Math.max(0, resources.food);
  const sackSpots: ReadonlyArray<readonly [number, number]> = [
    [gx - 0.24, gy - 0.58],
    [gx - 0.04, gy - 0.64],
    [gx - 0.18, gy - 0.36],
    [gx + 0.04, gy - 0.42],
    [gx - 0.22, gy - 0.14],
    [gx - 0.02, gy - 0.2],
  ];
  const sackCount = foodAmt < 1 ? 0 : Math.min(6, Math.max(1, Math.ceil(foodAmt / 55)));
  for (let si = 0; si < sackCount; si++) {
    const [sx, sy] = sackSpots[si];
    const sp = gridToIsoLocal(sx, sy);
    const baseY = sp.y - elev;
    ctx.fillStyle = si % 2 === 0 ? '#DFC488' : '#CBB070';
    ctx.beginPath();
    ctx.ellipse(sp.x, baseY - 2.6, 3.8, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7A6234';
    ctx.lineWidth = 0.75;
    ctx.stroke();
    // Tied sack neck
    ctx.fillStyle = '#B89B5A';
    ctx.fillRect(sp.x - 1.3, baseY - 6.2, 2.6, 1.8);
    ctx.strokeStyle = '#5C4422';
    ctx.beginPath();
    ctx.moveTo(sp.x - 1.5, baseY - 5.1);
    ctx.lineTo(sp.x + 1.5, baseY - 5.1);
    ctx.stroke();
  }

  const barrelCount = foodAmt >= 220 ? 2 : foodAmt >= 35 ? 1 : 0;
  const barrelSpots: ReadonlyArray<readonly [number, number]> = [
    [shedGx + 0.48, shedGy + 0.54],
    [shedGx + 0.22, shedGy + 0.62],
  ];
  for (let bi = 0; bi < barrelCount; bi++) {
    const [bx, by] = barrelSpots[bi];
    const bpPos = gridToIsoLocal(bx, by);
    const bY = bpPos.y - elev;
    ctx.fillStyle = '#7A522C';
    ctx.fillRect(bpPos.x - 3.6, bY - 8.2, 7.2, 7.6);
    ctx.fillStyle = '#A07042';
    ctx.beginPath();
    ctx.ellipse(bpPos.x, bY - 8.2, 3.6, 1.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2E343B';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(bpPos.x - 3.6, bY - 5.8);
    ctx.lineTo(bpPos.x + 3.6, bY - 5.8);
    ctx.moveTo(bpPos.x - 3.6, bY - 2.4);
    ctx.lineTo(bpPos.x + 3.6, bY - 2.4);
    ctx.stroke();
  }

  // 4. North-East Masonry Yard & Timber Pulley Crane (resources.stone — ZERO blocks when stone < 1)
  const stoneAmt = Math.max(0, resources.stone);
  const stoneBayGx = gx + 0.68;
  const stoneBayGy = gy - 0.36;
  const cranePost = gridToIsoLocal(stoneBayGx + 0.46, stoneBayGy - 0.25);
  const craneTip = gridToIsoLocal(stoneBayGx + 0.06, stoneBayGy - 0.05);
  // Oak derrick upright & jib boom
  ctx.strokeStyle = '#5C3D22';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(cranePost.x, cranePost.y - elev);
  ctx.lineTo(cranePost.x, cranePost.y - elev - 18);
  ctx.lineTo(craneTip.x, craneTip.y - elev - 21);
  ctx.moveTo(cranePost.x, cranePost.y - elev - 11);
  ctx.lineTo(craneTip.x + 5, craneTip.y - elev - 19);
  ctx.stroke();
  const sway = Math.sin(now * 0.002) * (stoneAmt > 0 ? 1.1 : 0.3);
  ctx.strokeStyle = '#C8B084';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(craneTip.x, craneTip.y - elev - 21);
  ctx.lineTo(craneTip.x + sway, craneTip.y - elev - 12);
  ctx.stroke();

  const stoneBlocks = stoneAmt < 1 ? 0 : Math.min(6, Math.max(1, Math.ceil(stoneAmt / 55)));
  const stoneLayout: ReadonlyArray<readonly [number, number, number]> = [
    [0.0, 0.0, 0],
    [0.34, 0.02, 0],
    [-0.02, -0.32, 0],
    [0.32, -0.3, 0],
    [0.14, -0.14, 4.5],
    [0.14, -0.14, 9.0],
  ];
  for (let sb = 0; sb < stoneBlocks; sb++) {
    const [ox, oy, zOff] = stoneLayout[sb];
    drawIsoPrism(
      ctx,
      stoneBayGx + ox - 0.14,
      stoneBayGy + oy + 0.14,
      0.32,
      0.28,
      elev + zOff + 4.4,
      '#D6CEBD',
      '#B8AD98',
      '#8F8470',
      'rgba(48,40,30,0.35)',
      false,
      elev + zOff
    );
  }

  // 5. South-West Timber Log & Plank Cradle (resources.wood — ZERO logs when wood < 1)
  const woodAmt = Math.max(0, resources.wood);
  const logGx = gx - 0.62;
  const logGy = gy + 0.48;
  // Low timber skid rails
  const skA = gridToIsoLocal(logGx - 0.42, logGy + 0.15);
  const skB = gridToIsoLocal(logGx + 0.38, logGy + 0.15);
  ctx.strokeStyle = '#4A311B';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(skA.x, skA.y - elev);
  ctx.lineTo(skB.x, skB.y - elev);
  ctx.stroke();

  const logCount = woodAmt < 1 ? 0 : Math.min(6, Math.max(1, Math.ceil(woodAmt / 55)));
  const logOffsets: ReadonlyArray<readonly [number, number, number]> = [
    [-0.22, 0, 0],
    [0.02, 0, 0],
    [0.26, 0, 0],
    [-0.1, 0, 3.6],
    [0.14, 0, 3.6],
    [0.02, 0, 7.2],
  ];
  for (let li = 0; li < logCount; li++) {
    const [lox, loy, lz] = logOffsets[li];
    const lpA = gridToIsoLocal(logGx + lox, logGy + loy - 0.28);
    const lpB = gridToIsoLocal(logGx + lox, logGy + loy + 0.24);
    ctx.strokeStyle = li % 2 === 0 ? '#7D542E' : '#6A4523';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lpA.x, lpA.y - elev - lz - 2);
    ctx.lineTo(lpB.x, lpB.y - elev - lz - 2);
    ctx.stroke();
    // Fresh cut light heartwood ring
    ctx.fillStyle = '#DFC08E';
    ctx.beginPath();
    ctx.arc(lpB.x, lpB.y - elev - lz - 2, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineCap = 'butt';

  // 6. Front-Center Roofed Iron Ingot & Armory Rack Canopy (workshopInventory + resources.iron)
  const armGx = gx + 0.18;
  const armGy = gy + 0.45;
  // 4 oak awning posts supporting a dark slate lean-to canopy
  const pFL = gridToIsoLocal(armGx - 0.32, armGy + 0.34);
  const pFR = gridToIsoLocal(armGx + 0.36, armGy + 0.34);
  const pBL = gridToIsoLocal(armGx - 0.32, armGy - 0.26);
  const pBR = gridToIsoLocal(armGx + 0.36, armGy - 0.26);
  ctx.strokeStyle = '#523820';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (const pt of [pBL, pBR, pFL, pFR]) {
    ctx.moveTo(pt.x, pt.y - elev);
    ctx.lineTo(pt.x, pt.y - elev - 12.5);
  }
  ctx.stroke();

  // Iron ingots neatly tiered inside canopy (ZERO if iron < 1)
  const ironAmt = Math.max(0, resources.iron);
  if (ironAmt >= 1) {
    const ingotPos = gridToIsoLocal(armGx - 0.08, armGy + 0.04);
    const ingotCount = Math.min(5, Math.max(1, Math.ceil(ironAmt / 15)));
    for (let ii = 0; ii < ingotCount; ii++) {
      const row = Math.floor(ii / 2);
      const col = ii % 2;
      const ix = ingotPos.x - 5 + col * 5.2 + row * 1.1;
      const iy = ingotPos.y - elev - 2.2 - row * 2.1;
      ctx.fillStyle = ii % 2 === 0 ? '#CBD5E1' : '#94A3B8';
      ctx.fillRect(ix, iy, 4.8, 2.0);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.6;
      ctx.strokeRect(ix, iy, 4.8, 2.0);
    }
  }

  // Tool & Weapon Stand inside armory awning
  const toolCount = workshopInventory?.craftedTools ?? 0;
  const weaponCount = workshopInventory?.forgedWeapons ?? 0;
  const rackL = gridToIsoLocal(armGx + 0.14, armGy + 0.14);
  const rackR = gridToIsoLocal(armGx + 0.34, armGy + 0.02);
  ctx.strokeStyle = '#5C3D22';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(rackL.x, rackL.y - elev);
  ctx.lineTo(rackL.x, rackL.y - elev - 9.5);
  ctx.moveTo(rackR.x, rackR.y - elev);
  ctx.lineTo(rackR.x, rackR.y - elev - 9.5);
  ctx.moveTo(rackL.x, rackL.y - elev - 8.2);
  ctx.lineTo(rackR.x, rackR.y - elev - 8.2);
  ctx.stroke();

  const rackItems = Math.min(4, Math.ceil((toolCount + weaponCount) / 7));
  for (let ri = 0; ri < rackItems; ri++) {
    const frac = (ri + 0.5) / Math.max(1, rackItems);
    const rx = rackL.x + (rackR.x - rackL.x) * frac;
    const ry = rackL.y + (rackR.y - rackL.y) * frac - elev;
    ctx.strokeStyle = '#8F6B42';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(rx, ry - 1.5);
    ctx.lineTo(rx, ry - 10.5);
    ctx.stroke();
    ctx.fillStyle = ri % 2 === 0 ? '#E2E8F0' : '#94A3B8';
    ctx.fillRect(rx - 1.2, ry - 11.2, 2.4, 1.8);
  }

  // Pitched dark-slate awning canopy with solid eaves depth above armory/iron rack
  drawIsoPrism(
    ctx,
    armGx + 0.02,
    armGy + 0.04,
    0.78,
    0.68,
    elev + 13.8,
    '#6B5E53',
    '#4A4038',
    '#3B332C',
    'rgba(32, 24, 18, 0.45)',
    false,
    elev + 12.2
  );

  // 7. Front-East Treasury Coffer (resources.gold)
  const goldAmt = Math.max(0, resources.gold);
  const chestGx = gx + 0.94;
  const chestGy = gy + 0.42;
  if (goldAmt >= 5) {
    drawIsoPrism(
      ctx,
      chestGx,
      chestGy,
      0.38,
      0.3,
      elev + 5.5,
      '#8F5A2B',
      '#6E421D',
      '#4F2E13',
      outline,
      false,
      elev
    );
    const chestTop = gridToIsoLocal(chestGx, chestGy);
    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(chestTop.x - 1.6, chestTop.y - elev - 5.4, 3.2, 1.7);
    if (goldAmt >= 220) {
      drawIsoPrism(
        ctx,
        chestGx - 0.34,
        chestGy + 0.24,
        0.28,
        0.24,
        elev + 4.2,
        '#D97706',
        '#B45309',
        '#78350F',
        undefined,
        false,
        elev
      );
    }
  }

  // 8. Live Quartermaster Clerk tallying incoming deliveries (shelters during siege)
  if (!evacuationActive) {
    drawIsoPerson(ctx, {
      gx: gx + 0.28,
      gy: gy - 0.68,
      facing: -1,
      tunic: '#0F766E',
      hat: '#F3EAD8',
      headgear: 'turban',
      walking: false,
      cargo: undefined,
      now,
      elevPx: elev,
    });
  }

  // 9. Staged Transport Carts on Loading Bay Apron
  const hasForgeCarrier = (carriers ?? []).some((c) => c.kind === 'forge_runner');
  drawParkedTransportCart(ctx, gx - 1.15, gy + 0.46, 'handcart', toolCount > 0 ? 'tools' : 'empty', 1);
  drawParkedTransportCart(
    ctx,
    gx + 1.12,
    gy - 0.62,
    'wheelbarrow',
    hasForgeCarrier || ironAmt <= 0 ? 'empty' : 'iron_tools',
    -1
  );
}

function drawCourtyardWell(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  isSelected: boolean,
  isHovered: boolean,
  now: number
) {
  const bp = STAGE1_BLUEPRINTS.village_well;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(40, 32, 24, 0.5)';

  // 1×1 Dressed Stone Plaza Curb Pad around Well
  if (bp) drawBlueprintPlinth(ctx, bp, '#B6A88D', '#8F826A', '#6D624E', outline, 3);

  const p = gridToIsoLocal(gx, gy);
  ctx.fillStyle = 'rgba(20, 16, 12, 0.28)';
  ctx.beginPath();
  ctx.ellipse(p.x + 3, p.y + 1, 13, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#8F8470';
  ctx.fillRect(p.x - 9, p.y - 10, 18, 8);
  ctx.fillStyle = '#CFC6B4';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 10, 9, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#2F7F9E';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 10, 6, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#6B4C2B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(p.x - 7, p.y - 10);
  ctx.lineTo(p.x - 7, p.y - 23);
  ctx.moveTo(p.x + 7, p.y - 10);
  ctx.lineTo(p.x + 7, p.y - 23);
  ctx.moveTo(p.x - 8, p.y - 20);
  ctx.lineTo(p.x + 8, p.y - 20);
  ctx.stroke();

  const bucketBob = Math.sin(now * 0.004) * 1.5;
  ctx.strokeStyle = '#D6C4A4';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - 20);
  ctx.lineTo(p.x, p.y - 12 + bucketBob);
  ctx.stroke();
  ctx.fillStyle = '#7A522C';
  ctx.fillRect(p.x - 2.2, p.y - 12 + bucketBob, 4.4, 4);

  ctx.fillStyle = '#8E432C';
  ctx.beginPath();
  ctx.moveTo(p.x - 11, p.y - 22);
  ctx.lineTo(p.x, p.y - 29);
  ctx.lineTo(p.x + 11, p.y - 22);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#543314';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawVillageHouse(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  isSelected: boolean,
  isHovered: boolean,
  now: number
) {
  const e = CASTLE_ENGINEERING.elevationsPx;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(40,30,20,0.45)';

  // Grounded stone threshold plinth inside the 2×2 housing plot
  drawIsoPrism(ctx, gx, gy, 1.85, 1.85, 3, '#AE9F87', '#8B7D67', '#6E6250');

  // Civilian Timber-Framed Dwelling (18px eaves, 30px roof peak vs 17px people & 38px wall deck)
  drawIsoPrism(ctx, gx, gy, 1.38, 1.24, e.civilianEaves, '#C7B89E', '#B8AD98', '#8F8470', outline, true);
  drawPeakedIsoRoof(ctx, gx, gy, 1.54, 1.4, e.civilianEaves, e.civilianRoofPeak - e.civilianEaves, '#B55B3F', '#8E432C', '#703320');

  const chim = gridToIsoLocal(gx - 0.34, gy - 0.28);
  ctx.fillStyle = '#786D5B';
  ctx.fillRect(chim.x - 2.3, chim.y - (e.civilianRoofPeak + 3), 4.6, 10);
  const puff = ((now * 0.00045 + gx) % 1);
  ctx.fillStyle = `rgba(220, 214, 206, ${(1 - puff) * 0.35})`;
  ctx.beginPath();
  ctx.arc(chim.x + Math.sin(puff * 4) * 2, chim.y - (e.civilianRoofPeak + 5) - puff * 10, 2 + puff * 2, 0, Math.PI * 2);
  ctx.fill();

  const tSW = gridToIsoLocal(gx - 0.69, gy + 0.62);
  const tS = gridToIsoLocal(gx + 0.69, gy + 0.62);
  const tSE = gridToIsoLocal(gx + 0.69, gy - 0.62);
  ctx.strokeStyle = '#5C3D22';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(tSW.x, tSW.y - 11);
  ctx.lineTo(tS.x, tS.y - 11);
  ctx.lineTo(tSE.x, tSE.y - 11);
  for (const [vx, vy] of [
    [gx - 0.34, gy + 0.62],
    [gx + 0.34, gy + 0.62],
    [gx + 0.69, gy + 0.28],
    [gx + 0.69, gy - 0.28],
  ]) {
    const vp = gridToIsoLocal(vx, vy);
    ctx.moveTo(vp.x, vp.y);
    ctx.lineTo(vp.x, vp.y - e.civilianEaves + 1);
  }
  ctx.stroke();

  const doorBase = gridToIsoLocal(gx, gy + 0.62);
  ctx.fillStyle = '#4A311B';
  ctx.fillRect(doorBase.x - 3.5, doorBase.y - e.civilianDoor, 7, e.civilianDoor);

  for (const [wx, wy] of [
    [gx + 0.69, gy + 0.05],
    [gx - 0.38, gy + 0.62],
  ]) {
    const winBase = gridToIsoLocal(wx, wy);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(winBase.x - 2.2, winBase.y - 14.5, 4.4, 4);
    ctx.strokeStyle = '#5C3D22';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(winBase.x - 2.2, winBase.y - 14.5, 4.4, 4);
  }
}

function computeQuarryWorkerFrame(
  now: number,
  overrideT: number | null
): {
  gx: number;
  gy: number;
  phase: 'walk_out' | 'mining' | 'walk_back' | 'unload';
  phaseProgress: number;
  facingX: number;
} {
  const cycleMs = 16000;
  const t = overrideT !== null ? ((overrideT % 1) + 1) % 1 : (now % cycleMs) / cycleMs;

  if (t < 0.34) {
    const p = samplePolyline(QUARRY_PATH_OUT, t / 0.34);
    return { gx: p.gx, gy: p.gy, phase: 'walk_out', phaseProgress: t / 0.34, facingX: p.dx - p.dy };
  }
  if (t < 0.54) {
    const end = QUARRY_PATH_OUT[QUARRY_PATH_OUT.length - 1];
    return {
      gx: end.gx,
      gy: end.gy,
      phase: 'mining',
      phaseProgress: (t - 0.34) / 0.2,
      facingX: -1,
    };
  }
  if (t < 0.88) {
    const p = samplePolyline(QUARRY_PATH_BACK, (t - 0.54) / 0.34);
    return {
      gx: p.gx,
      gy: p.gy,
      phase: 'walk_back',
      phaseProgress: (t - 0.54) / 0.34,
      facingX: p.dx - p.dy,
    };
  }
  const home = QUARRY_PATH_OUT[0];
  return {
    gx: home.gx,
    gy: home.gy,
    phase: 'unload',
    phaseProgress: (t - 0.88) / 0.12,
    facingX: 1,
  };
}

function getIsoMotionBasis(dx: number, dy: number): { dir: 1 | -1; slopeRad: number } {
  const sx = (dx - dy) * 32;
  const sy = (dx + dy) * 16;
  const dir: 1 | -1 = sx >= 0 ? 1 : -1;
  const rawSlope = Math.atan2(sy, Math.max(10, Math.abs(sx)));
  const slopeRad = Math.max(-0.34, Math.min(0.34, rawSlope));
  return { dir, slopeRad };
}

function drawQuarryWorker(
  ctx: CanvasRenderingContext2D,
  worker: ReturnType<typeof computeQuarryWorkerFrame>,
  now: number
) {
  const walking = worker.phase === 'walk_out' || worker.phase === 'walk_back';
  drawIsoPerson(ctx, {
    gx: worker.gx,
    gy: worker.gy,
    facing: worker.facingX >= 0 ? 1 : -1,
    tunic: VISUAL_PALETTE.playerBanner,
    hat: '#EDE6D8',
    headgear: 'cap',
    walking,
    tool: worker.phase === 'mining' ? 'pickaxe' : worker.phase === 'walk_out' ? 'pickaxe_carry' : undefined,
    cargo: worker.phase === 'walk_back' ? 'stone_block' : worker.phase === 'unload' ? 'stone_unload' : undefined,
    unloadProgress: worker.phaseProgress,
    now,
  });
}

function drawLogisticsCarrier(
  ctx: CanvasRenderingContext2D,
  c: LogisticsCarrier,
  now: number
) {
  const isMoving =
    !c.blockedByGate && (c.phase === 'to_source' || c.phase === 'to_depot');
  const loaded = c.phase === 'to_depot' && c.cargoAmount > 0;
  const facing: 1 | -1 = c.dx - c.dy >= 0 ? 1 : -1;

  if (c.kind === 'ox_cart') {
    drawMovingOxCart(ctx, c.gx, c.gy, c.dx, c.dy, loaded, isMoving ? now : 0);
  } else if (c.kind === 'wheelbarrow') {
    drawWheelbarrowCarrier(
      ctx,
      c.gx,
      c.gy,
      c.dx,
      c.dy,
      loaded ? 'grain' : null,
      isMoving ? now : 0
    );
  } else if (c.kind === 'pack_mule') {
    drawPackMuleAndDriver(
      ctx,
      c.gx,
      c.gy,
      c.dx,
      c.dy,
      loaded,
      isMoving ? now : 0
    );
  } else if (c.kind === 'stone_miner') {
    drawIsoPerson(ctx, {
      gx: c.gx,
      gy: c.gy,
      facing,
      tunic: VISUAL_PALETTE.playerBanner,
      hat: '#EDE6D8',
      headgear: 'cap',
      walking: isMoving,
      tool:
        c.phase === 'loading'
          ? 'pickaxe'
          : c.phase === 'to_source'
          ? 'pickaxe_carry'
          : undefined,
      cargo: loaded
        ? 'stone_block'
        : c.phase === 'unloading'
        ? 'stone_unload'
        : undefined,
      unloadProgress: c.progress,
      now,
    });
  } else if (c.kind === 'grain_porter') {
    drawIsoPerson(ctx, {
      gx: c.gx,
      gy: c.gy,
      facing,
      tunic: '#A16207',
      hat: '#EAB308',
      headgear: 'straw_hat',
      walking: isMoving,
      cargo: loaded ? 'wheat_sack' : undefined,
      now,
    });
  } else if (c.kind === 'timber_porter') {
    drawIsoPerson(ctx, {
      gx: c.gx,
      gy: c.gy,
      facing,
      tunic: '#3F6212',
      hat: '#78350F',
      headgear: 'cap',
      walking: isMoving,
      cargo: loaded ? 'timber_log' : undefined,
      now,
    });
  } else if (c.kind === 'spice_porter') {
    drawIsoPerson(ctx, {
      gx: c.gx,
      gy: c.gy,
      facing,
      tunic: '#9E2A2B',
      hat: '#FDE68A',
      headgear: 'turban',
      walking: isMoving,
      cargo: loaded ? 'spice_crate' : undefined,
      now,
    });
  } else if (c.kind === 'forge_runner') {
    const forgeCargo: 'iron_tools' | 'timber_fuel' | null = loaded
      ? 'iron_tools'
      : c.phase === 'to_source' && c.woodReserved > 0
      ? 'timber_fuel'
      : null;
    drawWheelbarrowCarrier(
      ctx,
      c.gx,
      c.gy,
      c.dx,
      c.dy,
      forgeCargo,
      isMoving && (c.woodReserved > 0 || loaded) ? now : 0,
      'smith'
    );
  }

  // Visual badge when carrier is paused at the barred siege gate
  if (c.blockedByGate) {
    const p = gridToIsoLocal(c.gx, c.gy);
    ctx.save();
    ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
    ctx.strokeStyle = '#FCA5A5';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(p.x - 24, p.y - 36, 48, 13, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FEF2F2';
    ctx.font = '700 8.5px "IBM Plex Sans Arabic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('بانتظار البوابة', p.x, p.y - 29.5);
    ctx.restore();
  }
}

type HumanGearKind =
  | 'cap'
  | 'straw_hat'
  | 'turban'
  | 'hood'
  | 'helm_conical'
  | 'helm_spiked'
  | 'steward_crown';

type HumanWeaponKind =
  | 'spear_shield'
  | 'bow_quiver'
  | 'engineer_hammer'
  | 'scimitar_buckler'
  | 'pavise_spear'
  | 'crossbow'
  | 'steward_staff';

/**
 * Shared Stronghold-style 2.5D sculpted human renderer (~17px tall at 1.0x zoom).
 * Includes articulated legs & boots, tapered tunic + belt, draped shoulders,
 * raised arms physically clasping cargo/tools/weapons, and distinct medieval headgear.
 */
function drawSculptedHuman(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    y: number;
    facing?: 1 | -1;
    tunic: string;
    trousers?: string;
    beltColor?: string;
    hat: string;
    headgear?: HumanGearKind;
    walking?: boolean;
    idleNod?: boolean;
    pushing?: boolean;
    tool?: 'pickaxe' | 'pickaxe_carry' | 'axe' | 'hammer' | 'scythe';
    weapon?: HumanWeaponKind;
    cargo?:
      | 'stone_block'
      | 'stone_unload'
      | 'wheat_sack'
      | 'timber_log'
      | 'spice_crate'
      | 'iron_ingot'
      | 'water_jar'
      | 'basket';
    unloadProgress?: number;
    hitFlash?: number;
    attackPhase?: number;
    now: number;
  }
) {
  const dir = opts.facing ?? 1;
  const walkCycle = opts.walking ? Math.sin(opts.now * 0.015) : 0;
  const stride = walkCycle * 2.5;
  const bob = opts.walking
    ? Math.abs(Math.sin(opts.now * 0.015)) * 0.9
    : opts.idleNod
    ? Math.sin(opts.now * 0.004) * 0.45
    : 0;

  ctx.save();
  ctx.translate(opts.x, opts.y);

  // Ground contact shadow directly under boots
  ctx.fillStyle = 'rgba(18, 14, 10, 0.36)';
  ctx.beginPath();
  ctx.ellipse(1.2 * dir, 1.2, 4.8, 2.1, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(dir, 1);

  if (opts.hitFlash && opts.hitFlash > 0) {
    ctx.fillStyle = 'rgba(254, 240, 138, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, -8 - bob, 6.2, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 1. Articulated Legs + Dark Leather Boots (planted solidly onto ground shadow)
  const trousers = opts.trousers ?? '#3F2D1D';
  const backKneeX = -1.6 - stride * 0.45;
  const backFootX = -1.9 - stride * 0.85;
  const frontKneeX = 1.6 + stride * 0.45;
  const frontFootX = 1.9 + stride * 0.85;

  // Back leg
  ctx.strokeStyle = trousers;
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-1.2, -5.8 - bob);
  ctx.lineTo(backKneeX, -2.8 - bob * 0.4);
  ctx.lineTo(backFootX, 0.2);
  ctx.stroke();
  ctx.fillStyle = '#24180F';
  ctx.fillRect(backFootX - 1.2, -0.8, 2.7, 1.6);

  // Front leg
  ctx.strokeStyle = trousers;
  ctx.beginPath();
  ctx.moveTo(1.2, -5.8 - bob);
  ctx.lineTo(frontKneeX, -2.8 - bob * 0.4);
  ctx.lineTo(frontFootX, 0.4);
  ctx.stroke();
  ctx.fillStyle = '#24180F';
  ctx.fillRect(frontFootX - 1.0, -0.6, 2.9, 1.6);

  // Quiver on back if bow_quiver
  if (opts.weapon === 'bow_quiver' || opts.weapon === 'crossbow') {
    ctx.strokeStyle = '#6B4226';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-3.6, -12.8 - bob);
    ctx.lineTo(-1.2, -8.2 - bob);
    ctx.stroke();
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(-4.6, -14.2 - bob, 1.6, 1.8);
    ctx.fillRect(-3.4, -14.5 - bob, 1.6, 1.8);
  }

  // 2. Sculpted Tapered Tunic / Surcoat Torso + Shoulders + Hem
  ctx.fillStyle = opts.tunic;
  ctx.beginPath();
  ctx.moveTo(-3.4, -12.2 - bob);
  ctx.lineTo(3.4, -12.2 - bob);
  ctx.lineTo(2.9, -7.8 - bob);
  ctx.lineTo(3.6, -4.8 - bob);
  ctx.lineTo(-3.6, -4.8 - bob);
  ctx.lineTo(-2.9, -7.8 - bob);
  ctx.closePath();
  ctx.fill();

  // Subtle 2.5D shadow fold on trailing flank + tunic outline
  ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
  ctx.fillRect(-3.1, -11.6 - bob, 2.0, 6.4);
  ctx.strokeStyle = 'rgba(20, 14, 10, 0.35)';
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Waist belt & brass clasp
  ctx.fillStyle = opts.beltColor ?? '#3B2514';
  ctx.fillRect(-3.1, -8.2 - bob, 6.2, 1.3);
  ctx.fillStyle = '#D4A359';
  ctx.fillRect(0.2, -8.3 - bob, 1.4, 1.4);

  // Back arm (sleeve + hand) if idle or walking normally
  if (!opts.cargo && !opts.tool && !opts.weapon && !opts.pushing) {
    const armSwing = -stride * 0.7;
    ctx.strokeStyle = opts.tunic;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(2.8, -11.4 - bob);
    ctx.lineTo(3.5 + armSwing * 0.6, -7.6 - bob);
    ctx.stroke();
    ctx.fillStyle = '#E8C5A0';
    ctx.beginPath();
    ctx.arc(3.6 + armSwing * 0.6, -7.0 - bob, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Neck Collar + Sculpted Head + Shaded Face
  ctx.fillStyle = '#D9B189';
  ctx.fillRect(-1.1, -13.2 - bob, 2.2, 1.4);

  ctx.fillStyle = '#E8C5A0';
  ctx.beginPath();
  ctx.arc(0.2, -14.8 - bob, 2.5, 0, Math.PI * 2);
  ctx.fill();
  // Subtle facial feature / chin shade
  ctx.fillStyle = '#C99B72';
  ctx.fillRect(1.1, -14.7 - bob, 1.1, 1.0);

  // 4. Authentic Medieval Headgear Silhouettes
  const gear: HumanGearKind = opts.headgear ?? 'cap';
  if (gear === 'helm_conical') {
    // Saladin / Crusader pointed steel conical nasal helm + mail neck aventail
    ctx.fillStyle = '#64748B';
    ctx.fillRect(-2.7, -15.2 - bob, 5.2, 2.4);
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.moveTo(-2.9, -15.0 - bob);
    ctx.lineTo(0.2, -19.2 - bob);
    ctx.lineTo(2.9, -15.0 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // Nasal bar
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(1.1, -15.2 - bob, 0.9, 1.8);
  } else if (gear === 'helm_spiked') {
    // Dark spiked war helm + gold cheek rim
    ctx.fillStyle = '#374151';
    ctx.beginPath();
    ctx.moveTo(-2.9, -14.8 - bob);
    ctx.lineTo(0, -18.8 - bob);
    ctx.lineTo(2.9, -14.8 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#9CA3AF';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = '#9CA3AF';
    ctx.fillRect(-0.4, -19.8 - bob, 0.8, 1.4);
  } else if (gear === 'hood') {
    ctx.fillStyle = opts.hat;
    ctx.beginPath();
    ctx.moveTo(-3.1, -13.5 - bob);
    ctx.quadraticCurveTo(-2.8, -18.0 - bob, 0.4, -17.6 - bob);
    ctx.lineTo(2.6, -15.4 - bob);
    ctx.lineTo(-1.2, -13.4 - bob);
    ctx.closePath();
    ctx.fill();
  } else if (gear === 'straw_hat') {
    ctx.fillStyle = opts.hat;
    ctx.beginPath();
    ctx.ellipse(0, -16.2 - bob, 4.4, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#A16207';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.fillStyle = '#CA8A04';
    ctx.beginPath();
    ctx.arc(0, -16.6 - bob, 2.2, Math.PI, Math.PI * 2);
    ctx.fill();
  } else if (gear === 'turban' || gear === 'steward_crown') {
    ctx.fillStyle = opts.hat;
    ctx.beginPath();
    ctx.ellipse(0, -16.6 - bob, 3.3, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = gear === 'steward_crown' ? '#E0A526' : '#78350F';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-2.6, -16.5 - bob);
    ctx.lineTo(2.6, -16.5 - bob);
    ctx.stroke();
    if (gear === 'steward_crown') {
      ctx.fillStyle = '#B91C1C';
      ctx.beginPath();
      ctx.arc(0, -17.8 - bob, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Classic rounded linen/wool villager cap
    ctx.fillStyle = opts.hat;
    ctx.beginPath();
    ctx.arc(0, -15.5 - bob, 2.75, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();
    ctx.fillRect(-2.7, -16.0 - bob, 5.4, 1.0);
  }

  // 5. Physically Articulated Arms Holding Cargo / Tools / Wheelbarrow / Weapons
  const drawArm = (sx: number, sy: number, ex: number, ey: number, hx: number, hy: number) => {
    ctx.strokeStyle = opts.tunic;
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.fillStyle = '#E8C5A0';
    ctx.beginPath();
    ctx.arc(hx, hy, 1.15, 0, Math.PI * 2);
    ctx.fill();
  };

  if (opts.pushing) {
    drawArm(2.2, -11.4 - bob, 4.6, -9.2 - bob, 6.8, -7.2);
  } else if (opts.cargo === 'stone_block') {
    // Both arms reach overhead to clasp the carved limestone slab
    drawArm(-1.8, -11.5 - bob, -3.5, -15.0 - bob, -2.5, -18.0 - bob);
    ctx.fillStyle = '#CFC6B4';
    ctx.fillRect(-4.4, -22.2 - bob, 8.8, 4.8);
    ctx.strokeStyle = '#574E42';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(-4.4, -22.2 - bob, 8.8, 4.8);
    drawArm(2.2, -11.5 - bob, 3.8, -15.0 - bob, 2.6, -18.0 - bob);
  } else if (opts.cargo === 'stone_unload') {
    const drop = Math.min(1, (opts.unloadProgress ?? 0) * 1.4) * 7;
    drawArm(2.2, -11.5 - bob, 4.0, -10.0 - bob, 3.0, -11.5 + drop * 0.5);
    ctx.fillStyle = '#DDD4C3';
    ctx.fillRect(-2.5, -14 + drop, 8, 4.6);
  } else if (opts.cargo === 'wheat_sack') {
    drawArm(-1.5, -11.4 - bob, -2.5, -14.2 - bob, -1.0, -16.2 - bob);
    ctx.fillStyle = '#EAB308';
    ctx.beginPath();
    ctx.ellipse(0.4, -17.5 - bob, 4.3, 2.8, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#A16207';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    drawArm(2.2, -11.4 - bob, 3.2, -14.2 - bob, 1.8, -16.0 - bob);
  } else if (opts.cargo === 'timber_log') {
    ctx.strokeStyle = '#7A522C';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-6.5, -12.8 - bob);
    ctx.lineTo(7.5, -15.8 - bob);
    ctx.stroke();
    ctx.fillStyle = '#D9B675';
    ctx.beginPath();
    ctx.arc(7.5, -15.8 - bob, 1.5, 0, Math.PI * 2);
    ctx.fill();
    drawArm(1.8, -11.4 - bob, 3.6, -13.0 - bob, 2.5, -14.5 - bob);
  } else if (opts.cargo === 'spice_crate') {
    ctx.fillStyle = '#B45309';
    ctx.fillRect(-3.6, -18.8 - bob, 7.6, 4.6);
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-3.6, -18.8 - bob, 7.6, 4.6);
    drawArm(2.2, -11.4 - bob, 3.5, -14.0 - bob, 2.2, -15.5 - bob);
  } else if (opts.cargo === 'iron_ingot') {
    ctx.fillStyle = '#64748B';
    ctx.fillRect(-2.5, -13.2 - bob, 6.8, 3.8);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-2.5, -13.2 - bob, 6.8, 3.8);
    drawArm(2.0, -11.2 - bob, 3.4, -10.5 - bob, 2.2, -11.4 - bob);
  } else if (opts.cargo === 'water_jar') {
    ctx.fillStyle = '#C26D47';
    ctx.beginPath();
    ctx.ellipse(2.6, -15.8 - bob, 2.4, 3.1, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(1.6, -18.8 - bob, 2, 0.9);
    drawArm(2.0, -11.5 - bob, 4.0, -13.5 - bob, 3.2, -16.0 - bob);
  } else if (opts.cargo === 'basket') {
    ctx.fillStyle = '#CA8A04';
    ctx.beginPath();
    ctx.roundRect(1.2, -9.8 - bob, 4.2, 3.8, 1);
    ctx.fill();
    ctx.strokeStyle = '#854D0E';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    drawArm(2.0, -11.2 - bob, 3.0, -9.8 - bob, 2.5, -9.2 - bob);
  } else if (opts.tool === 'pickaxe') {
    const swing = Math.sin(opts.now * 0.016) * 0.78;
    ctx.save();
    ctx.translate(1.8, -10.4 - bob);
    ctx.rotate(0.45 + swing);
    ctx.strokeStyle = '#7A5634';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -10);
    ctx.stroke();
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(-3.8, -9.5);
    ctx.lineTo(3.8, -9.5);
    ctx.stroke();
    ctx.restore();
    drawArm(2.0, -11.4 - bob, 3.2, -10.8 - bob, 2.0, -10.5 - bob);
    if (Math.sin(opts.now * 0.016) > 0.55) {
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(7.5, -7, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (opts.tool === 'pickaxe_carry') {
    ctx.strokeStyle = '#7A5634';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(1.5, -8.5 - bob);
    ctx.lineTo(4.8, -17.5 - bob);
    ctx.stroke();
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(2.0, -17.5 - bob);
    ctx.lineTo(7.2, -16.5 - bob);
    ctx.stroke();
    drawArm(2.0, -11.4 - bob, 3.2, -10.5 - bob, 2.5, -10.0 - bob);
  } else if (opts.tool === 'axe') {
    const chop = Math.sin(opts.now * 0.014) * 0.7;
    ctx.save();
    ctx.translate(2.2, -10.2 - bob);
    ctx.rotate(0.35 + chop);
    ctx.strokeStyle = '#7A5634';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -9);
    ctx.stroke();
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(0, -9, 3.6, 3);
    ctx.restore();
    drawArm(2.0, -11.2 - bob, 3.2, -10.4 - bob, 2.3, -10.2 - bob);
  } else if (opts.tool === 'hammer') {
    const strike = Math.sin(opts.now * 0.018) * 0.75;
    ctx.save();
    ctx.translate(2.0, -10.2 - bob);
    ctx.rotate(0.4 + strike);
    ctx.strokeStyle = '#6B4C2B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -8.2);
    ctx.stroke();
    ctx.fillStyle = '#475569';
    ctx.fillRect(-2.4, -9.2, 4.8, 2.8);
    ctx.restore();
    drawArm(2.0, -11.2 - bob, 3.2, -10.4 - bob, 2.2, -10.2 - bob);
  } else if (opts.tool === 'scythe') {
    const sweep = Math.sin(opts.now * 0.008) * 0.42;
    ctx.save();
    ctx.translate(2.2, -9.5 - bob);
    ctx.rotate(sweep);
    ctx.strokeStyle = '#7A5634';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 3);
    ctx.lineTo(4.2, -7.5);
    ctx.stroke();
    ctx.strokeStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.arc(2, -7.2, 4.2, -0.6, 1.0);
    ctx.stroke();
    ctx.restore();
    drawArm(2.0, -11.2 - bob, 3.2, -10.0 - bob, 2.4, -9.5 - bob);
  } else if (opts.weapon === 'spear_shield') {
    const thrust = (opts.attackPhase ?? 0) * 3.8;
    // Tall ash spear gripped by front hand + gleaming diamond spearhead
    drawArm(2.0, -11.4 - bob, 3.5 + thrust * 0.4, -10.2 - bob, 3.6 + thrust, -9.5 - bob);
    ctx.strokeStyle = '#7A5634';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(3.2 + thrust * 0.4, 0.2);
    ctx.lineTo(4.1 + thrust, -18.5 - bob);
    ctx.stroke();
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(4.2 + thrust * 1.1, -21.8 - bob);
    ctx.lineTo(5.6 + thrust, -18.2 - bob);
    ctx.lineTo(2.7 + thrust, -18.2 - bob);
    ctx.closePath();
    ctx.fill();
    // Heater shield on off-hand
    ctx.fillStyle = '#1E3A8A';
    ctx.strokeStyle = '#E0A526';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(-4.8, -11.2 - bob);
    ctx.lineTo(-0.8, -11.2 - bob);
    ctx.lineTo(-0.8, -6.8 - bob);
    ctx.lineTo(-2.8, -4.8 - bob);
    ctx.lineTo(-4.8, -6.8 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (opts.weapon === 'bow_quiver' || opts.weapon === 'crossbow') {
    const drawPull = (opts.attackPhase ?? 0) * 2.4;
    // Extended bow arm + curved wooden recurve bow + taut bowstring
    drawArm(2.0, -11.5 - bob, 3.8, -10.5 - bob, 4.6, -10.2 - bob);
    ctx.strokeStyle = opts.weapon === 'crossbow' ? '#B45309' : '#92400E';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(3.6, -10.2 - bob, 4.4, -1.15, 1.15);
    ctx.stroke();
    ctx.strokeStyle = '#F5F5F4';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(5.2, -14.2 - bob);
    ctx.lineTo(3.2 - drawPull, -10.2 - bob);
    ctx.lineTo(5.2, -6.2 - bob);
    ctx.stroke();
    if (drawPull > 0.2) {
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(3.2 - drawPull, -10.2 - bob);
      ctx.lineTo(9.2 - drawPull * 0.4, -10.2 - bob);
      ctx.stroke();
    }
  } else if (opts.weapon === 'engineer_hammer') {
    drawArm(2.0, -11.4 - bob, 3.6, -10.6 - bob, 3.4, -9.8 - bob);
    ctx.strokeStyle = '#6B4C2B';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(3.4, -7.2 - bob);
    ctx.lineTo(4.2, -14.8 - bob);
    ctx.stroke();
    ctx.fillStyle = '#475569';
    ctx.fillRect(2.2, -16.0 - bob, 4.2, 2.4);
  } else if (opts.weapon === 'scimitar_buckler') {
    const slash = (opts.attackPhase ?? 0) * 3.4;
    drawArm(2.0, -11.4 - bob, 3.8, -10.2 - bob, 4.2 + slash * 0.5, -9.5 - bob);
    // Curved steel scimitar blade
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(4.0 + slash * 0.5, -9.6 - bob);
    ctx.quadraticCurveTo(6.8 + slash, -13.5 - bob + slash * 0.8, 5.2 + slash, -17.5 - bob + slash * 1.4);
    ctx.stroke();
    // Bossed round iron buckler
    ctx.fillStyle = '#7F1D1D';
    ctx.strokeStyle = '#D4A359';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(-2.6, -8.5 - bob, 2.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (opts.weapon === 'pavise_spear') {
    const poke = (opts.attackPhase ?? 0) * 3.2;
    // Thrusting spear + large armored tower pavise shield
    ctx.strokeStyle = '#7A5634';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-2.5, -5.0 - bob);
    ctx.lineTo(5.4 + poke, -15.5 - bob);
    ctx.stroke();
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(4.8 + poke, -16.8 - bob, 1.8, 2.2);
    // Large tower shield bracing forward
    ctx.fillStyle = '#7F1D1D';
    ctx.strokeStyle = '#E0A526';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(1.2, -12.6 - bob, 4.2, 9.8, 1);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E0A526';
    ctx.fillRect(2.8, -9.0 - bob, 1.1, 2.6);
  } else if (opts.weapon === 'steward_staff') {
    drawArm(2.0, -11.4 - bob, 3.4, -10.0 - bob, 3.8, -9.5 - bob);
    ctx.strokeStyle = '#D4A359';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(3.8, 0.2);
    ctx.lineTo(4.0, -16.8 - bob);
    ctx.stroke();
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(4.0, -17.4 - bob, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Dedicated regal renderer for the Monarch (الملك) — larger royal stature,
 * crimson & ermine-fur velvet cloak, embroidered surcoat with sword scabbard,
 * noble bearded visage, 3-tined jeweled golden crown, and ornate royal scepter.
 */
function drawRoyalKing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  now: number
) {
  const breathe = Math.sin(now * 0.0032) * 0.35;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.22, 1.22);

  // Subtle golden royal dais ring + contact shadow
  ctx.fillStyle = 'rgba(18, 14, 10, 0.42)';
  ctx.beginPath();
  ctx.ellipse(0.8, 1.2, 6.2, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Flowing Crimson Royal Mantle / Cape draping behind shoulders to boot heels
  ctx.fillStyle = '#7F1D1D';
  ctx.beginPath();
  ctx.moveTo(-4.8, -12.4 - breathe);
  ctx.lineTo(3.2, -12.4 - breathe);
  ctx.lineTo(4.6, -1.0);
  ctx.lineTo(-5.8, -0.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#E0A526';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Royal Boots & Greaves planted firmly
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-1.4, -5.2);
  ctx.lineTo(-1.7, 0.2);
  ctx.moveTo(1.5, -5.2);
  ctx.lineTo(1.8, 0.3);
  ctx.stroke();
  ctx.fillStyle = '#29180E';
  ctx.fillRect(-2.8, -0.7, 2.6, 1.6);
  ctx.fillRect(0.8, -0.6, 2.7, 1.6);

  // Royal Crimson & Navy Embroidered Surcoat
  ctx.fillStyle = '#9F1239';
  ctx.beginPath();
  ctx.moveTo(-4.0, -12.6 - breathe);
  ctx.lineTo(4.0, -12.6 - breathe);
  ctx.lineTo(3.4, -7.2 - breathe);
  ctx.lineTo(4.2, -2.2 - breathe * 0.4);
  ctx.lineTo(-4.2, -2.2 - breathe * 0.4);
  ctx.lineTo(-3.4, -7.2 - breathe);
  ctx.closePath();
  ctx.fill();

  // Center Royal Blue & Gold Stole Panel down tunic
  ctx.fillStyle = '#1E3A8A';
  ctx.fillRect(-1.3, -12.2 - breathe, 2.6, 9.8);
  ctx.strokeStyle = '#FBBF24';
  ctx.lineWidth = 0.7;
  ctx.strokeRect(-1.3, -12.2 - breathe, 2.6, 9.8);

  // Plush White Ermine Fur Collar + Black Ermine Tails + Twin Gold Shoulder Clasps
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.moveTo(-4.6, -12.9 - breathe);
  ctx.lineTo(4.6, -12.9 - breathe);
  ctx.lineTo(3.8, -10.5 - breathe);
  ctx.lineTo(-3.8, -10.5 - breathe);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(-2.6, -12.0 - breathe, 0.9, 1.0);
  ctx.fillRect(0.0, -11.6 - breathe, 0.9, 1.0);
  ctx.fillRect(2.1, -12.0 - breathe, 0.9, 1.0);
  ctx.fillStyle = '#FBBF24';
  ctx.beginPath();
  ctx.arc(-3.6, -12.1 - breathe, 1.1, 0, Math.PI * 2);
  ctx.arc(3.6, -12.1 - breathe, 1.1, 0, Math.PI * 2);
  ctx.fill();

  // Jeweled Gold Waist Belt + Royal Sword Scabbard on left hip
  ctx.fillStyle = '#D97706';
  ctx.fillRect(-3.5, -7.8 - breathe, 7.0, 1.4);
  ctx.fillStyle = '#FDE047';
  ctx.fillRect(-0.8, -8.0 - breathe, 1.6, 1.7);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-3.2, -7.0 - breathe);
  ctx.lineTo(-5.8, -1.2);
  ctx.stroke();
  ctx.fillStyle = '#FBBF24';
  ctx.fillRect(-3.9, -7.6 - breathe, 1.6, 1.2);

  // Dignified Head + Royal Beard
  ctx.fillStyle = '#E8C5A0';
  ctx.beginPath();
  ctx.arc(0.1, -15.3 - breathe, 2.7, 0, Math.PI * 2);
  ctx.fill();
  // Trim royal beard & mustache
  ctx.fillStyle = '#2B1B12';
  ctx.beginPath();
  ctx.arc(0.3, -14.2 - breathe, 2.0, 0.1, Math.PI - 0.1);
  ctx.fill();
  ctx.fillRect(-0.8, -14.8 - breathe, 2.3, 0.8);

  // Ornate 3-Pronged Golden Royal Crown + Crimson Cap + Ruby Gem
  ctx.fillStyle = '#991B1B';
  ctx.beginPath();
  ctx.arc(0, -17.3 - breathe, 2.6, Math.PI, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FACC15';
  ctx.strokeStyle = '#B45309';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-3.0, -16.9 - breathe);
  ctx.lineTo(-3.2, -19.7 - breathe);
  ctx.lineTo(-1.3, -18.2 - breathe);
  ctx.lineTo(0.0, -20.6 - breathe);
  ctx.lineTo(1.3, -18.2 - breathe);
  ctx.lineTo(3.2, -19.7 - breathe);
  ctx.lineTo(3.0, -16.9 - breathe);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Ruby jewel center of crown
  ctx.fillStyle = '#EF4444';
  ctx.fillRect(-0.6, -18.2 - breathe, 1.2, 1.2);

  // Extended Regal Arm Clasping the Golden Royal Scepter
  ctx.strokeStyle = '#9F1239';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(2.8, -11.4 - breathe);
  ctx.lineTo(4.6, -9.8 - breathe);
  ctx.lineTo(5.1, -9.5 - breathe);
  ctx.stroke();
  ctx.fillStyle = '#E8C5A0';
  ctx.beginPath();
  ctx.arc(5.1, -9.5 - breathe, 1.15, 0, Math.PI * 2);
  ctx.fill();

  // Golden Scepter with Crowned Orb Finial
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(5.1, 0.4);
  ctx.lineTo(5.3, -17.8 - breathe);
  ctx.stroke();
  ctx.fillStyle = '#FDE047';
  ctx.beginPath();
  ctx.arc(5.3, -18.8 - breathe, 2.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#B45309';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(4.8, -19.3 - breathe, 1.0, 1.0);

  ctx.restore();
}

/**
 * Unified isometric human figure (~17px tall) used by all villagers, porters, and workers.
 */
function drawIsoPerson(
  ctx: CanvasRenderingContext2D,
  opts: {
    gx: number;
    gy: number;
    facing?: 1 | -1;
    tunic: string;
    hat: string;
    headgear?: HumanGearKind;
    walking?: boolean;
    idleNod?: boolean;
    pushing?: boolean;
    tool?: 'pickaxe' | 'pickaxe_carry' | 'axe' | 'hammer' | 'scythe';
    weapon?: HumanWeaponKind;
    cargo?:
      | 'stone_block'
      | 'stone_unload'
      | 'wheat_sack'
      | 'timber_log'
      | 'spice_crate'
      | 'iron_ingot'
      | 'water_jar'
      | 'basket';
    unloadProgress?: number;
    now: number;
    elevPx?: number;
  }
) {
  const pos = gridToIsoLocal(opts.gx, opts.gy);
  drawSculptedHuman(ctx, {
    x: pos.x,
    y: pos.y - (opts.elevPx ?? 0),
    facing: opts.facing,
    tunic: opts.tunic,
    hat: opts.hat,
    headgear: opts.headgear,
    walking: opts.walking,
    idleNod: opts.idleNod,
    pushing: opts.pushing,
    tool: opts.tool,
    weapon: opts.weapon,
    cargo: opts.cargo,
    unloadProgress: opts.unloadProgress,
    now: opts.now,
  });
}

/**
 * Road-aligned Ox-drawn Stone Cart carrying cut limestone blocks along the isometric lanes & through Gatehouse.
 */
function drawMovingOxCart(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  dx: number,
  dy: number,
  loaded: boolean,
  now: number
) {
  const p = gridToIsoLocal(gx, gy);
  const { dir, slopeRad } = getIsoMotionBasis(dx, dy);
  const walkSin = now > 0 ? Math.sin(now * 0.012) : 0;
  const stepBob = Math.abs(walkSin) * 0.7;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(dir, 1);
  ctx.rotate(slopeRad);

  // Ground contact shadow
  ctx.fillStyle = 'rgba(20, 16, 12, 0.30)';
  ctx.beginPath();
  ctx.ellipse(4, 2, 19, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Slatted 2.5D Wooden Wagon Bed
  ctx.fillStyle = '#6B4626';
  ctx.fillRect(-15, -10.5 + stepBob, 18.5, 7.5);
  ctx.strokeStyle = '#3F2714';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(-15, -10.5 + stepBob, 18.5, 7.5);
  // Slatted plank ribs & upper rail
  ctx.fillStyle = '#8C6239';
  ctx.fillRect(-15.5, -11.5 + stepBob, 19.5, 2.0);
  for (const postX of [-14, -8.5, -3, 2]) {
    ctx.fillRect(postX, -11.5 + stepBob, 1.4, 8.5);
  }

  if (loaded) {
    // Dressed limestone blocks neatly stacked inside wagon
    ctx.fillStyle = '#CFC6B4';
    ctx.fillRect(-13.2, -16.5 + stepBob, 7.5, 5.2);
    ctx.fillStyle = '#B8AD98';
    ctx.fillRect(-5.2, -15.5 + stepBob, 7.2, 4.4);
    ctx.strokeStyle = '#6E6352';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-13.2, -16.5 + stepBob, 7.5, 5.2);
    ctx.strokeRect(-5.2, -15.5 + stepBob, 7.2, 4.4);
  }

  // Two Spoked Wooden Wheels (animated spokes when moving)
  const spokeRot = now > 0 ? now * 0.011 : 0.35;
  for (const wx of [-10.5, -0.5]) {
    ctx.fillStyle = '#3B2818';
    ctx.strokeStyle = '#A87D4E';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(wx, -1.8, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#785634';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(wx - Math.cos(spokeRot) * 3.2, -1.8 - Math.sin(spokeRot) * 3.2);
    ctx.lineTo(wx + Math.cos(spokeRot) * 3.2, -1.8 + Math.sin(spokeRot) * 3.2);
    ctx.moveTo(wx - Math.sin(spokeRot) * 3.2, -1.8 + Math.cos(spokeRot) * 3.2);
    ctx.lineTo(wx + Math.sin(spokeRot) * 3.2, -1.8 - Math.cos(spokeRot) * 3.2);
    ctx.stroke();
    ctx.fillStyle = '#D4A359';
    ctx.beginPath();
    ctx.arc(wx, -1.8, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Twin Hitch Shafts + Wooden Neck Yoke
  ctx.strokeStyle = '#6B4C2B';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(3.5, -6.5 + stepBob);
  ctx.lineTo(13, -7.8 + stepBob);
  ctx.stroke();
  ctx.fillStyle = '#4A2E17';
  ctx.fillRect(14.5, -12.5 + stepBob, 2.2, 6);

  // Sculpted Muscular Ox (4 animated legs, curved body, neck, head, crescent horns, tail)
  const oxLegs = [
    { x: 10.5, off: walkSin * 1.8 },
    { x: 12.6, off: -walkSin * 1.6 },
    { x: 17.8, off: -walkSin * 1.8 },
    { x: 19.6, off: walkSin * 1.6 },
  ];
  ctx.strokeStyle = '#432512';
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  for (const leg of oxLegs) {
    ctx.beginPath();
    ctx.moveTo(leg.x, -4.5 + stepBob);
    ctx.lineTo(leg.x + leg.off, 1.6);
    ctx.stroke();
  }
  // Ox tail
  ctx.strokeStyle = '#3B200E';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(9, -9.5 + stepBob);
  ctx.quadraticCurveTo(6.5, -6.5 + stepBob, 7.2, -2.5);
  ctx.stroke();

  // Ox haunches & broad shoulder hump
  ctx.fillStyle = '#6E4326';
  ctx.beginPath();
  ctx.ellipse(14.5, -8.2 + stepBob, 6.2, 4.0, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5C361C';
  ctx.beginPath();
  ctx.arc(17.8, -10.0 + stepBob, 3.4, 0, Math.PI * 2);
  ctx.fill();

  // Ox Head + Muzzle + Ivory Horns
  ctx.fillStyle = '#4A2B16';
  ctx.beginPath();
  ctx.ellipse(21.6, -10.4 + stepBob, 3.4, 2.5, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#A88974';
  ctx.fillRect(23.2, -10.2 + stepBob, 1.8, 2.0);
  ctx.strokeStyle = '#F3EAD8';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(20.6, -12.0 + stepBob);
  ctx.quadraticCurveTo(22.4, -15.5 + stepBob, 24.4, -15.8 + stepBob);
  ctx.moveTo(19.6, -12.2 + stepBob);
  ctx.quadraticCurveTo(18.6, -15.0 + stepBob, 17.5, -15.2 + stepBob);
  ctx.stroke();

  ctx.restore();
}

/**
 * Staged 2.5D wooden handcart or reserve wheelbarrow parked cleanly at Forge & Storage Yard aprons.
 */
function drawParkedTransportCart(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  kind: 'handcart' | 'wheelbarrow',
  cargo: 'tools' | 'iron_tools' | 'empty',
  facing: 1 | -1
) {
  const p = gridToIsoLocal(gx, gy);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(facing, 1);

  ctx.fillStyle = 'rgba(20, 16, 12, 0.26)';
  ctx.beginPath();
  ctx.ellipse(0, 1.4, kind === 'handcart' ? 8.5 : 6.5, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();

  if (kind === 'handcart') {
    // Handles resting down on cobbles
    ctx.strokeStyle = '#5C3D22';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-9, -0.5);
    ctx.lineTo(-4, -5.0);
    ctx.stroke();

    // Slatted wooden bed
    ctx.fillStyle = '#8B5A2B';
    ctx.fillRect(-5, -8.5, 11, 5.2);
    ctx.strokeStyle = '#4A2E17';
    ctx.lineWidth = 0.85;
    ctx.strokeRect(-5, -8.5, 11, 5.2);
    ctx.fillStyle = '#A67F54';
    ctx.fillRect(-5.3, -9.2, 11.6, 1.4);

    if (cargo === 'tools' || cargo === 'iron_tools') {
      // Tool chest + stacked silver ingots + protruding tool handles
      ctx.fillStyle = cargo === 'iron_tools' ? '#CBD5E1' : '#7A522C';
      ctx.fillRect(-3.8, -11.5, 5.5, 3.0);
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(1.8, -11.2, 3.4, 2.8);
      ctx.strokeStyle = '#A67F54';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-2, -10.5);
      ctx.lineTo(-4.8, -14.8);
      ctx.moveTo(0.8, -10.5);
      ctx.lineTo(3.2, -15.0);
      ctx.stroke();
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(2.1, -15.6, 2.4, 1.5);
    }

    // Two spoked wooden cart wheels
    for (const wx of [-2.2, 3.8]) {
      ctx.fillStyle = '#3B2818';
      ctx.strokeStyle = '#A87D4E';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(wx, -1.5, 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#785634';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(wx - 2.2, -1.5);
      ctx.lineTo(wx + 2.2, -1.5);
      ctx.moveTo(wx, -3.7);
      ctx.lineTo(wx, 0.7);
      ctx.stroke();
    }
  } else {
    // Parked wooden reserve wheelbarrow
    ctx.strokeStyle = '#6B4C2B';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-6, -2.0);
    ctx.lineTo(3.5, -2.8);
    ctx.moveTo(-2.5, -3.5);
    ctx.lineTo(-2.8, 0.8);
    ctx.stroke();
    ctx.fillStyle = '#8B5A2B';
    ctx.beginPath();
    ctx.moveTo(-3.5, -6.5);
    ctx.lineTo(4.0, -7.2);
    ctx.lineTo(2.8, -3.0);
    ctx.lineTo(-2.8, -3.2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#4A2E17';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    if (cargo === 'iron_tools') {
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(-1.6, -9.2, 4.4, 2.4);
    }
    ctx.fillStyle = '#3B2C20';
    ctx.strokeStyle = '#A87D4E';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(4.4, -1.5, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Worker pushing a road-aligned wooden wheelbarrow with both arms gripping the handles.
 */
function drawWheelbarrowCarrier(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  dx: number,
  dy: number,
  cargo: 'grain' | 'timber_fuel' | 'iron_tools' | null,
  now: number,
  outfit: 'farmer' | 'smith' = 'farmer'
) {
  const p = gridToIsoLocal(gx, gy);
  const { dir, slopeRad } = getIsoMotionBasis(dx, dy);

  drawIsoPerson(ctx, {
    gx,
    gy,
    facing: dir,
    tunic: outfit === 'smith' ? '#475569' : '#854D0E',
    hat: outfit === 'smith' ? '#94A3B8' : '#EAB308',
    headgear: outfit === 'smith' ? 'cap' : 'straw_hat',
    walking: now > 0,
    pushing: true,
    now,
  });

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(dir, 1);
  ctx.rotate(slopeRad);
  ctx.translate(8.5, 0);

  // Shadow
  ctx.fillStyle = 'rgba(20, 16, 12, 0.25)';
  ctx.beginPath();
  ctx.ellipse(2, 1.5, 6.5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rear handle shaft connecting directly to worker's extended hands
  ctx.strokeStyle = '#6B4C2B';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-3.5, -7.2);
  ctx.lineTo(5.5, -3.0);
  ctx.stroke();
  // Support leg
  ctx.beginPath();
  ctx.moveTo(-1.2, -3.5);
  ctx.lineTo(-1.5, 0.5);
  ctx.stroke();

  // Angled wooden trough (reinforced with dark iron rim for blacksmith rig)
  ctx.fillStyle = outfit === 'smith' ? '#6B4423' : '#8B5A2B';
  ctx.beginPath();
  ctx.moveTo(-2.5, -7.2);
  ctx.lineTo(5.8, -7.8);
  ctx.lineTo(4.6, -3.2);
  ctx.lineTo(-1.8, -3.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = outfit === 'smith' ? '#334155' : '#4A2E17';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  if (cargo === 'grain') {
    ctx.fillStyle = '#EAB308';
    ctx.beginPath();
    ctx.ellipse(1.6, -8.3, 3.8, 2.3, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#A16207';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  } else if (cargo === 'timber_fuel') {
    ctx.fillStyle = '#7A522C';
    ctx.fillRect(-1.5, -9.4, 6.0, 2.3);
    ctx.fillStyle = '#9C6C3E';
    ctx.fillRect(-0.5, -11.0, 4.8, 1.9);
  } else if (cargo === 'iron_tools') {
    // Stacked silver-grey iron ingots + protruding forged axe/pick handles
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(-1.4, -9.6, 5.4, 2.2);
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(-0.4, -11.2, 4.4, 1.8);
    ctx.strokeStyle = '#A67F54';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0.2, -9.8);
    ctx.lineTo(-1.8, -14.2);
    ctx.moveTo(2.4, -9.8);
    ctx.lineTo(4.2, -14.5);
    ctx.stroke();
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(3.2, -15.0, 2.3, 1.5);
  }

  // Front spoked wheel (with rotating spokes when moving)
  const wAng = now > 0 ? now * 0.016 : 0.3;
  ctx.fillStyle = '#3B2C20';
  ctx.strokeStyle = '#A87D4E';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(6.0, -1.6, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#8B5A2B';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(6.0 - Math.cos(wAng) * 2.0, -1.6 - Math.sin(wAng) * 2.0);
  ctx.lineTo(6.0 + Math.cos(wAng) * 2.0, -1.6 + Math.sin(wAng) * 2.0);
  ctx.stroke();
  ctx.restore();
}

/**
 * Merchant leading a sculpted pack mule laden with market panniers via tether rope.
 */
function drawPackMuleAndDriver(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  dx: number,
  dy: number,
  loaded: boolean,
  now: number
) {
  const p = gridToIsoLocal(gx, gy);
  const { dir, slopeRad } = getIsoMotionBasis(dx, dy);
  const walkSin = now > 0 ? Math.sin(now * 0.014) : 0;
  const bob = Math.abs(walkSin) * 0.7;

  // Merchant walking ahead along motion tangent
  const leadGx = gx + (dx === 0 && dy === 0 ? 0.35 : dx * 0.42);
  const leadGy = gy + (dx === 0 && dy === 0 ? 0 : dy * 0.42);
  drawIsoPerson(ctx, {
    gx: leadGx,
    gy: leadGy,
    facing: dir,
    tunic: '#B45309',
    hat: '#FFFBEB',
    headgear: 'turban',
    walking: now > 0,
    now,
  });

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(dir, 1);
  ctx.rotate(slopeRad);

  // Ground shadow
  ctx.fillStyle = 'rgba(20, 16, 12, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0.5, 1.8, 8.2, 3.1, 0, 0, Math.PI * 2);
  ctx.fill();

  // Four articulated legs + dark hooves
  ctx.strokeStyle = '#6B5239';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  for (const [lx, stride] of [
    [-4.4, walkSin * 1.6],
    [-2.5, -walkSin * 1.4],
    [3.0, -walkSin * 1.6],
    [4.6, walkSin * 1.4],
  ]) {
    ctx.beginPath();
    ctx.moveTo(lx, -5.2 + bob);
    ctx.lineTo(lx + stride, 1.4);
    ctx.stroke();
  }

  // Flowing dark tail
  ctx.strokeStyle = '#3B2818';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-6, -8.5 + bob);
  ctx.quadraticCurveTo(-8.5, -6 + bob, -7.8, -2.5);
  ctx.stroke();

  // Sculpted equine torso
  ctx.fillStyle = '#8C6F52';
  ctx.beginPath();
  ctx.ellipse(0, -7.6 + bob, 6.0, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Arched neck, head, tapered muzzle & long mule ears
  ctx.strokeStyle = '#8C6F52';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(4.2, -8.2 + bob);
  ctx.lineTo(6.8, -11.8 + bob);
  ctx.stroke();
  ctx.fillStyle = '#7A5E42';
  ctx.beginPath();
  ctx.ellipse(8.2, -12.1 + bob, 2.8, 1.6, 0.35, 0, Math.PI * 2);
  ctx.fill();
  // Long mule ears
  ctx.strokeStyle = '#6B5239';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(6.4, -13.2 + bob);
  ctx.lineTo(5.6, -16.4 + bob);
  ctx.moveTo(7.4, -13.2 + bob);
  ctx.lineTo(7.5, -16.2 + bob);
  ctx.stroke();

  // Woven market saddlebags
  if (loaded) {
    ctx.fillStyle = '#9E2A2B';
    ctx.beginPath();
    ctx.roundRect(-4.2, -11.4 + bob, 7.6, 4.8, 1.2);
    ctx.fill();
    ctx.fillStyle = '#E0A526';
    ctx.fillRect(-3.0, -11.2 + bob, 1.6, 4.4);
    ctx.fillRect(0.8, -11.2 + bob, 1.6, 4.4);
  } else {
    ctx.fillStyle = '#6B4C2B';
    ctx.fillRect(-2.5, -10.8 + bob, 4.6, 2.2);
  }

  // Visible lead rope stretching toward the merchant
  ctx.strokeStyle = '#C7A97A';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(9.8, -11.2 + bob);
  ctx.quadraticCurveTo(13, -8.5, 16.5, -9.2);
  ctx.stroke();

  ctx.restore();
}

/**
 * Animated sentry walking atop the stone curtain wall parapet.
 */
function drawWallParapetGuard(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  elevPx: number,
  now: number,
  facing: 1 | -1 = 1
) {
  const pos = gridToIsoLocal(gx, gy);
  drawSculptedHuman(ctx, {
    x: pos.x,
    y: pos.y - elevPx,
    facing,
    tunic: VISUAL_PALETTE.playerBanner,
    trousers: '#334155',
    hat: '#CBD5E1',
    headgear: 'helm_conical',
    walking: true,
    weapon: 'spear_shield',
    now,
  });
}

function drawSimpleIsoUnit(
  ctx: CanvasRenderingContext2D,
  u: UnitEntity,
  gx: number,
  gy: number,
  now: number,
  elevPx = 0,
  showHpBar = false
) {
  const pos = gridToIsoLocal(gx, gy);
  const baseY = pos.y - elevPx;
  const isPlayer = u.faction === 'player';
  const moving = Math.hypot(u.vx, u.vy) > 2;
  const velScreenX = u.vx / 36 - u.vy / 44;
  const facing: 1 | -1 = Math.abs(velScreenX) > 0.12 ? (velScreenX >= 0 ? 1 : -1) : isPlayer ? 1 : -1;
  const attackPhase =
    u.attackCooldown > 0
      ? Math.max(0, Math.min(1, (u.attackCooldown / Math.max(0.25, u.attackInterval) - 0.55) / 0.45))
      : 0;

  if (isPlayer) {
    if (u.unitClass === 'cavalry') {
      drawCavalryRider(ctx, pos.x, baseY, facing, moving, u.hitFlash, now);
    } else {
      const mercLook = u.merc ? MERC_SPECS[u.merc] : null;
      drawSculptedHuman(ctx, {
        x: pos.x,
        y: baseY,
        facing,
        tunic: mercLook
          ? mercLook.tunic
          : u.unitClass === 'engineer'
            ? '#B45309'
            : u.unitClass === 'archer'
            ? '#1D4ED8'
            : VISUAL_PALETTE.playerBanner,
        trousers: u.unitClass === 'archer' ? '#3F2D1D' : '#334155',
        hat: mercLook
          ? mercLook.hat
          : u.unitClass === 'archer'
            ? '#2D6A4F'
            : u.unitClass === 'engineer'
            ? '#F3EAD8'
            : '#CBD5E1',
        headgear: mercLook
          ? 'turban'
          : u.unitClass === 'archer'
            ? 'hood'
            : u.unitClass === 'engineer'
            ? 'turban'
            : 'helm_conical',
        walking: moving,
        idleNod: !moving,
        weapon:
          u.unitClass === 'archer'
            ? 'bow_quiver'
            : u.unitClass === 'engineer'
            ? 'engineer_hammer'
            : mercLook && u.merc !== 'slave'
            ? 'scimitar_buckler'
            : 'spear_shield',
        hitFlash: u.hitFlash,
        attackPhase,
        now,
      });
    }
  } else if (u.unitClass === 'battering_ram') {
    drawSiegeBatteringRam(ctx, pos.x, baseY, facing, moving, u.attackCooldown > 0.9, u.hitFlash, now);
  } else {
    drawSculptedHuman(ctx, {
      x: pos.x,
      y: baseY,
      facing,
      tunic: u.unitClass === 'shieldbearer' ? '#7F1D1D' : VISUAL_PALETTE.enemyDanger,
      trousers: '#27272A',
      beltColor: '#1F2937',
      hat: u.unitClass === 'siege_archer' ? '#581C1C' : '#374151',
      headgear: u.unitClass === 'siege_archer' ? 'hood' : 'helm_spiked',
      walking: moving,
      weapon:
        u.unitClass === 'shieldbearer'
          ? 'pavise_spear'
          : u.unitClass === 'siege_archer'
          ? 'crossbow'
          : 'scimitar_buckler',
      hitFlash: u.hitFlash,
      attackPhase,
      now,
    });
  }

  // Unit HP micro-bar when damaged or during active siege combat
  if (u.hp < u.maxHp || showHpBar) {
    const ratio = u.maxHp > 0 ? Math.max(0, Math.min(1, u.hp / u.maxHp)) : 1;
    const barW = u.unitClass === 'battering_ram' ? 28 : u.unitClass === 'cavalry' ? 22 : 16;
    const barY = u.unitClass === 'battering_ram' || u.unitClass === 'cavalry' ? baseY - 28 : baseY - 22;
    ctx.fillStyle = 'rgba(16, 13, 10, 0.85)';
    ctx.fillRect(pos.x - barW * 0.5 - 0.5, barY - 0.5, barW + 1, 3.2);
    ctx.fillStyle = isPlayer ? '#22C55E' : '#EF4444';
    ctx.fillRect(pos.x - barW * 0.5, barY, Math.max(1.5, barW * ratio), 2.2);
  }
}

/**
 * Armored Knight riding a 4-legged Warhorse with blue-and-gold caparison & lance pennant.
 */
function drawCavalryRider(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  moving: boolean,
  hitFlash: number,
  now: number
) {
  const stride = moving ? Math.sin(now * 0.018) * 3.0 : 0;
  const bob = moving ? Math.abs(Math.sin(now * 0.018)) * 1.1 : Math.sin(now * 0.004) * 0.25;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);

  // Ground shadow beneath horse hooves
  ctx.fillStyle = 'rgba(18, 14, 10, 0.36)';
  ctx.beginPath();
  ctx.ellipse(0.5, 2.0, 10.5, 4.0, 0, 0, Math.PI * 2);
  ctx.fill();

  if (hitFlash > 0) {
    ctx.fillStyle = 'rgba(254, 240, 138, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0, -11 - bob, 11.5, 11.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4 Articulated Horse Legs + Hooves
  ctx.strokeStyle = '#5B341B';
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  const legs = [
    { x: -6.2, s: stride },
    { x: -3.8, s: -stride * 0.8 },
    { x: 4.0, s: -stride },
    { x: 6.2, s: stride * 0.8 },
  ];
  for (const leg of legs) {
    ctx.beginPath();
    ctx.moveTo(leg.x, -5.8 - bob);
    ctx.lineTo(leg.x + leg.s * 0.55, -2.5 - bob * 0.4);
    ctx.lineTo(leg.x + leg.s, 1.4);
    ctx.stroke();
    ctx.fillStyle = '#1E1B18';
    ctx.fillRect(leg.x + leg.s - 1.1, 0.4, 2.2, 1.4);
  }

  // Flowing dark horse tail
  ctx.strokeStyle = '#29180D';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(-7.5, -9.5 - bob);
  ctx.quadraticCurveTo(-11.2, -7.2 - bob, -10.5, -2.8);
  ctx.stroke();

  // Horse barrel chest & haunches
  ctx.fillStyle = '#7C4D2B';
  ctx.beginPath();
  ctx.ellipse(0, -8.5 - bob, 8.2, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Royal Blue & Gold Caparison Saddlecloth
  ctx.fillStyle = '#1E3A8A';
  ctx.beginPath();
  ctx.roundRect(-6.8, -11.4 - bob, 12.2, 5.2, 1.8);
  ctx.fill();
  ctx.strokeStyle = '#E0A526';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Arched Muscular Neck, Equine Head, Ears & Bridle
  ctx.fillStyle = '#6E4225';
  ctx.beginPath();
  ctx.moveTo(4.6, -9.5 - bob);
  ctx.lineTo(8.0, -15.8 - bob);
  ctx.lineTo(10.6, -14.2 - bob);
  ctx.lineTo(7.4, -7.2 - bob);
  ctx.closePath();
  ctx.fill();
  // Head & tapered muzzle
  ctx.beginPath();
  ctx.ellipse(10.4, -14.4 - bob, 3.6, 1.8, 0.48, 0, Math.PI * 2);
  ctx.fill();
  // Pointed ears + dark mane
  ctx.fillStyle = '#4A2B16';
  ctx.beginPath();
  ctx.moveTo(7.8, -16.0 - bob);
  ctx.lineTo(8.5, -18.2 - bob);
  ctx.lineTo(9.4, -15.8 - bob);
  ctx.fill();
  ctx.strokeStyle = '#29180D';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(4.6, -10.2 - bob);
  ctx.lineTo(7.6, -15.6 - bob);
  ctx.stroke();

  // Mounted Armored Knight in Saddle
  // Stirrup & booted leg visible over saddlecloth
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(-0.5, -11.5 - bob);
  ctx.lineTo(0.8, -7.8 - bob);
  ctx.stroke();
  ctx.fillStyle = '#1F2937';
  ctx.fillRect(0.0, -8.0 - bob, 2.4, 1.5);

  // Armored surcoat torso
  ctx.fillStyle = VISUAL_PALETTE.playerBanner;
  ctx.beginPath();
  ctx.moveTo(-3.0, -17.5 - bob);
  ctx.lineTo(3.0, -17.5 - bob);
  ctx.lineTo(2.4, -11.2 - bob);
  ctx.lineTo(-2.4, -11.2 - bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#D4A359';
  ctx.fillRect(-2.4, -13.6 - bob, 4.8, 1.1);

  // Conical steel helm + plume
  ctx.fillStyle = '#E8C5A0';
  ctx.beginPath();
  ctx.arc(0.4, -19.2 - bob, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.moveTo(-2.5, -19.2 - bob);
  ctx.lineTo(0.4, -23.2 - bob);
  ctx.lineTo(2.9, -19.2 - bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#E0A526';
  ctx.fillRect(-1.0, -23.6 - bob, 2.4, 1.2);

  // Heater shield on near shoulder
  ctx.fillStyle = '#1E3A8A';
  ctx.strokeStyle = '#E0A526';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-3.6, -16.5 - bob);
  ctx.lineTo(0.2, -16.5 - bob);
  ctx.lineTo(-0.3, -12.0 - bob);
  ctx.lineTo(-3.6, -13.0 - bob);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tall War-Lance + Steel Tip + Fluttering Royal Pennant
  ctx.strokeStyle = '#8B5A2B';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(2.5, -11.5 - bob);
  ctx.lineTo(6.2, -28.0 - bob);
  ctx.stroke();
  ctx.fillStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(6.8, -30.5 - bob);
  ctx.lineTo(7.4, -27.5 - bob);
  ctx.lineTo(5.1, -28.0 - bob);
  ctx.closePath();
  ctx.fill();

  const flutter = Math.sin(now * 0.012) * 1.4;
  ctx.fillStyle = '#E0A526';
  ctx.beginPath();
  ctx.moveTo(5.7, -26.5 - bob);
  ctx.lineTo(12.2, -24.8 - bob + flutter);
  ctx.lineTo(5.2, -23.0 - bob);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/**
 * 2.5D Covered Timber Battering Ram with 4 spoked wheels, hide-covered canopy, and iron ram head.
 */
function drawSiegeBatteringRam(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  moving: boolean,
  ramming: boolean,
  hitFlash: number,
  now: number
) {
  const rumble = moving ? Math.sin(now * 0.02) * 0.6 : 0;
  const thrust = ramming ? Math.sin(now * 0.024) * 3.5 : 0;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);

  // Ground shadow
  ctx.fillStyle = 'rgba(18, 14, 10, 0.38)';
  ctx.beginPath();
  ctx.ellipse(0, 2.5, 17, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();

  if (hitFlash > 0) {
    ctx.fillStyle = 'rgba(252, 165, 165, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, -9 + rumble, 18, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Far-side wheels (subtle depth)
  ctx.fillStyle = '#2B1B10';
  for (const wx of [-9.5, 7.5]) {
    ctx.beginPath();
    ctx.arc(wx, -5.5, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lower Timber Frame Bed
  ctx.fillStyle = '#5A3A1E';
  ctx.fillRect(-13, -7.5 + rumble, 25, 4.2);

  // Heavy Suspended Oak Ram Trunk + Iron Battering Snout
  ctx.fillStyle = '#7A522C';
  ctx.fillRect(-12 + thrust, -9.8 + rumble, 25, 3.6);
  ctx.fillStyle = '#94A3B8';
  ctx.beginPath();
  ctx.moveTo(12.5 + thrust, -10.5 + rumble);
  ctx.lineTo(18.5 + thrust, -8.0 + rumble);
  ctx.lineTo(12.5 + thrust, -5.5 + rumble);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Gabled Protective Timber & Dark-Hide Canopy Roof
  ctx.fillStyle = '#6E4A29';
  ctx.beginPath();
  ctx.moveTo(-13.5, -7.2 + rumble);
  ctx.lineTo(12.5, -7.2 + rumble);
  ctx.lineTo(9.0, -17.5 + rumble);
  ctx.lineTo(-10.0, -17.5 + rumble);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#3F2714';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Ridge beam + iron reinforcing bands
  ctx.strokeStyle = '#8B5A2B';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-10.2, -17.5 + rumble);
  ctx.lineTo(9.2, -17.5 + rumble);
  ctx.stroke();
  ctx.strokeStyle = '#991B1B';
  ctx.lineWidth = 1.3;
  for (const rx of [-5.5, 0.5, 6.0]) {
    ctx.beginPath();
    ctx.moveTo(rx - 1, -17.2 + rumble);
    ctx.lineTo(rx, -7.2 + rumble);
    ctx.stroke();
  }

  // Near-side Heavy Spoked Wooden Wheels
  for (const wx of [-8.5, 8.5]) {
    ctx.fillStyle = '#3B2818';
    ctx.strokeStyle = '#A87D4E';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(wx, -1.6, 3.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.arc(wx, -1.6, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawClampedArabicBanner(
  ctx: CanvasRenderingContext2D,
  dpr: number,
  viewW: number,
  viewH: number,
  rawX: number,
  rawY: number,
  text: string,
  borderColor = '#E0A526'
) {
  ctx.save();
  ctx.scale(dpr, dpr);
  const fontSize = viewW < 500 ? 13 : 15;
  ctx.font = `700 ${fontSize}px "IBM Plex Sans Arabic", sans-serif`;
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const padX = 18;
  const maxBoxW = Math.max(200, viewW - 24);
  const measuredW = ctx.measureText(text).width + padX * 2;
  const needsWrap = measuredW > maxBoxW;

  let lines = [text];
  if (needsWrap) {
    const words = text.split(' ');
    const mid = Math.ceil(words.length / 2);
    lines = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }

  const lineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const boxW = Math.min(maxBoxW, lineW + padX * 2);
  const boxH = lines.length > 1 ? 60 : 42;

  const topSafeY = viewW < 768 ? 132 : 90;
  const x = Math.max(12 + boxW * 0.5, Math.min(viewW - 12 - boxW * 0.5, rawX));
  const y = Math.max(topSafeY, Math.min(viewH - 68, rawY));

  ctx.fillStyle = 'rgba(20, 15, 12, 0.96)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x - boxW * 0.5, y - boxH * 0.5, boxW, boxH, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFF8EB';
  if (lines.length === 1) {
    ctx.fillText(lines[0], x, y, boxW - 20);
  } else {
    ctx.fillText(lines[0], x, y - 11, boxW - 20);
    ctx.fillText(lines[1], x, y + 11, boxW - 20);
  }
  ctx.restore();
}

function drawCivilianEntity(
  ctx: CanvasRenderingContext2D,
  civ: CivilianEntity,
  facing: 1 | -1,
  walking: boolean,
  tool: CivilianEntity['tool'] | undefined,
  now: number
) {
  const pos = gridToIsoLocal(civ.gx, civ.gy);
  drawSculptedHuman(ctx, {
    x: pos.x,
    y: pos.y,
    facing,
    tunic: civ.tunic,
    hat: civ.hat,
    headgear: civ.headgear,
    walking,
    idleNod: !walking,
    tool,
    cargo: civ.state === 'fleeing' ? undefined : civ.cargo,
    hitFlash: civ.hitFlash,
    now,
  });

  if (civ.state === 'fleeing') {
    const bob = Math.abs(Math.sin(now * 0.015)) * 1.4;
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(pos.x - 1.1, pos.y - 24.5 - bob, 2.2, 4.2);
    ctx.fillRect(pos.x - 1.1, pos.y - 19.3 - bob, 2.2, 1.8);
  }

  if (civ.hp < civ.maxHp) {
    const ratio = Math.max(0, civ.hp / Math.max(1, civ.maxHp));
    ctx.fillStyle = 'rgba(16, 13, 10, 0.85)';
    ctx.fillRect(pos.x - 7.5, pos.y - 21, 15, 2.8);
    ctx.fillStyle = '#F87171';
    ctx.fillRect(pos.x - 7, pos.y - 20.5, Math.max(1.5, 14 * ratio), 1.8);
  }
}

function drawBattlefieldCorpse(ctx: CanvasRenderingContext2D, corpse: BattlefieldCorpse) {
  const pos = gridToIsoLocal(corpse.gx, corpse.gy);
  const fadeAlpha = Math.max(0, Math.min(1, corpse.life / 4.5));
  ctx.save();
  ctx.globalAlpha = fadeAlpha;
  ctx.translate(pos.x, pos.y);

  // Crimson blood pool beneath fallen body
  ctx.fillStyle = 'rgba(127, 29, 29, 0.72)';
  ctx.beginPath();
  ctx.ellipse(0, 1.5, corpse.bloodPoolRadius + 2.5, corpse.bloodPoolRadius * 0.52, 0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(corpse.facing, 1);

  // Prone fallen legs & torso lying in isometric plane
  ctx.fillStyle = '#27272A';
  ctx.fillRect(-7.5, -1.2, 5.5, 2.5);
  ctx.fillStyle = corpse.tunic;
  ctx.beginPath();
  ctx.roundRect(-3.5, -2.5, 8.2, 4.4, 1.4);
  ctx.fill();

  // Fallen head / helm
  ctx.fillStyle = corpse.kind === 'civilian' ? '#E8C5A0' : '#94A3B8';
  ctx.beginPath();
  ctx.arc(5.8, -0.6, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Dropped weapon/tool beside corpse
  if (corpse.kind !== 'civilian') {
    ctx.strokeStyle = '#8B5A2B';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-4, 2.8);
    ctx.lineTo(6, 4.2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDestructionDebris(ctx: CanvasRenderingContext2D, deb: DestructionDebris) {
  const pos = gridToIsoLocal(deb.gx, deb.gy);
  const fadeAlpha = Math.max(0, Math.min(1, deb.life / 5));
  ctx.save();
  ctx.globalAlpha = fadeAlpha * 0.9;
  ctx.translate(pos.x, pos.y);
  ctx.scale(deb.scale, deb.scale);

  if (deb.kind === 'scorch') {
    ctx.fillStyle = 'rgba(24, 18, 14, 0.65)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(234, 88, 12, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 4.5, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (deb.kind === 'timber_splinter') {
    ctx.strokeStyle = '#6B4226';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-7, 2);
    ctx.lineTo(6, -3);
    ctx.moveTo(-4, -3);
    ctx.lineTo(7, 3);
    ctx.stroke();
  } else {
    // Stone masonry rubble chunks
    ctx.fillStyle = '#8F8470';
    ctx.fillRect(-6, -2, 5, 3.5);
    ctx.fillStyle = '#B8AD98';
    ctx.fillRect(1, -3, 4.5, 3);
    ctx.fillStyle = '#6E6452';
    ctx.fillRect(-1, 1, 4, 2.8);
  }
  ctx.restore();
}

function drawBattleParticle(
  ctx: CanvasRenderingContext2D,
  pt: ParticleEntity,
  isoX: number,
  isoY: number
) {
  const maxL = Math.max(0.05, pt.maxLife);
  const t = Math.max(0, Math.min(1, pt.life / maxL));
  const progress = 1 - t;
  const rad = pt.endSize !== undefined ? pt.size + (pt.endSize - pt.size) * progress : pt.size;
  const elev = (pt.z ?? 4) * 0.65;
  const px = isoX;
  const py = isoY - elev;
  const kind = pt.kind ?? 'spark';

  if (kind === 'ring') {
    ctx.save();
    ctx.globalAlpha = t * 0.78;
    ctx.strokeStyle = pt.color;
    ctx.lineWidth = Math.max(0.7, 2.1 * t);
    ctx.beginPath();
    ctx.ellipse(px, py, rad * 1.35, rad * 0.68, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (kind === 'arrow_shard') {
    const fade = Math.min(1, pt.life / 0.45);
    ctx.save();
    ctx.globalAlpha = fade * 0.9;
    ctx.translate(isoX, isoY);
    // Tiny shadow beneath embedded arrow shaft
    ctx.fillStyle = 'rgba(18, 14, 10, 0.3)';
    ctx.beginPath();
    ctx.ellipse(1.5, 0.8, 4.2, 1.6, 0.2, 0, Math.PI * 2);
    ctx.fill();
    // Tilt diagonally into the soil
    const tilt = ((pt.angle ?? 0) % 1.2) * 0.35 - 1.05;
    ctx.rotate(tilt);
    ctx.strokeStyle = pt.color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(8.5, 0);
    ctx.stroke();
    // Crimson feather fletching at exposed end
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(7.2, -1.4);
    ctx.lineTo(9.2, 0);
    ctx.lineTo(7.2, 1.4);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (kind === 'dust' || kind === 'smoke') {
    ctx.save();
    ctx.globalAlpha = t * (kind === 'smoke' ? 0.56 : 0.46);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.arc(px + rad * 0.45, py - rad * 0.24, rad * 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (kind === 'splinter') {
    ctx.save();
    ctx.globalAlpha = t * 0.92;
    ctx.translate(px, py);
    ctx.rotate(pt.angle ?? 0);
    ctx.fillStyle = pt.color;
    ctx.fillRect(-rad * 1.35, -rad * 0.38, rad * 2.7, rad * 0.76);
    ctx.restore();
    return;
  }

  if (kind === 'spark' || kind === 'ember') {
    const dgx = (pt.vy / 160) * 5.8;
    const dgy = pt.vx / 44;
    const svx = (dgx - dgy) * 32;
    const svy = (dgx + dgy) * 16 - (pt.vz ?? 0) * 0.65;
    const speedScreen = Math.hypot(svx, svy);
    const len = Math.min(11, Math.max(2.2, speedScreen * 0.055));
    const ux = speedScreen > 1 ? svx / speedScreen : 1;
    const uy = speedScreen > 1 ? svy / speedScreen : -0.4;

    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 1.15);
    ctx.strokeStyle = pt.color;
    ctx.lineWidth = Math.max(1.1, rad * 1.25);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - ux * len * 0.6, py - uy * len * 0.6);
    ctx.lineTo(px + ux * len * 0.5, py + uy * len * 0.5);
    ctx.stroke();

    // Hot white-gold spark core
    ctx.fillStyle = '#FFFBEB';
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0.8, rad * 0.45), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // 'blood' or default crisp droplet with ground contact shadow when airborne
  ctx.save();
  if (elev > 2) {
    ctx.globalAlpha = t * 0.28;
    ctx.fillStyle = '#18120E';
    ctx.beginPath();
    ctx.ellipse(isoX, isoY + 0.8, rad * 0.8, rad * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = t * 0.9;
  ctx.fillStyle = pt.color;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(0.9, rad), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}



function drawDefenseTile(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  kind: 'water' | 'bridge' | 'stakes' | 'pitch',
  now: number
) {
  const c = gridToIsoLocal(gx, gy);
  const hw = ISO_TILE_W / 2;
  const hh = ISO_TILE_H / 2;
  const diamond = (r: number) => {
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - hh * r);
    ctx.lineTo(c.x + hw * r, c.y);
    ctx.lineTo(c.x, c.y + hh * r);
    ctx.lineTo(c.x - hw * r, c.y);
    ctx.closePath();
  };
  if (kind === 'water' || kind === 'bridge') {
    ctx.fillStyle = '#4a3a28';
    diamond(1.02);
    ctx.fill();
    ctx.fillStyle = '#2f6f92';
    diamond(0.88);
    ctx.fill();
    const w = Math.sin(now / 600 + gx * 1.3 + gy * 0.7);
    ctx.strokeStyle = 'rgba(190,230,245,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(c.x - 10, c.y + w * 1.5);
    ctx.lineTo(c.x + 2, c.y - 2 + w * 1.5);
    ctx.stroke();
    if (kind === 'bridge') {
      ctx.fillStyle = '#8b6a3e';
      diamond(0.82);
      ctx.fill();
      ctx.strokeStyle = '#4a3320';
      ctx.lineWidth = 1;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(c.x + i * 6 - 8, c.y - 5 + Math.abs(i) * 0.5);
        ctx.lineTo(c.x + i * 6 + 8, c.y + 5 - Math.abs(i) * 0.5);
        ctx.stroke();
      }
    }
  } else if (kind === 'pitch') {
    ctx.fillStyle = '#1b1510';
    diamond(0.95);
    ctx.fill();
    ctx.fillStyle = `rgba(255,140,40,${0.25 + 0.15 * Math.sin(now / 300 + gy)})`;
    diamond(0.5);
    ctx.fill();
  } else {
    ctx.fillStyle = '#3b2c1c';
    diamond(0.8);
    ctx.fill();
    ctx.strokeStyle = '#d2b37a';
    ctx.lineWidth = 1.4;
    for (const [ox, oy] of [[-8, 0], [0, -4], [8, 1], [1, 5]]) {
      ctx.beginPath();
      ctx.moveTo(c.x + ox, c.y + oy);
      ctx.lineTo(c.x + ox + 1, c.y + oy - 9);
      ctx.stroke();
    }
  }
}

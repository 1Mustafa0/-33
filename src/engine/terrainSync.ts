import { findBlueprintAtTile, buildIsoTerrainMap, type IsoTerrainCell } from './isoGrid';
import { newWorld } from './worldGen';

/** Stage terrain for the castle, shared by the canvas and the logistics routes. */
export interface SyncedTerrainStageData {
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

export function isCastleClearingIso(gx: number, gy: number): boolean {
  return gx >= 12 && gx <= 36 && gy >= 12 && gy <= 36;
}

export function buildSyncedStageData(seed: number, stage: 1 | 2 | 3 | 4): SyncedTerrainStageData {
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

const stageCache = new Map<string, SyncedTerrainStageData>();

/** Same data the canvas draws, cached so logistics can read it every tick. */
export function getCachedSyncedStageData(seed: number, stage: 1 | 2 | 3 | 4): SyncedTerrainStageData {
  const key = `${seed || 104729}_${stage}`;
  const hit = stageCache.get(key);
  if (hit) return hit;
  const built = buildSyncedStageData(seed || 104729, stage);
  if (stageCache.size >= 8) {
    const oldest = stageCache.keys().next().value;
    if (oldest !== undefined) stageCache.delete(oldest);
  }
  stageCache.set(key, built);
  return built;
}

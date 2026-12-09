import {
  CITADEL_WALL_BOUNDS,
  STAGE1_BLUEPRINTS,
  applyPlacedOrigins,
  defaultAnchorOf,
  isFreePlaceable,
} from '../config/architecture';
import type { GameState } from '../types/game';
import { getCachedSyncedStageData } from './terrainSync';

const GRID = 48;

export interface RoutePoint {
  gx: number;
  gy: number;
}

const routeCache = new Map<string, RoutePoint[]>();

function isWallTile(gx: number, gy: number): boolean {
  const { minX, maxX, minY, maxY, gateYStart, gateYEnd } = CITADEL_WALL_BOUNDS;
  const onVertical = (gx === minX || gx === maxX) && gy >= minY && gy <= maxY;
  const onHorizontal = (gy === minY || gy === maxY) && gx >= minX && gx <= maxX;
  if (!onVertical && !onHorizontal) return false;
  // The east gate is the only opening in the curtain wall
  if (gx === maxX && gy >= gateYStart && gy <= gateYEnd) return false;
  return true;
}

/**
 * Route from a depot to a facility's door that keeps off the walls, the other
 * buildings and the water or mountains. Returns depot → door, or null when the
 * facility still sits at its authored spot (the hand-drawn routes apply then).
 */
export function computeFacilityRoute(
  state: GameState,
  facilityId: string,
  depot: RoutePoint,
  defaultDoor: RoutePoint
): RoutePoint[] | null {
  const anchorDefault = defaultAnchorOf(facilityId);
  if (!anchorDefault) return null;
  applyPlacedOrigins(state.placements);
  const bp = STAGE1_BLUEPRINTS[facilityId];
  if (!bp) return null;
  if (bp.anchorGx === anchorDefault.gx && bp.anchorGy === anchorDefault.gy) return null;

  const door = {
    gx: bp.anchorGx + (defaultDoor.gx - anchorDefault.gx),
    gy: bp.anchorGy + (defaultDoor.gy - anchorDefault.gy),
  };
  const doorTile = { x: Math.floor(door.gx), y: Math.floor(door.gy) };
  const startTile = { x: Math.floor(depot.gx), y: Math.floor(depot.gy) };

  const keepLevel = state.structures.find((s) => s.id === 'keep_main')?.level ?? 1;
  const stage = Math.min(4, Math.max(1, keepLevel)) as 1 | 2 | 3 | 4;
  const terrain = getCachedSyncedStageData(state.seed || 104729, stage);

  const cacheKey = [
    state.seed,
    stage,
    facilityId,
    doorTile.x,
    doorTile.y,
    JSON.stringify(state.placements ?? {}),
    state.structures.filter((s) => s.built && isFreePlaceable(s.id)).map((s) => s.id).sort().join(','),
  ].join('|');
  const cached = routeCache.get(cacheKey);
  if (cached) return cached;

  // Tiles blocked by other buildings (built ones, plus every fixed building)
  const builtById = new Map(state.structures.map((s) => [s.id, s.built]));
  const blocked = new Uint8Array(GRID * GRID);
  for (const other of Object.values(STAGE1_BLUEPRINTS)) {
    if (other.id === facilityId) continue;
    // Gates are passages, not obstacles
    if (other.id.startsWith('gate')) continue;
    if (isFreePlaceable(other.id) && !builtById.get(other.id)) continue;
    for (let x = other.minGx; x < other.minGx + other.w; x++) {
      for (let y = other.minGy; y < other.minGy + other.h; y++) {
        if (x >= 0 && y >= 0 && x < GRID && y < GRID) blocked[y * GRID + x] = 1;
      }
    }
  }
  for (let x = 0; x < GRID; x++) {
    for (let y = 0; y < GRID; y++) {
      if (isWallTile(x, y)) blocked[y * GRID + x] = 1;
      const cell = terrain.lookup.get(`${x},${y}`);
      if (cell && (cell.kind === 'water' || cell.kind === 'mount')) blocked[y * GRID + x] = 1;
    }
  }
  // Start and goal are always allowed: the depot and the door sit at the edges of their buildings
  blocked[startTile.y * GRID + startTile.x] = 0;
  blocked[doorTile.y * GRID + doorTile.x] = 0;

  // Breadth-first search on the 4-connected grid
  const prev = new Int32Array(GRID * GRID).fill(-1);
  const startIdx = startTile.y * GRID + startTile.x;
  const goalIdx = doorTile.y * GRID + doorTile.x;
  prev[startIdx] = startIdx;
  const queue: number[] = [startIdx];
  let head = 0;
  while (head < queue.length && prev[goalIdx] === -1) {
    const cur = queue[head++];
    const cx = cur % GRID;
    const cy = (cur - cx) / GRID;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) continue;
      const ni = ny * GRID + nx;
      if (prev[ni] !== -1 || blocked[ni]) continue;
      prev[ni] = cur;
      queue.push(ni);
    }
  }

  let route: RoutePoint[];
  if (prev[goalIdx] === -1) {
    // No way round: a straight line keeps the worker visible near the building
    route = [depot, door];
  } else {
    const tiles: Array<{ x: number; y: number }> = [];
    for (let i = goalIdx; ; i = prev[i]) {
      tiles.push({ x: i % GRID, y: Math.floor(i / GRID) });
      if (i === startIdx) break;
    }
    tiles.reverse();
    // Keep only the corners so the path stays a short polyline
    const corners: RoutePoint[] = [depot];
    for (let k = 1; k < tiles.length - 1; k++) {
      const a = tiles[k - 1];
      const b = tiles[k];
      const c = tiles[k + 1];
      if (b.x - a.x !== c.x - b.x || b.y - a.y !== c.y - b.y) {
        corners.push({ gx: b.x + 0.5, gy: b.y + 0.5 });
      }
    }
    corners.push(door);
    route = corners;
  }

  if (routeCache.size >= 64) routeCache.clear();
  routeCache.set(cacheKey, route);
  return route;
}

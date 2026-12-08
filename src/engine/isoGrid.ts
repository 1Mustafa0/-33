import {
  CITADEL_WALL_BOUNDS,
  COURTYARD_PAVED_TILES,
  OUTSIDE_ROAD_TILES,
  STAGE1_BLUEPRINTS,
} from '../config/architecture';
import type { WorldResourceId } from '../types/game';
import type { GeneratedWorld } from './worldGen';

export const ISO_GRID_SIZE = 48;
export const ISO_TILE_W = 64; // 2:1 isometric base width at 1.0x zoom
export const ISO_TILE_H = 32; // 2:1 isometric base height at 1.0x zoom

// 3 discrete zoom levels: overview (fits expanded 21x21 + outskirts), normal, close-up
export const ZOOM_LEVELS = [0.60, 0.88, 1.45] as const;

export const VISUAL_PALETTE = {
  sand: '#D8B676',
  sandDark: '#C3A05E',
  grass: '#6F8F3A',
  grassDark: '#57732B',
  water: '#2F7F9E',
  waterLight: '#499BB9',
  stone: '#B8AD98',
  stoneDark: '#8F8470',
  stoneLight: '#CFC6B4',
  playerBanner: '#1F5AA6',
  enemyDanger: '#B23A2E',
  goldSelect: '#E0A526',
} as const;

export type IsoTileKind =
  | 'sand'
  | 'courtyard'
  | 'rock'
  | 'mount'
  | 'forest'
  | 'fertile'
  | 'water'
  | 'road'
  | 'bridge';

export interface IsoTerrainCell {
  gx: number;
  gy: number;
  kind: IsoTileKind;
  unlocked: boolean;
  worldRes?: WorldResourceId | null;
  worldShore?: boolean;
  /** Courtyard tile that is part of a paved street / plaza */
  paved?: boolean;
}

export interface WallRingTile {
  gx: number;
  gy: number;
  kind: 'wall' | 'corner' | 'gate' | 'gate_tower';
  isGateAnchor?: boolean;
  structureId: string;
}

export const CITADEL_RING = CITADEL_WALL_BOUNDS;

/**
 * Generates the closed 1x1 perimeter ring of walls, 4 corner towers,
 * 2 taller gatehouse towers, and a 2-tile-wide double wooden gate.
 */
export function buildClosedWallRing(): WallRingTile[] {
  const tiles: WallRingTile[] = [];
  const minX: number = CITADEL_RING.minX;
  const maxX: number = CITADEL_RING.maxX;
  const minY: number = CITADEL_RING.minY;
  const maxY: number = CITADEL_RING.maxY;
  const gateX: number = CITADEL_RING.gateX;
  const gateYStart: number = CITADEL_RING.gateYStart;
  const gateYEnd: number = CITADEL_RING.gateYEnd;

  for (let gx = minX; gx <= maxX; gx++) {
    for (let gy = minY; gy <= maxY; gy++) {
      const onPerimeter = gx === minX || gx === maxX || gy === minY || gy === maxY;
      if (!onPerimeter) continue;

      const isCorner =
        (gx === minX || gx === maxX) && (gy === minY || gy === maxY);
      const isGate = gx === gateX && (gy === gateYStart || gy === gateYEnd);
      const isGateTower =
        gx === gateX && (gy === gateYStart - 1 || gy === gateYEnd + 1);

      let structureId = 'wall_south_west';
      if (isGate || isGateTower) structureId = 'gate_south';
      else if (gx === maxX && gy === minY) structureId = 'tower_sw';
      else if (gx === maxX && gy === maxY) structureId = 'tower_se';
      else if (gy === minY) structureId = 'wall_west';
      else if (gx === minX) structureId = 'wall_west';
      else if (gx === maxX) structureId = 'wall_south_east';
      else if (gy === maxY) structureId = 'wall_south_west';

      tiles.push({
        gx,
        gy,
        kind: isGate
          ? 'gate'
          : isGateTower
          ? 'gate_tower'
          : isCorner
          ? 'corner'
          : 'wall',
        isGateAnchor: gx === gateX && gy === gateYEnd,
        structureId,
      });
    }
  }

  return tiles;
}

export const DEFENSE_EMPLACEMENT_SLOTS: Record<
  'mangonel_west' | 'mangonel_east' | 'oil_gate' | 'tower_sw' | 'tower_se',
  { gx: number; gy: number; elevPx: number }
> = {
  tower_sw: { gx: 34.5, gy: 14.5, elevPx: 52 },
  tower_se: { gx: 34.5, gy: 34.5, elevPx: 52 },
  mangonel_west: { gx: 34.5, gy: 21.0, elevPx: 45 },
  mangonel_east: { gx: 34.5, gy: 28.5, elevPx: 45 },
  oil_gate: { gx: 34.42, gy: 25.0, elevPx: 50 },
};

/** Live anchor of a stage-1 building; follows the player's placement when it moves. */
export function stage1Anchor(id: string): { gx: number; gy: number } | undefined {
  const bp = STAGE1_BLUEPRINTS[id];
  return bp ? { gx: bp.anchorGx, gy: bp.anchorGy } : undefined;
}

export const STAGE1_BUILDING_LABELS: Record<string, string> = {
  ...Object.fromEntries(Object.values(STAGE1_BLUEPRINTS).map((bp) => [bp.id, bp.labelAr])),
  wall_west: 'السور الحجري المحصن',
  wall_south_west: 'السور الجنوبي الغربي',
  wall_south_east: 'السور الجنوبي الشرقي',
  tower_sw: 'برج الرماة الغربي',
  tower_se: 'برج الرماة الشرقي',
  mangonel_west: 'منجنيق الجناح الغربي',
  mangonel_east: 'منجنيق الجناح الشرقي',
  oil_gate: 'قدور الزيت المغلي',
};

export function findBlueprintAtTile(gx: number, gy: number, builtHousesCount?: number) {
  return (
    Object.values(STAGE1_BLUEPRINTS).find((bp) => {
      if (builtHousesCount !== undefined && bp.id.startsWith('house_')) {
        const idx = Number(bp.id.slice(6));
        if (!Number.isNaN(idx) && idx > builtHousesCount) return false;
      }
      return gx >= bp.minGx && gx < bp.minGx + bp.w && gy >= bp.minGy && gy < bp.minGy + bp.h;
    }) ?? null
  );
}

/**
 * Maps simulation coordinates onto the 48x48 isometric grid.
 */
export function legacyToGrid(lx: number, ly: number): { gx: number; gy: number } {
  const gx = 24 + (lx - 500) / 36;
  const gy = 24 + (ly - 340) / 30;
  return { gx, gy };
}

/**
 * Projects 2D simulation arena coordinates (Keep @ y=325, Front Gate @ x=500,y=485,
 * Enemy Siege Spawn @ y=675) cleanly onto the expanded 21x21 Isometric Castle:
 * +gx advances from Keep (24.5) through the spacious East Plaza to Gatehouse (34.3) & Siege Road (35..46),
 * while gy spans laterally across the East curtain wall (14..34, Gate centered at gy=25.0).
 */
export function simPointToIsoGrid(lx: number, ly: number): { gx: number; gy: number } {
  const forwardRatio = (ly - 325) / 160;
  const lateralTiles = (lx - 500) / 36;
  return {
    gx: 24.5 + forwardRatio * 9.8,
    gy: 25.0 + lateralTiles,
  };
}

export function isoGridToSimPoint(gx: number, gy: number): { x: number; y: number } {
  const forwardRatio = (gx - 24.5) / 9.8;
  return {
    x: 500 + (gy - 25.0) * 36,
    y: 325 + forwardRatio * 160,
  };
}

export function isInsideCitadelWalls(gx: number, gy: number): boolean {
  return (
    gx >= CITADEL_RING.minX + 0.5 &&
    gx <= CITADEL_RING.maxX - 0.15 &&
    gy >= CITADEL_RING.minY + 0.5 &&
    gy <= CITADEL_RING.maxY - 0.5
  );
}

/**
 * Assigns garrisoned archers clean spaced battlements along the expanded East & South-West curtain walls
 * so they stand atop the 38px parapet walkway rather than inside courtyard rooftops.
 */
export function getWallArcherGridPos(index: number): {
  gx: number;
  gy: number;
  onGateTower?: boolean;
} {
  const eastSlots: Array<{ gx: number; gy: number; onGateTower?: boolean }> = [
    { gx: 34.48, gy: 23.5, onGateTower: true },
    { gx: 34.48, gy: 26.5, onGateTower: true },
    { gx: 34.36, gy: 18.5 },
    { gx: 34.36, gy: 20.5 },
    { gx: 34.36, gy: 22.5 },
    { gx: 34.36, gy: 27.5 },
    { gx: 34.36, gy: 29.5 },
    { gx: 34.36, gy: 31.5 },
    { gx: 32.5, gy: 34.36 },
    { gx: 30.5, gy: 34.36 },
    { gx: 28.5, gy: 34.36 },
    { gx: 26.5, gy: 34.36 },
  ];
  if (index < eastSlots.length) {
    return eastSlots[index];
  }
  const extra = index - eastSlots.length;
  const swTiles = [33.5, 29.5, 25.5, 23.5, 21.5, 19.5, 17.5];
  return {
    gx: swTiles[extra % swTiles.length],
    gy: 34.36,
  };
}

/**
 * Standard 2:1 isometric projection:
 *   screenX = (gx - gy) * (TILE_W / 2)
 *   screenY = (gx + gy) * (TILE_H / 2)
 */
export function gridToIsoLocal(gx: number, gy: number): { x: number; y: number } {
  return {
    x: (gx - gy) * (ISO_TILE_W * 0.5),
    y: (gx + gy) * (ISO_TILE_H * 0.5),
  };
}

export function isoLocalToGrid(ix: number, iy: number): { gx: number; gy: number } {
  const halfW = ISO_TILE_W * 0.5;
  const halfH = ISO_TILE_H * 0.5;
  const gx = (ix / halfW + iy / halfH) * 0.5;
  const gy = (iy / halfH - ix / halfW) * 0.5;
  return { gx, gy };
}

export function getUnlockedBounds(_stage: 1 | 2 | 3 | 4 = 4): { min: number; max: number } {
  return { min: 0, max: ISO_GRID_SIZE - 1 };
}

/**
 * Projects a Castle (gx, gy) coordinate into World Map (dx, dy) offset around world.home.t
 * such that screen North (-screenY) matches World North (-dy) and screen East (+screenX) matches World East (+dx).
 */
export function isoGridToWorldOffset(gx: number, gy: number): { dx: number; dy: number } {
  const ux = gx - 24;
  const uy = gy - 24;
  return {
    dx: (ux - uy) / 4.2,
    dy: (ux + uy) / 4.2,
  };
}

export function worldOffsetToIsoGrid(dx: number, dy: number): { gx: number; gy: number } {
  return {
    gx: Math.round(24 + 2.1 * (dx + dy)),
    gy: Math.round(24 + 2.1 * (dy - dx)),
  };
}


// ---------------------------------------------------------------------------------------
// Natural biomes around the resource sites.
// The surrounding world is procedural, so the sites are not left to chance: each one is
// stamped with a soft-edged, noise-shaped biome so it always stands where it belongs:
//   quarry  -> foot of a mountain range with rocky foothills
//   lumber  -> inside a forest
//   farm    -> on a fertile plain
//   market  -> on a dry caravan yard beside the gate road
// ---------------------------------------------------------------------------------------
function biomeNoise(gx: number, gy: number, salt = 0): number {
  let h = Math.imul(gx * 374761 + salt * 977, 668265263) ^ Math.imul(gy * 1274127 + salt * 131, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
/** Smooth value-noise in [0,1] so biome edges are organic blobs instead of speckle. */
function smoothNoise(gx: number, gy: number, salt = 0): number {
  const x0 = Math.floor(gx / 3);
  const y0 = Math.floor(gy / 3);
  const fx = gx / 3 - x0;
  const fy = gy / 3 - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = biomeNoise(x0, y0, salt);
  const b = biomeNoise(x0 + 1, y0, salt);
  const c = biomeNoise(x0, y0 + 1, salt);
  const d = biomeNoise(x0 + 1, y0 + 1, salt);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

export function stampSiteBiome(gx: number, gy: number, kind: IsoTileKind): IsoTileKind {
  const n = smoothNoise(gx, gy, 7);
  const n2 = smoothNoise(gx + 40, gy + 17, 11);
  // Mountain range along the north-east edge (quarry at its foot)
  const mountEdge = 5 + n * 4; // ragged southern edge of the peaks
  if (gx >= 25 && gy <= mountEdge) return 'mount';
  if (gx >= 43 + n * 3 && gy <= 17 + n2 * 4) return 'mount';
  if (gx >= 25 && gy <= mountEdge + 3.2 + n2 * 2) return 'rock'; // foothills
  if (gx >= 40 + n * 2 && gy <= 21) return 'rock';
  if (Math.hypot(gx - 38.5, gy - 10.5) <= 5.2 + n * 2) return 'rock'; // quarry apron

  // Forest south-east of the gate (lumber camp inside it)
  if (Math.hypot((gx - 38) * 0.85, gy - 35.5) <= 8 + n * 3) return 'forest';
  if (gx >= 27 && gy >= 38 + n * 2) return 'forest';
  if (gx >= 44 + n * 2 && gy >= 30) return 'forest';

  // Fertile plain north-east of the gate road (farm in the middle)
  if (Math.hypot((gx - 41) * 0.8, gy - 20) <= 8.5 + n2 * 3 && kind !== 'water') return 'fertile';

  // Dry caravan yard along the gate road
  if (gx >= 36 && gx <= 42 && gy >= 26 && gy <= 29 + (n > 0.55 ? 1 : 0)) return 'sand';
  return kind;
}

/** Rectangles (inclusive) that must be flat & dry so nothing is washed away by the world generator. */
function isSiteApron(gx: number, gy: number): boolean {
  return (
    (gx >= 35 && gx <= 41 && gy >= 8 && gy <= 14) || // quarry
    (gx >= 34 && gx <= 40 && gy >= 31 && gy <= 37) || // lumber
    (gx >= 35 && gx <= 41 && gy >= 17 && gy <= 23) || // farm
    (gx >= 35 && gx <= 41 && gy >= 25 && gy <= 30) // market
  );
}

export function buildIsoTerrainMap(
  _stage: 1 | 2 | 3 | 4 = 4,
  world?: GeneratedWorld
): IsoTerrainCell[] {
  const cells: IsoTerrainCell[] = [];
  const resAnchorByKey = new Map<string, WorldResourceId>();

  if (world) {
    const hx = world.home.t.x;
    const hy = world.home.t.y;
    for (let dy = -11; dy <= 11; dy++) {
      for (let dx = -11; dx <= 11; dx++) {
        const wt = world.at(hx + dx, hy + dy);
        if (!wt || !wt.res) continue;
        const { gx, gy } = worldOffsetToIsoGrid(dx, dy);
        if (gx < 0 || gy < 0 || gx >= ISO_GRID_SIZE || gy >= ISO_GRID_SIZE) continue;
        if (
          gx >= CITADEL_RING.minX &&
          gx <= CITADEL_RING.maxX &&
          gy >= CITADEL_RING.minY &&
          gy <= CITADEL_RING.maxY
        ) {
          continue;
        }
        if (findBlueprintAtTile(gx, gy)) continue;
        resAnchorByKey.set(`${gx},${gy}`, wt.res);
      }
    }
  }

  for (let gy = 0; gy < ISO_GRID_SIZE; gy++) {
    for (let gx = 0; gx < ISO_GRID_SIZE; gx++) {
      const unlocked = true;

      let kind: IsoTileKind = 'sand';
      let worldShore = false;

      if (world) {
        const { dx, dy } = isoGridToWorldOffset(gx, gy);
        const wx = Math.round(world.home.t.x + dx);
        const wy = Math.round(world.home.t.y + dy);
        const wt = world.at(wx, wy);
        if (wt) {
          worldShore = wt.shore;
          if (!wt.land || wt.river) {
            kind = 'water';
          } else if (wt.b === 'mount') {
            kind = 'mount';
          } else if (wt.b === 'hill') {
            kind = 'rock';
          } else if (wt.b === 'forest') {
            kind = 'forest';
          } else if (wt.b === 'desert') {
            kind = 'sand';
          } else {
            kind = 'fertile';
          }
        }
      } else if (gx >= 41 && gx <= 43 && gy >= 4 && gy <= 44) {
        // Fallback (no world instance): a river along the east edge so the map is not all desert
        kind = 'water';
      }

      // Level dry flat plateau for the Citadel perimeter apron (12..36) and the resource-site aprons
      const inWallApron = gx >= 12 && gx <= 36 && gy >= 12 && gy <= 36;
      if ((inWallApron || isSiteApron(gx, gy)) && (kind === 'water' || kind === 'mount')) {
        kind = 'fertile';
      }

      // Natural biomes around the sites (mountains, forest, plain, caravan yard)
      if (!(gx >= CITADEL_RING.minX && gx <= CITADEL_RING.maxX && gy >= CITADEL_RING.minY && gy <= CITADEL_RING.maxY)) {
        kind = stampSiteBiome(gx, gy, kind);
        // keep a clean outer apron around the walls free of peaks
        if (inWallApron && kind === 'mount') kind = 'rock';
      }

      // Preserve Stage-1 required terrain pads directly beneath outskirt blueprints
      const bp = findBlueprintAtTile(gx, gy);
      if (bp && bp.zone === 'outskirts' && bp.allowedTerrain && bp.allowedTerrain.length > 0) {
        kind = bp.allowedTerrain[0];
      }

      // Center Citadel Courtyard inside closed wall ring (18..30)
      if (
        gx >= CITADEL_RING.minX &&
        gx <= CITADEL_RING.maxX &&
        gy >= CITADEL_RING.minY &&
        gy <= CITADEL_RING.maxY
      ) {
        kind = 'courtyard';
      }

      // Dirt cart tracks branching off the Gate Road to every resource site
      if (OUTSIDE_ROAD_TILES.has(`${gx},${gy}`)) {
        kind = kind === 'water' ? 'bridge' : 'road';
      }

      // Clear Dirt Caravan & Siege Road exiting the 2-tile Gate straight to the map edge (gx=30..47, gy=24..25)
      if (
        gx >= CITADEL_RING.gateX &&
        (gy === CITADEL_RING.gateYStart || gy === CITADEL_RING.gateYEnd)
      ) {
        kind = kind === 'water' ? 'bridge' : 'road';
      }

      cells.push({
        gx,
        gy,
        kind,
        unlocked,
        worldRes: resAnchorByKey.get(`${gx},${gy}`) ?? null,
        worldShore,
        paved: kind === 'courtyard' && COURTYARD_PAVED_TILES.has(`${gx},${gy}`),
      });
    }
  }

  return cells;
}

export function validateTilePlacement(
  cell: IsoTerrainCell | undefined
): { valid: boolean; reason: string } {
  if (!cell) {
    return { valid: false, reason: 'خارج حدود الخريطة' };
  }
  if (cell.kind === 'water') {
    return { valid: false, reason: 'لا يمكن البناء فوق مياه النهر أو البحر' };
  }
  if (cell.kind === 'mount') {
    return { valid: false, reason: 'لا يمكن البناء فوق قمم الجبال المرتفعة' };
  }
  if (cell.kind === 'road' || cell.kind === 'bridge') {
    return { valid: false, reason: 'طريق القوافل والحصار يجب أن يبقى مفتوحاً' };
  }
  return { valid: true, reason: 'موقع صالح للبناء' };
}

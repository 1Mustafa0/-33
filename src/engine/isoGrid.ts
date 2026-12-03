import { STAGE1_BLUEPRINTS } from '../config/architecture';

export const ISO_GRID_SIZE = 48;
export const ISO_TILE_W = 64; // 2:1 isometric base width at 1.0x zoom
export const ISO_TILE_H = 32; // 2:1 isometric base height at 1.0x zoom

// 3 discrete zoom levels: overview (fits entire 20x20 + outskirts), normal 64x32, close-up
export const ZOOM_LEVELS = [0.68, 1.0, 1.55] as const;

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
}

export interface WallRingTile {
  gx: number;
  gy: number;
  kind: 'wall' | 'corner' | 'gate' | 'gate_tower';
  isGateAnchor?: boolean;
  structureId: string;
}

export const CITADEL_RING = {
  minX: 18,
  maxX: 30,
  minY: 18,
  maxY: 30,
  gateX: 30,
  gateYStart: 24,
  gateYEnd: 25,
} as const;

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

export const STAGE1_BUILDING_ANCHORS: Record<string, { gx: number; gy: number }> = Object.fromEntries(
  Object.values(STAGE1_BLUEPRINTS).map((bp) => [bp.id, { gx: bp.anchorGx, gy: bp.anchorGy }])
);

export const STAGE1_BUILDING_LABELS: Record<string, string> = {
  ...Object.fromEntries(Object.values(STAGE1_BLUEPRINTS).map((bp) => [bp.id, bp.labelAr])),
  wall_west: 'السور الحجري المحصن',
  wall_south_west: 'السور الجنوبي الغربي',
  wall_south_east: 'السور الجنوبي الشرقي',
};

export function findBlueprintAtTile(gx: number, gy: number) {
  return (
    Object.values(STAGE1_BLUEPRINTS).find(
      (bp) => gx >= bp.minGx && gx < bp.minGx + bp.w && gy >= bp.minGy && gy < bp.minGy + bp.h
    ) ?? null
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

export function getUnlockedBounds(stage: 1 | 2 | 3 | 4 = 1): { min: number; max: number } {
  const size = stage === 1 ? 20 : stage === 2 ? 28 : stage === 3 ? 36 : 48;
  const min = Math.floor((ISO_GRID_SIZE - size) / 2);
  return { min, max: min + size - 1 };
}

export function buildIsoTerrainMap(stage: 1 | 2 | 3 | 4 = 1): IsoTerrainCell[] {
  const bounds = getUnlockedBounds(stage);
  const cells: IsoTerrainCell[] = [];

  for (let gy = 0; gy < ISO_GRID_SIZE; gy++) {
    for (let gx = 0; gx < ISO_GRID_SIZE; gx++) {
      const unlocked =
        gx >= bounds.min && gx <= bounds.max && gy >= bounds.min && gy <= bounds.max;

      let kind: IsoTileKind = 'sand';

      // Center Citadel Courtyard inside closed wall ring (18..30)
      if (
        gx >= CITADEL_RING.minX &&
        gx <= CITADEL_RING.maxX &&
        gy >= CITADEL_RING.minY &&
        gy <= CITADEL_RING.maxY
      ) {
        kind = 'courtyard';
      }

      // North Rocky Outcrop (outside North wall, gy 11..17, gx 19..29)
      if (gy >= 11 && gy <= 17 && gx >= 19 && gx <= 29) {
        kind = 'rock';
      }

      // West Small Forest (outside West wall, gx 11..17, gy 19..29)
      if (gx >= 11 && gx <= 17 && gy >= 19 && gy <= 29) {
        kind = 'forest';
      }

      // East Fertile Farms & Winding River (outside East wall)
      if (gx >= 32 && gx <= 36 && gy >= 15 && gy <= 22) {
        kind = 'fertile';
      }
      if (gx >= 37 && gx <= 39 && gy >= 4 && gy <= 44) {
        kind = 'water';
      }

      // Clear Dirt Caravan & Siege Road exiting the 2-tile Gate straight to the map edge (gx=30..47, gy=24..25)
      if (
        gx >= CITADEL_RING.gateX &&
        (gy === CITADEL_RING.gateYStart || gy === CITADEL_RING.gateYEnd)
      ) {
        kind = gx >= 37 && gx <= 39 ? 'bridge' : 'road';
      }

      cells.push({ gx, gy, kind, unlocked });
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
  if (!cell.unlocked) {
    return { valid: false, reason: 'منطقة مقفولة بالضباب · تُفتح مع ترقية القلعة' };
  }
  if (cell.kind === 'water') {
    return { valid: false, reason: 'لا يمكن البناء فوق مياه النهر' };
  }
  if (cell.kind === 'road' || cell.kind === 'bridge') {
    return { valid: false, reason: 'طريق القوافل والحصار يجب أن يبقى مفتوحاً' };
  }
  return { valid: true, reason: 'موقع صالح للبناء' };
}

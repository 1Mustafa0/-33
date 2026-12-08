import { CITADEL_WALL_BOUNDS, STAGE1_BLUEPRINTS, defaultOriginOf, isFreePlaceable } from '../config/architecture';
import type { CastleStructure } from '../types/game';
import { ISO_GRID_SIZE, validateTilePlacement, type IsoTerrainCell } from './isoGrid';

/** Free buildings keep at least this many open tiles between their footprints. */
export const PLACEMENT_STREET_GAP = 1;

export interface PlacementOrigin {
  minGx: number;
  minGy: number;
}

export interface PlacementCheck {
  ok: boolean;
  reason?: string;
}

/** Top-left origin for a footprint whose centre sits under the cursor tile. */
export function placementOriginFromCursor(id: string, gx: number, gy: number): PlacementOrigin | null {
  const bp = STAGE1_BLUEPRINTS[id];
  if (!bp) return null;
  return {
    minGx: Math.floor(gx) - Math.floor(bp.w / 2),
    minGy: Math.floor(gy) - Math.floor(bp.h / 2),
  };
}

function rectsSeparated(
  a: { minGx: number; minGy: number; w: number; h: number },
  b: { minGx: number; minGy: number; w: number; h: number },
  gap: number
): boolean {
  return (
    a.minGx >= b.minGx + b.w + gap ||
    a.minGx + a.w + gap <= b.minGx ||
    a.minGy >= b.minGy + b.h + gap ||
    a.minGy + a.h + gap <= b.minGy
  );
}

function touchesWallLine(minGx: number, minGy: number, w: number, h: number): boolean {
  const { minX, maxX, minY, maxY } = CITADEL_WALL_BOUNDS;
  for (let x = minGx; x < minGx + w; x++) {
    for (let y = minGy; y < minGy + h; y++) {
      const onVerticalLine = (x === minX || x === maxX) && y >= minY && y <= maxY;
      const onHorizontalLine = (y === minY || y === maxY) && x >= minX && x <= maxX;
      if (onVerticalLine || onHorizontalLine) return true;
    }
  }
  return false;
}

/**
 * Decides whether a free-placeable building may stand at the given origin.
 * Fixed buildings (keep, houses, storage, well) always reserve their authored
 * footprint; placed free buildings reserve theirs only once they are built.
 */
export function checkFreePlacement(
  structures: CastleStructure[],
  placements: Record<string, { gx: number; gy: number }> | undefined,
  id: string,
  origin: PlacementOrigin
): PlacementCheck {
  const bp = STAGE1_BLUEPRINTS[id];
  if (!bp || !isFreePlaceable(id)) return { ok: false, reason: 'هذا المبنى لا يُوضع يدويا.' };

  const { minGx, minGy } = origin;
  const { w, h } = bp;
  if (minGx < 0 || minGy < 0 || minGx + w > ISO_GRID_SIZE || minGy + h > ISO_GRID_SIZE) {
    return { ok: false, reason: 'المكان خارج حدود الأرض.' };
  }
  if (touchesWallLine(minGx, minGy, w, h)) {
    return { ok: false, reason: 'لا يمكن البناء فوق خط السور.' };
  }

  const builtById = new Map(structures.map((s) => [s.id, s.built]));
  const target = { minGx, minGy, w, h };
  for (const other of Object.values(STAGE1_BLUEPRINTS)) {
    if (other.id === id) continue;
    let rect: { minGx: number; minGy: number } | null;
    if (isFreePlaceable(other.id)) {
      if (!builtById.get(other.id)) continue;
      const p = placements?.[other.id];
      rect = p ? { minGx: p.gx, minGy: p.gy } : defaultOriginOf(other.id);
    } else {
      rect = defaultOriginOf(other.id);
    }
    if (!rect) continue;
    const occupied = { minGx: rect.minGx, minGy: rect.minGy, w: other.w, h: other.h };
    if (!rectsSeparated(target, occupied, PLACEMENT_STREET_GAP)) {
      return { ok: false, reason: 'المكان مشغول أو لا يترك ممرًا كافيًا بين المباني.' };
    }
  }

  return { ok: true };
}

/** Terrain check for a whole footprint, using the same rules as single-tile building. */
const TERRAIN_LABEL_AR: Record<string, string> = {
  sand: 'الرمال',
  rock: 'الصخور',
  mount: 'الجبال',
  forest: 'الغابات',
  fertile: 'الأرض الخصبة',
  courtyard: 'ساحة القلعة',
};

/**
 * Terrain check for a whole footprint. Buildings tied to a resource ground
 * (quarry on rock or mountain, lumber on forest, farm on fertile land, market
 * on sand) only stand on that ground. Buildings that list the castle courtyard
 * keep the general rule: any open land, with water, roads and high peaks refused.
 */
export function footprintTerrainCheck(
  lookup: ReadonlyMap<string, IsoTerrainCell>,
  id: string,
  origin: { minGx: number; minGy: number }
): { valid: boolean; reason: string } {
  const bp = STAGE1_BLUEPRINTS[id];
  if (!bp) return { valid: false, reason: 'مبنى غير معروف' };
  const requiredGround =
    bp.allowedTerrain && !bp.allowedTerrain.includes('courtyard') ? bp.allowedTerrain : null;
  for (let x = origin.minGx; x < origin.minGx + bp.w; x++) {
    for (let y = origin.minGy; y < origin.minGy + bp.h; y++) {
      const cell = lookup.get(`${x},${y}`);
      if (requiredGround) {
        if (!cell) return { valid: false, reason: 'خارج حدود الخريطة' };
        if (!requiredGround.includes(cell.kind as never)) {
          const names = requiredGround.map((k) => TERRAIN_LABEL_AR[k] ?? k).join(' أو ');
          return { valid: false, reason: `${bp.labelAr} يُبنى فقط على ${names}.` };
        }
        continue;
      }
      const v = validateTilePlacement(cell);
      if (!v.valid) return v;
    }
  }
  return { valid: true, reason: '' };
}


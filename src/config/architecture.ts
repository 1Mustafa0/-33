export type ElevationTier =
  | 'ground'
  | 'civilian'
  | 'workshop'
  | 'wall'
  | 'corner_tower'
  | 'gate_tower'
  | 'keep';

/**
 * Canonical 2:1 dimetric isometric & Stronghold Crusader ("صلاح الدين الأيوبي")
 * architectural engineering constants.
 *
 * - Base Tile: 64×32 px at 1.0x zoom (exact 2:1 dimetric angle arctan(0.5) ≈ 26.565°,
 *   harmonic 2× integer scale of the classic 30×16 Stronghold Crusader engine).
 * - Linear Scale: 1 tile edge = 4.0 meters (16 m² footprint per tile).
 * - Vertical Scale: 17 px human figure (1.75 m) ≈ 9.71 px/m.
 */
export const CASTLE_ENGINEERING = {
  tileWidthPx: 64,
  tileHeightPx: 32,
  metersPerTile: 4.0,
  humanHeightPx: 17,
  humanHeightMeters: 1.75,
  pxPerMeter: 17 / 1.75,
  minAlleyClearanceTiles: 1,

  elevationsPx: {
    foundationPlinth: 5,
    civilianDoor: 13,
    civilianEaves: 18,
    civilianRoofPeak: 30,
    workshopDoor: 14,
    workshopEaves: 21,
    workshopRoofPeak: 35,
    curtainWallDeck: 38,
    curtainWallMerlon: 46,
    cornerTowerDeck: 52,
    cornerTowerMerlon: 60,
    gatehouseDeck: 50,
    gateArchOpening: 29,
    gateTowerDeck: 62,
    gateTowerMerlon: 70,
    gateBannerApex: 88,
    keepPlinth: 8,
    keepBastionDeck: 48,
    keepDonjonWall: 84,
    keepTurretRoofApex: 98,
    keepSpireApex: 112,
    keepBannerApex: 140,
  },
} as const;

export interface BuildingBlueprint {
  id: string;
  labelAr: string;
  zone: 'courtyard' | 'outskirts' | 'perimeter';
  tier: ElevationTier;
  /** Integer NW/top-left origin tile index on the 48×48 grid */
  minGx: number;
  minGy: number;
  /** Width along +gx axis (tiles) */
  w: number;
  /** Depth along +gy axis (tiles) */
  h: number;
  /** Architectural height at highest structural point (px at 1.0x zoom) */
  heightPx: number;
  /** Center anchor used by renderer & hit-testing */
  anchorGx: number;
  anchorGy: number;
  /** Required underlying terrain kinds for placement */
  allowedTerrain?: Array<'courtyard' | 'sand' | 'rock' | 'forest' | 'fertile'>;
}

function makeBlueprint(
  spec: Omit<BuildingBlueprint, 'anchorGx' | 'anchorGy'>
): BuildingBlueprint {
  return {
    ...spec,
    anchorGx: spec.minGx + spec.w * 0.5,
    anchorGy: spec.minGy + spec.h * 0.5,
  };
}

/**
 * Stage 1 Discrete Grid Footprints — every structure snaps strictly to integer
 * tile coordinates with ≥1-tile walkable streets/lanes separating footprints.
 */
export const STAGE1_BLUEPRINTS: Record<string, BuildingBlueprint> = {
  keep_main: makeBlueprint({
    id: 'keep_main',
    labelAr: 'القصبة الملكية',
    zone: 'courtyard',
    tier: 'keep',
    minGx: 23,
    minGy: 23,
    w: 3,
    h: 3,
    heightPx: CASTLE_ENGINEERING.elevationsPx.keepBannerApex,
    allowedTerrain: ['courtyard'],
  }),
  barracks_1: makeBlueprint({
    id: 'barracks_1',
    labelAr: 'ثكنات الجند',
    zone: 'courtyard',
    tier: 'workshop',
    minGx: 19,
    minGy: 20,
    w: 3,
    h: 3,
    heightPx: CASTLE_ENGINEERING.elevationsPx.workshopRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  forge_1: makeBlueprint({
    id: 'forge_1',
    labelAr: 'المسبك والحدادة',
    zone: 'courtyard',
    tier: 'workshop',
    minGx: 19,
    minGy: 26,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.workshopRoofPeak + 4,
    allowedTerrain: ['courtyard'],
  }),
  storage_yard: makeBlueprint({
    id: 'storage_yard',
    labelAr: 'مخزن الموارد والحجر',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 22,
    minGy: 27,
    w: 3,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak - 4,
    allowedTerrain: ['courtyard'],
  }),
  village_well: makeBlueprint({
    id: 'village_well',
    labelAr: 'بئر الساحة وحوض السقيا',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 27,
    minGy: 26,
    w: 1,
    h: 1,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak - 2,
    allowedTerrain: ['courtyard'],
  }),
  house_north: makeBlueprint({
    id: 'house_north',
    labelAr: 'بيوت الرعية',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 26,
    minGy: 19,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_mid: makeBlueprint({
    id: 'house_mid',
    labelAr: 'بيوت الرعية',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 27,
    minGy: 22,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_south: makeBlueprint({
    id: 'house_south',
    labelAr: 'بيوت الرعية',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 27,
    minGy: 27,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  quarry_1: makeBlueprint({
    id: 'quarry_1',
    labelAr: 'محجر الصخور',
    zone: 'outskirts',
    tier: 'workshop',
    minGx: 23,
    minGy: 14,
    w: 3,
    h: 3,
    heightPx: CASTLE_ENGINEERING.elevationsPx.workshopRoofPeak + 8,
    allowedTerrain: ['rock'],
  }),
  lumber_1: makeBlueprint({
    id: 'lumber_1',
    labelAr: 'معسكر الأخشاب',
    zone: 'outskirts',
    tier: 'civilian',
    minGx: 14,
    minGy: 23,
    w: 3,
    h: 3,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['forest'],
  }),
  farm_1: makeBlueprint({
    id: 'farm_1',
    labelAr: 'الحقول والمخازن',
    zone: 'outskirts',
    tier: 'civilian',
    minGx: 32,
    minGy: 19,
    w: 2,
    h: 3,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['fertile'],
  }),
  market_1: makeBlueprint({
    id: 'market_1',
    labelAr: 'سوق القوافل',
    zone: 'outskirts',
    tier: 'civilian',
    minGx: 23,
    minGy: 32,
    w: 3,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak - 2,
    allowedTerrain: ['sand'],
  }),
  gate_south: makeBlueprint({
    id: 'gate_south',
    labelAr: 'البوابة الرئيسية المحصنة',
    zone: 'perimeter',
    tier: 'gate_tower',
    minGx: 30,
    minGy: 24,
    w: 1,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.gateBannerApex,
  }),
};

/**
 * Courtyard wall stairways bridging ground floor (0px) to curtain-wall parapet (38px),
 * placed flush against rear north & west interior walls so both remain clearly visible.
 */
export const COURTYARD_WALL_STAIRS: Array<{
  gx: number;
  gy: number;
  axis: 'north_wall' | 'west_wall';
}> = [
  { gx: 23.0, gy: 19.24, axis: 'north_wall' },
  { gx: 19.24, gy: 24.1, axis: 'west_wall' },
];

export const TIER_LABELS_AR: Record<ElevationTier, string> = {
  ground: 'أرضية ممهّدة',
  civilian: 'فئة مدنية (تحت مستوى السور)',
  workshop: 'منشأة حرفية وعسكرية',
  wall: 'سور حجري محصن',
  corner_tower: 'برج زاوية دفاعي',
  gate_tower: 'بوابة محصنة ببرجين',
  keep: 'القصبة الحاكمة (أعلى ارتكاز)',
};

export function getBlueprintElevationMeters(heightPx: number): number {
  return Number((heightPx / CASTLE_ENGINEERING.pxPerMeter).toFixed(1));
}

export function getStructureBlueprintInfo(structureId: string): {
  footprintText: string;
  areaSqM: number;
  heightMeters: number;
  tierLabel: string;
} | null {
  const bp = STAGE1_BLUEPRINTS[structureId];
  if (bp) {
    return {
      footprintText: `${bp.w}×${bp.h} مربعات`,
      areaSqM: Math.round(bp.w * bp.h * CASTLE_ENGINEERING.metersPerTile * CASTLE_ENGINEERING.metersPerTile),
      heightMeters: getBlueprintElevationMeters(bp.heightPx),
      tierLabel: TIER_LABELS_AR[bp.tier],
    };
  }
  if (structureId.startsWith('wall_')) {
    return {
      footprintText: '1×1 مربع / قطعة سور',
      areaSqM: 16,
      heightMeters: getBlueprintElevationMeters(CASTLE_ENGINEERING.elevationsPx.curtainWallMerlon),
      tierLabel: TIER_LABELS_AR.wall,
    };
  }
  if (structureId.startsWith('tower_')) {
    return {
      footprintText: '1×1 برج ركني',
      areaSqM: 16,
      heightMeters: getBlueprintElevationMeters(CASTLE_ENGINEERING.elevationsPx.cornerTowerMerlon),
      tierLabel: TIER_LABELS_AR.corner_tower,
    };
  }
  return null;
}

export function getBlueprintTiles(bp: BuildingBlueprint): Array<{ gx: number; gy: number }> {
  const cells: Array<{ gx: number; gy: number }> = [];
  for (let gx = bp.minGx; gx < bp.minGx + bp.w; gx++) {
    for (let gy = bp.minGy; gy < bp.minGy + bp.h; gy++) {
      cells.push({ gx, gy });
    }
  }
  return cells;
}

export function blueprintsOverlap(a: BuildingBlueprint, b: BuildingBlueprint): boolean {
  const aMaxX = a.minGx + a.w - 1;
  const aMaxY = a.minGy + a.h - 1;
  const bMaxX = b.minGx + b.w - 1;
  const bMaxY = b.minGy + b.h - 1;
  return !(aMaxX < b.minGx || bMaxX < a.minGx || aMaxY < b.minGy || bMaxY < a.minGy);
}

/**
 * Validates architectural integrity across all Stage 1 blueprints:
 * zero overlapping footprints, full containment inside unlocked bounds,
 * matching terrain types, and strict vertical height hierarchy.
 */
export function validateEngineeringBlueprints(
  terrainLookup: Map<string, { kind: string; unlocked: boolean }>
): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const entries = Object.values(STAGE1_BLUEPRINTS);

  for (let i = 0; i < entries.length; i++) {
    const a = entries[i];
    for (let j = i + 1; j < entries.length; j++) {
      const b = entries[j];
      if (blueprintsOverlap(a, b)) {
        errors.push(`تداخل هندسي بين ${a.id} و ${b.id}`);
      }
    }

    for (const tile of getBlueprintTiles(a)) {
      const cell = terrainLookup.get(`${tile.gx},${tile.gy}`);
      if (!cell) {
        errors.push(`${a.id} خارج الشبكة عند (${tile.gx},${tile.gy})`);
        continue;
      }
      if (!cell.unlocked) {
        errors.push(`${a.id} يقع داخل الضباب المقفول عند (${tile.gx},${tile.gy})`);
      }
      if (a.allowedTerrain && !a.allowedTerrain.includes(cell.kind as never)) {
        errors.push(`${a.id} على تضاريس غير مناسبة (${cell.kind}) عند (${tile.gx},${tile.gy})`);
      }
      if (a.zone === 'courtyard') {
        if (tile.gx < 19 || tile.gx > 29 || tile.gy < 19 || tile.gy > 29) {
          errors.push(`${a.id} خارج الساحة الداخلية عند (${tile.gx},${tile.gy})`);
        }
      }
    }
  }

  const e = CASTLE_ENGINEERING.elevationsPx;
  if (
    !(
      CASTLE_ENGINEERING.humanHeightPx < e.civilianRoofPeak &&
      e.civilianRoofPeak < e.workshopRoofPeak &&
      e.workshopRoofPeak < e.curtainWallDeck &&
      e.curtainWallMerlon < e.cornerTowerDeck &&
      e.cornerTowerMerlon < e.gateTowerDeck &&
      e.gateBannerApex < e.keepBannerApex
    )
  ) {
    errors.push('اختلال تسلسل الارتفاعات الهندسية للقلعة');
  }

  return { ok: errors.length === 0, errors };
}

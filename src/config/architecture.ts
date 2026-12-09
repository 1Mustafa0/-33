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
  allowedTerrain?: Array<'courtyard' | 'sand' | 'rock' | 'mount' | 'forest' | 'fertile'>;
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

export const CITADEL_WALL_BOUNDS = {
  minX: 14,
  maxX: 34,
  minY: 14,
  maxY: 34,
  gateX: 34,
  gateYStart: 24,
  gateYEnd: 25,
} as const;

export const RESIDENTIAL_HOUSE_IDS = [
  'house_1',
  'house_2',
  'house_3',
  'house_4',
  'house_5',
  'house_6',
  'house_7',
  'house_8',
  'house_9',
  'house_10',
  'house_11',
  'house_12',
  'house_13',
  'house_14',
] as const;

export type ResidentialHouseId = (typeof RESIDENTIAL_HOUSE_IDS)[number];

/**
 * Stage 1 Discrete Grid Footprints — every structure snaps strictly to integer
 * tile coordinates with >=1-tile walkable streets/lanes separating footprints
 * inside the expanded 19x19 courtyard (gx, gy in [15..33]).
 */
export const STAGE1_BLUEPRINTS: Record<string, BuildingBlueprint> = {
  keep_main: makeBlueprint({
    id: 'keep_main',
    labelAr: 'القصبة الملكية (مقر العائلة الحاكمة)',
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
    minGx: 28,
    minGy: 19,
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
    minGx: 27,
    minGy: 29,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.workshopRoofPeak + 4,
    allowedTerrain: ['courtyard'],
  }),
  civic_mill: makeBlueprint({
    id: 'civic_mill',
    labelAr: 'مطحنة الدقيق',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 26,
    minGy: 15,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  civic_bakery: makeBlueprint({
    id: 'civic_bakery',
    labelAr: 'المخبز',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 26,
    minGy: 17,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  civic_orchard: makeBlueprint({
    id: 'civic_orchard',
    labelAr: 'بستان التفاح',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 28,
    minGy: 15,
    w: 2,
    h: 3,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  civic_church: makeBlueprint({
    id: 'civic_church',
    labelAr: 'الكنيسة',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 30,
    minGy: 15,
    w: 3,
    h: 3,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak + 6,
    allowedTerrain: ['courtyard'],
  }),
  civic_dairy: makeBlueprint({
    id: 'civic_dairy',
    labelAr: 'مزرعة الألبان',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 29,
    minGy: 31,
    w: 3,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  civic_brewery: makeBlueprint({
    id: 'civic_brewery',
    labelAr: 'مصنع الشراب',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 32,
    minGy: 30,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  civic_inn: makeBlueprint({
    id: 'civic_inn',
    labelAr: 'الحانة',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 21,
    minGy: 29,
    w: 3,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  civic_mercenary_camp: makeBlueprint({
    id: 'civic_mercenary_camp',
    labelAr: 'معسكر المرتزقة',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 31,
    minGy: 19,
    w: 3,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  civic_fletcher: makeBlueprint({
    id: 'civic_fletcher',
    labelAr: 'صانع الأقواس والسهام',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 21,
    minGy: 31,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  civic_poleturner: makeBlueprint({
    id: 'civic_poleturner',
    labelAr: 'صانع الرماح',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 26,
    minGy: 31,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  storage_yard: makeBlueprint({
    id: 'storage_yard',
    labelAr: 'مخزن الموارد والأدوات',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 30,
    minGy: 28,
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
    minGy: 27,
    w: 1,
    h: 1,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak - 2,
    allowedTerrain: ['courtyard'],
  }),
  // 14 Residential Commoner House Plots (2x2 each, 6 citizens per house).
  // Numbering == growth order. The residential quarter lies in the quiet west half of the
  // courtyard, away from the gate/industry: first the houses fronting the West Street
  // (1-4), then the next blocks outward (5-14), always joined by 1-tile lanes.
  house_1: makeBlueprint({
    id: 'house_1',
    labelAr: 'بيت الرعية #1',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 18,
    minGy: 22,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_2: makeBlueprint({
    id: 'house_2',
    labelAr: 'بيت الرعية #2',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 18,
    minGy: 26,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_3: makeBlueprint({
    id: 'house_3',
    labelAr: 'بيت الرعية #3',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 15,
    minGy: 22,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_4: makeBlueprint({
    id: 'house_4',
    labelAr: 'بيت الرعية #4',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 15,
    minGy: 26,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_5: makeBlueprint({
    id: 'house_5',
    labelAr: 'بيت الرعية #5',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 18,
    minGy: 19,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_6: makeBlueprint({
    id: 'house_6',
    labelAr: 'بيت الرعية #6',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 18,
    minGy: 29,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_7: makeBlueprint({
    id: 'house_7',
    labelAr: 'بيت الرعية #7',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 15,
    minGy: 19,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_8: makeBlueprint({
    id: 'house_8',
    labelAr: 'بيت الرعية #8',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 15,
    minGy: 29,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_9: makeBlueprint({
    id: 'house_9',
    labelAr: 'بيت الرعية #9',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 21,
    minGy: 19,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_10: makeBlueprint({
    id: 'house_10',
    labelAr: 'بيت الرعية #10',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 18,
    minGy: 16,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_11: makeBlueprint({
    id: 'house_11',
    labelAr: 'بيت الرعية #11',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 18,
    minGy: 32,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_12: makeBlueprint({
    id: 'house_12',
    labelAr: 'بيت الرعية #12',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 15,
    minGy: 16,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_13: makeBlueprint({
    id: 'house_13',
    labelAr: 'بيت الرعية #13',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 15,
    minGy: 32,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  house_14: makeBlueprint({
    id: 'house_14',
    labelAr: 'بيت الرعية #14',
    zone: 'courtyard',
    tier: 'civilian',
    minGx: 21,
    minGy: 16,
    w: 2,
    h: 2,
    heightPx: CASTLE_ENGINEERING.elevationsPx.civilianRoofPeak,
    allowedTerrain: ['courtyard'],
  }),
  // Relocated Outskirts (outside 14..34 expanded perimeter ring)
  quarry_1: makeBlueprint({
    id: 'quarry_1',
    labelAr: 'محجر الصخور',
    zone: 'outskirts',
    tier: 'workshop',
    minGx: 37,
    minGy: 9,
    w: 3,
    h: 3,
    heightPx: CASTLE_ENGINEERING.elevationsPx.workshopRoofPeak + 8,
    allowedTerrain: ['rock', 'mount'],
  }),
  lumber_1: makeBlueprint({
    id: 'lumber_1',
    labelAr: 'معسكر الأخشاب',
    zone: 'outskirts',
    tier: 'civilian',
    minGx: 36,
    minGy: 33,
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
    minGx: 38,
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
    minGx: 37,
    minGy: 27,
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
    minGx: 34,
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
  { gx: 24.5, gy: 15.24, axis: 'north_wall' },
  { gx: 15.24, gy: 25.0, axis: 'west_wall' },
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

/** Buildings the player can place by hand anywhere on the open ground. */
export const FREE_PLACEABLE_IDS: readonly string[] = [
  'farm_1',
  'lumber_1',
  'quarry_1',
  'barracks_1',
  'forge_1',
  'market_1',
];

export function isFreePlaceable(id: string): boolean {
  return FREE_PLACEABLE_IDS.includes(id);
}

/** Origins as authored, before any player placement is applied. */
const DEFAULT_ORIGINS: Record<string, { minGx: number; minGy: number }> = Object.fromEntries(
  Object.values(STAGE1_BLUEPRINTS).map((bp) => [bp.id, { minGx: bp.minGx, minGy: bp.minGy }])
);

export function defaultOriginOf(id: string): { minGx: number; minGy: number } | null {
  return DEFAULT_ORIGINS[id] ?? null;
}

/** Anchor as authored (the centre of the footprint at its default origin). */
export function defaultAnchorOf(id: string): { gx: number; gy: number } | null {
  const o = DEFAULT_ORIGINS[id];
  const bp = STAGE1_BLUEPRINTS[id];
  if (!o || !bp) return null;
  return { gx: o.minGx + bp.w * 0.5, gy: o.minGy + bp.h * 0.5 };
}

/**
 * Moves the free-placeable blueprints to the origins the player chose. Unplaced
 * ones keep their authored origin (they are not drawn until placed).
 * Idempotent: safe to call every frame.
 */
export function applyPlacedOrigins(placements: Record<string, { gx: number; gy: number }> | undefined): void {
  for (const id of FREE_PLACEABLE_IDS) {
    const bp = STAGE1_BLUEPRINTS[id];
    const def = DEFAULT_ORIGINS[id];
    if (!bp || !def) continue;
    const p = placements?.[id];
    bp.minGx = p ? p.gx : def.minGx;
    bp.minGy = p ? p.gy : def.minGy;
    bp.anchorGx = bp.minGx + bp.w * 0.5;
    bp.anchorGy = bp.minGy + bp.h * 0.5;
  }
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
  if (structureId.startsWith('mangonel_')) {
    return {
      footprintText: '1×1 منصة حصار علوية',
      areaSqM: 16,
      heightMeters: getBlueprintElevationMeters(CASTLE_ENGINEERING.elevationsPx.cornerTowerMerlon + 4),
      tierLabel: 'منجنيق ثقيل أعلى السور',
    };
  }
  if (structureId === 'oil_gate') {
    return {
      footprintText: '1×1 أعلى جسر البوابة',
      areaSqM: 16,
      heightMeters: getBlueprintElevationMeters(CASTLE_ENGINEERING.elevationsPx.gatehouseDeck + 12),
      tierLabel: 'فخ دفاعي حراري فوق المدخل',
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
        errors.push(`${a.id} خارج النطاق المتاح عند (${tile.gx},${tile.gy})`);
      }
      if (a.allowedTerrain && !a.allowedTerrain.includes(cell.kind as never)) {
        errors.push(`${a.id} على تضاريس غير مناسبة (${cell.kind}) عند (${tile.gx},${tile.gy})`);
      }
      if (a.zone === 'courtyard') {
        if (
          tile.gx < CITADEL_WALL_BOUNDS.minX + 1 ||
          tile.gx > CITADEL_WALL_BOUNDS.maxX - 1 ||
          tile.gy < CITADEL_WALL_BOUNDS.minY + 1 ||
          tile.gy > CITADEL_WALL_BOUNDS.maxY - 1
        ) {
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


// ---------------------------------------------------------------------------------------
// Road network
// ---------------------------------------------------------------------------------------
const tileKey = (gx: number, gy: number) => `${gx},${gy}`;
function rectTiles(minGx: number, maxGx: number, minGy: number, maxGy: number, out: Set<string>) {
  for (let gx = minGx; gx <= maxGx; gx++) for (let gy = minGy; gy <= maxGy; gy++) out.add(tileKey(gx, gy));
}

/**
 * Paved streets inside the walls.
 *  - Royal Avenue: gate (34) -> plaza, 2 tiles wide (gy 24..25)
 *  - Keep Plaza: 2-tile apron around the Keep (gx/gy 21..27)
 *  - North / South / West streets leave the plaza towards the wall stairs and the housing blocks
 *  - Service lanes: barracks parade (28..31 x 22..23), storage lane (gx 29), housing lanes (gx 17 & 20)
 */
export const COURTYARD_PAVED_TILES: ReadonlySet<string> = (() => {
  const t = new Set<string>();
  rectTiles(26, 33, 24, 25, t); // Royal Avenue
  rectTiles(21, 27, 21, 27, t); // Keep Plaza (keep tiles removed below)
  rectTiles(24, 25, 15, 20, t); // North street
  rectTiles(24, 25, 28, 33, t); // South street
  rectTiles(15, 20, 24, 25, t); // West street
  rectTiles(28, 31, 22, 23, t); // Barracks parade ground
  rectTiles(29, 29, 26, 30, t); // Storage / forge service lane
  rectTiles(17, 17, 16, 23, t); // NW housing lane
  rectTiles(17, 17, 26, 33, t); // SW housing lane
  rectTiles(20, 20, 16, 23, t); // inner housing lane
  for (const bp of Object.values(STAGE1_BLUEPRINTS)) {
    for (let gx = bp.minGx; gx < bp.minGx + bp.w; gx++) {
      for (let gy = bp.minGy; gy < bp.minGy + bp.h; gy++) t.delete(tileKey(gx, gy));
    }
  }
  return t;
})();

/** Dirt cart tracks outside the walls that branch off the Gate Road (gy 24..25, east of the gate). */
export const OUTSIDE_ROAD_TILES: ReadonlySet<string> = (() => {
  const t = new Set<string>();
  rectTiles(35, 35, 10, 23, t); // north track beside the wall
  rectTiles(35, 35, 26, 35, t); // south track beside the wall
  rectTiles(35, 38, 12, 12, t); // quarry spur
  rectTiles(35, 38, 22, 22, t); // farm spur
  rectTiles(35, 39, 26, 26, t); // market spur
  rectTiles(35, 37, 32, 32, t); // lumber spur
  return t;
})();

export function isCourtyardPaved(gx: number, gy: number): boolean {
  return COURTYARD_PAVED_TILES.has(tileKey(gx, gy));
}

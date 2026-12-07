import assert from 'node:assert/strict';
import { COURTYARD_PAVED_TILES, OUTSIDE_ROAD_TILES, STAGE1_BLUEPRINTS as ROAD_CHECK_BPS } from '../src/config/architecture';
import {
  CASTLE_ENGINEERING,
  COURTYARD_WALL_STAIRS,
  STAGE1_BLUEPRINTS,
  getBlueprintTiles,
  getStructureBlueprintInfo,
  validateEngineeringBlueprints,
} from '../src/config/architecture';
import {
  buildClosedWallRing,
  buildIsoTerrainMap,
  CITADEL_RING,
  DEFENSE_EMPLACEMENT_SLOTS,
  findBlueprintAtTile,
  getWallArcherGridPos,
  simPointToIsoGrid,
} from '../src/engine/isoGrid';
import { createInitialGameState } from '../src/engine/simulation';
import {
  FARM_PATH_TO_STORAGE,
  FORGE_TO_FURNACE_PATH,
  LUMBER_PATH_TO_STORAGE,
  MARKET_PATH_TO_PLAZA,
  QUARRY_PATH_OUT,
  samplePolyline,
  type GridPoint,
} from '../src/engine/logistics';

// 1. Validate canonical 2:1 Stronghold Crusader tile scale
assert.equal(CASTLE_ENGINEERING.tileWidthPx, 64);
assert.equal(CASTLE_ENGINEERING.tileHeightPx, 32);
assert.equal(
  CASTLE_ENGINEERING.tileWidthPx / CASTLE_ENGINEERING.tileHeightPx,
  2,
  'Dimetric tile must uphold strict 2:1 horizontal-to-vertical proportion'
);

// 2. Validate blueprint footprint isolation, terrain matching, and elevation hierarchy
const terrainCells = buildIsoTerrainMap(1);
const terrainLookup = new Map(terrainCells.map((c) => [`${c.gx},${c.gy}`, c]));
const validation = validateEngineeringBlueprints(terrainLookup);
assert.equal(validation.ok, true, `Blueprint validation errors: ${validation.errors.join(' | ')}`);

// Verify tile lookup works cleanly across multi-tile footprints
const keepCenterLookup = findBlueprintAtTile(24, 24);
assert.equal(keepCenterLookup?.id, 'keep_main');
const plazaIntersectionLookup = findBlueprintAtTile(26, 26);
assert.equal(plazaIntersectionLookup, null, 'Plaza intersection (26,26) must remain open street');

// 3. Validate stairs sit strictly inside open courtyard perimeter lanes
for (const stair of COURTYARD_WALL_STAIRS) {
  const gxFloor = Math.floor(stair.gx);
  const gyFloor = Math.floor(stair.gy);
  assert.equal(findBlueprintAtTile(gxFloor, gyFloor), null, 'Wall stair overlaps building tile');
  const cell = terrainLookup.get(`${gxFloor},${gyFloor}`);
  assert.equal(cell?.kind, 'courtyard');
}

// 4. Validate all logistics carrier polylines never clip solid curtain walls or non-target buildings
const wallRing = buildClosedWallRing();
const solidWallTiles = new Set(
  wallRing.filter((w) => w.kind !== 'gate').map((w) => `${w.gx},${w.gy}`)
);

function assertCleanLogisticsRoute(
  name: string,
  pts: GridPoint[],
  allowedEndpointIds: Set<string>
) {
  for (let i = 0; i <= 120; i++) {
    const t = i / 120;
    const p = samplePolyline(pts, t);
    const tx = Math.floor(p.gx);
    const ty = Math.floor(p.gy);
    assert.equal(
      solidWallTiles.has(`${tx},${ty}`),
      false,
      `${name} clipped solid wall/tower tile (${tx},${ty}) at t=${t.toFixed(2)}`
    );
    const bp = findBlueprintAtTile(tx, ty);
    if (bp && !allowedEndpointIds.has(bp.id) && bp.id !== 'gate_south') {
      assert.fail(`${name} intruded into building footprint ${bp.id} at (${tx},${ty})`);
    }
  }
}

assertCleanLogisticsRoute('QUARRY_PATH_OUT', QUARRY_PATH_OUT, new Set(['quarry_1', 'storage_yard']));
assertCleanLogisticsRoute('FARM_PATH_TO_STORAGE', FARM_PATH_TO_STORAGE, new Set(['farm_1', 'storage_yard']));
assertCleanLogisticsRoute('LUMBER_PATH_TO_STORAGE', LUMBER_PATH_TO_STORAGE, new Set(['lumber_1', 'storage_yard']));
assertCleanLogisticsRoute('MARKET_PATH_TO_PLAZA', MARKET_PATH_TO_PLAZA, new Set(['market_1', 'keep_main']));
assertCleanLogisticsRoute('FORGE_TO_FURNACE_PATH', FORGE_TO_FURNACE_PATH, new Set(['forge_1', 'storage_yard']));

// 5. Verify architectural readout metadata matches blueprint engineering metrics
const keepInfo = getStructureBlueprintInfo('keep_main');
assert.ok(keepInfo);
assert.equal(keepInfo.footprintText, '3×3 مربعات');
assert.equal(keepInfo.areaSqM, 144);
assert.equal(keepInfo.heightMeters, 14.4);
assert.equal(getBlueprintTiles(STAGE1_BLUEPRINTS.keep_main).length, 9);

// 6. Verify combat units stand strictly on open streets or wall battlements (never inside roofs)
const initialGame = createInitialGameState('normal');
let aIdx = 0;
for (const u of initialGame.units) {
  if (u.unitClass === 'archer') {
    const perch = getWallArcherGridPos(aIdx++);
    const tx = Math.floor(perch.gx);
    const ty = Math.floor(perch.gy);
    assert.ok(
      tx === CITADEL_RING.maxX || ty === CITADEL_RING.maxY,
      `Archer perch (${perch.gx},${perch.gy}) must sit atop perimeter curtain wall`
    );
  } else {
    const pos = simPointToIsoGrid(u.x, u.y);
    const tx = Math.floor(pos.gx);
    const ty = Math.floor(pos.gy);
    const hitBp = findBlueprintAtTile(tx, ty);
    assert.equal(
      hitBp,
      null,
      `Unit ${u.unitClass} (${pos.gx.toFixed(2)},${pos.gy.toFixed(2)}) overlaps building ${hitBp?.id}`
    );
  }
}

// 7. Verify 2D corner towers, elevated wall emplacements & Keep-level territory expansion
assert.ok(wallRing.some((w) => w.kind === 'corner' && w.structureId === 'tower_sw'));
assert.ok(wallRing.some((w) => w.kind === 'corner' && w.structureId === 'tower_se'));
assert.ok(DEFENSE_EMPLACEMENT_SLOTS.mangonel_west && DEFENSE_EMPLACEMENT_SLOTS.mangonel_east);
assert.ok(DEFENSE_EMPLACEMENT_SLOTS.oil_gate);
assert.ok(getStructureBlueprintInfo('mangonel_west'));
assert.ok(getStructureBlueprintInfo('oil_gate'));
assert.equal(terrainCells.length, 48 * 48);
assert.equal(terrainCells.every((c) => c.unlocked), true, 'All castle terrain tiles must be visible without fog locking');
assert.equal(CITADEL_RING.minX, 14);
assert.equal(CITADEL_RING.maxX, 34);
assert.equal(CITADEL_RING.gateX, 34);
for (let hi = 1; hi <= 14; hi++) {
  const hBp = STAGE1_BLUEPRINTS[`house_${hi}`];
  assert.ok(hBp, `Missing residential house blueprint house_${hi}`);
  assert.ok(
    hBp.minGx >= 15 && hBp.minGx + hBp.w - 1 <= 33 && hBp.minGy >= 15 && hBp.minGy + hBp.h - 1 <= 33,
    `house_${hi} must sit inside expanded 19x19 courtyard [15..33]`
  );
}

// Roads must never run through a building footprint, and the gate avenue must be paved
for (const bp of Object.values(ROAD_CHECK_BPS) as Array<{ minGx: number; minGy: number; w: number; h: number; id: string }>) {
  for (let x = 0; x < bp.w; x++) {
    for (let y = 0; y < bp.h; y++) {
      const k = `${bp.minGx + x},${bp.minGy + y}`;
      assert.ok(!COURTYARD_PAVED_TILES.has(k) && !OUTSIDE_ROAD_TILES.has(k), `road overlaps ${bp.id} at ${k}`);
    }
  }
}
for (let gx = 26; gx <= 33; gx++) assert.ok(COURTYARD_PAVED_TILES.has(`${gx},24`), `avenue gap at ${gx}`);

console.log('ARCHITECTURE_TEST_PASS', {
  blueprintsCount: Object.keys(STAGE1_BLUEPRINTS).length,
  keepHeightM: keepInfo.heightMeters,
  wallDeckPx: CASTLE_ENGINEERING.elevationsPx.curtainWallDeck,
  humanPx: CASTLE_ENGINEERING.humanHeightPx,
  archerPerchesChecked: aIdx,
});

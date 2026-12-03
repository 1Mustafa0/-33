import assert from 'node:assert/strict';
import {
  CASTLE_ENGINEERING,
  COURTYARD_WALL_STAIRS,
  STAGE1_BLUEPRINTS,
  getBlueprintTiles,
  getStructureBlueprintInfo,
  validateEngineeringBlueprints,
} from '../src/config/architecture';
import { buildClosedWallRing, buildIsoTerrainMap, findBlueprintAtTile } from '../src/engine/isoGrid';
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

console.log('ARCHITECTURE_TEST_PASS', {
  blueprintsCount: Object.keys(STAGE1_BLUEPRINTS).length,
  keepHeightM: keepInfo.heightMeters,
  wallDeckPx: CASTLE_ENGINEERING.elevationsPx.curtainWallDeck,
  humanPx: CASTLE_ENGINEERING.humanHeightPx,
});

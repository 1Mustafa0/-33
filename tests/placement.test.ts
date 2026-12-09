import assert from 'node:assert/strict';
import { applyPlacedOrigins, defaultOriginOf, STAGE1_BLUEPRINTS } from '../src/config/architecture';
import { createInitialGameState } from '../src/engine/simulation';
import { checkFreePlacement, placementOriginFromCursor } from '../src/engine/placement';
import { stage1Anchor } from '../src/engine/isoGrid';

const s = createInitialGameState('normal', 777, 'frontier');
const farm = STAGE1_BLUEPRINTS.farm_1;
const lumber = STAGE1_BLUEPRINTS.lumber_1;
const lumberDefault = defaultOriginOf('lumber_1')!;

// Empty ground outside the walls is open for placement
assert.equal(checkFreePlacement(s.structures, s.placements, 'farm_1', { minGx: 2, minGy: 2 }).ok, true, 'open ground');

// Off the map
assert.equal(checkFreePlacement(s.structures, s.placements, 'farm_1', { minGx: -1, minGy: 2 }).ok, false, 'left edge');
assert.equal(checkFreePlacement(s.structures, s.placements, 'farm_1', { minGx: 47, minGy: 47 }).ok, false, 'bottom-right edge');

// Cannot stand on the wall line
assert.equal(checkFreePlacement(s.structures, s.placements, 'farm_1', { minGx: 13, minGy: 13 }).ok, false, 'corner of the wall ring');

// Cannot overlap the keep
assert.equal(checkFreePlacement(s.structures, s.placements, 'farm_1', { minGx: 22, minGy: 22 }).ok, false, 'over keep');

// Placing a farm, then keeping a one-tile street before the next building
s.structures.find((x) => x.id === 'farm_1')!.built = true;
s.placements = { farm_1: { gx: 2, gy: 2 } };
const adjacent = { minGx: 2 + farm.w, minGy: 2 };
assert.equal(checkFreePlacement(s.structures, s.placements, 'lumber_1', adjacent).ok, false, 'no street gap');
const withStreet = { minGx: 2 + farm.w + 1, minGy: 2 };
assert.equal(checkFreePlacement(s.structures, s.placements, 'lumber_1', withStreet).ok, true, 'one-tile street accepted');

// Placing onto the farm itself is refused
assert.equal(checkFreePlacement(s.structures, s.placements, 'lumber_1', { minGx: 2, minGy: 2 }).ok, false, 'occupied by farm');

// An unbuilt free building reserves nothing
s.structures.find((x) => x.id === 'farm_1')!.built = false;
assert.equal(checkFreePlacement(s.structures, s.placements, 'lumber_1', { minGx: 2, minGy: 2 }).ok, true, 'unbuilt farm does not block');

// Cursor maps to a footprint centred under the pointer
const o = placementOriginFromCursor('farm_1', 10.6, 10.6)!;
assert.equal(o.minGx, 10 - Math.floor(farm.w / 2));
assert.equal(o.minGy, 10 - Math.floor(farm.h / 2));

// Placed origins move the blueprint and its anchor; clearing restores the authored spot
s.placements = { lumber_1: { gx: 3, gy: 4 } };
applyPlacedOrigins(s.placements);
assert.equal(STAGE1_BLUEPRINTS.lumber_1.minGx, 3);
assert.equal(STAGE1_BLUEPRINTS.lumber_1.minGy, 4);
assert.equal(stage1Anchor('lumber_1')!.gx, 3 + lumber.w * 0.5);
applyPlacedOrigins({});
assert.equal(STAGE1_BLUEPRINTS.lumber_1.minGx, lumberDefault.minGx, 'default restored');
assert.equal(STAGE1_BLUEPRINTS.lumber_1.minGy, lumberDefault.minGy, 'default restored (y)');

console.log('PLACEMENT_TEST_PASS');

// A free building already built at its authored spot (older saves) still reserves that spot
{
  const old = createInitialGameState('normal', 778, 'frontier');
  old.structures.find((x) => x.id === 'barracks_1')!.built = true;
  old.placements = {};
  const d = defaultOriginOf('barracks_1')!;
  const onTop = checkFreePlacement(old.structures, old.placements, 'lumber_1', { minGx: d.minGx, minGy: d.minGy });
  assert.equal(onTop.ok, false, 'legacy built barracks still occupies its spot');
}
console.log('PLACEMENT_LEGACY_PASS');

// Terrain: water and mountain tiles refuse a footprint; open ground accepts it
{
  const { footprintTerrainCheck } = await import('../src/engine/placement');
  const lookup = new Map<string, { gx: number; gy: number; kind: string }>();
  for (let x = 0; x < 48; x++) for (let y = 0; y < 48; y++) lookup.set(`${x},${y}`, { gx: x, gy: y, kind: 'sand' });
  lookup.set('5,5', { gx: 5, gy: 5, kind: 'water' });
  const w = STAGE1_BLUEPRINTS.farm_1.w;
  const h = STAGE1_BLUEPRINTS.farm_1.h;
  assert.equal(footprintTerrainCheck(lookup as any, 'farm_1', { minGx: 4, minGy: 4 }).valid, false, 'water inside footprint');
  assert.equal(footprintTerrainCheck(lookup as any, 'farm_1', { minGx: 10, minGy: 10 }).valid, false, `farm refuses sand ${w}x${h}`);
  assert.equal(footprintTerrainCheck(lookup as any, 'barracks_1', { minGx: 10, minGy: 10 }).valid, true, 'barracks on open sand');
}
console.log('PLACEMENT_TERRAIN_PASS');

// Resource buildings stand on their own ground
{
  const { footprintTerrainCheck } = await import('../src/engine/placement');
  const grid = (kind: string) => {
    const m = new Map<string, any>();
    for (let x = 0; x < 48; x++) for (let y = 0; y < 48; y++) m.set(`${x},${y}`, { gx: x, gy: y, kind });
    return m;
  };
  const o = { minGx: 10, minGy: 10 };
  assert.equal(footprintTerrainCheck(grid('mount') as any, 'quarry_1', o).valid, true, 'quarry on mountains');
  assert.equal(footprintTerrainCheck(grid('rock') as any, 'quarry_1', o).valid, true, 'quarry on rock');
  assert.equal(footprintTerrainCheck(grid('forest') as any, 'quarry_1', o).valid, false, 'quarry refuses forest');
  assert.equal(footprintTerrainCheck(grid('forest') as any, 'lumber_1', o).valid, true, 'lumber in forest');
  assert.equal(footprintTerrainCheck(grid('sand') as any, 'lumber_1', o).valid, false, 'lumber refuses sand');
  assert.equal(footprintTerrainCheck(grid('fertile') as any, 'farm_1', o).valid, true, 'farm on fertile land');
}
console.log('PLACEMENT_RESOURCE_GROUND_PASS');

// Workers follow their workshop when it is placed somewhere else
{
  const { relocateFacilityCivilians } = await import('../src/engine/simulation');
  const { createInitialCivilians } = await import('../src/engine/simulation');
  const world = createInitialGameState('normal', 779, 'frontier');
  world.civilians = createInitialCivilians();
  const farmWorker = world.civilians.find((c) => c.facilityId === 'farm_1')!;
  assert.ok(farmWorker.anchorOffset, 'farm worker has an offset from the farm');
  world.placements = { farm_1: { gx: 2, gy: 2 } };
  relocateFacilityCivilians(world);
  const bp = STAGE1_BLUEPRINTS.farm_1;
  assert.equal(farmWorker.gx, bp.anchorGx + farmWorker.anchorOffset!.dx, 'worker moved with the farm');
  assert.equal(farmWorker.gy, bp.anchorGy + farmWorker.anchorOffset!.dy, 'worker moved with the farm (y)');
  applyPlacedOrigins({});
}
console.log('PLACEMENT_WORKERS_PASS');

// Carrier routes follow a moved workshop without crossing walls or water
{
  const { computeFacilityRoute } = await import('../src/engine/facilityRoutes');
  const { getCachedSyncedStageData } = await import('../src/engine/terrainSync');
  const { CITADEL_WALL_BOUNDS: W } = await import('../src/config/architecture');
  const world = createInitialGameState('normal', 777, 'frontier');
  world.structures.find((x) => x.id === 'farm_1')!.built = true;
  world.placements = { farm_1: { gx: 4, gy: 4 } };
  const depot = { gx: 31.6, gy: 27.6 };
  const door = { gx: 37.5, gy: 22.5 };
  const route = computeFacilityRoute(world, 'farm_1', depot, door);
  assert.ok(route && route.length >= 2, 'route found');
  assert.deepEqual(route![0], depot, 'starts at the depot');
  // The door moved with the farm, so the route ends at the new door, not the old one
  const newDoor = route![route!.length - 1];
  assert.notEqual(newDoor.gx, door.gx, 'door moved with the farm');

  const terrain = getCachedSyncedStageData(world.seed, 1);
  const tileAt = (x: number, y: number) => {
    const onV = (x === W.minX || x === W.maxX) && y >= W.minY && y <= W.maxY;
    const onH = (y === W.minY || y === W.maxY) && x >= W.minX && x <= W.maxX;
    const isGate = x === W.maxX && y >= W.gateYStart && y <= W.gateYEnd;
    return { wall: (onV || onH) && !isGate, kind: terrain.lookup.get(`${x},${y}`)?.kind };
  };
  for (let i = 0; i < route!.length - 1; i++) {
    const a = route![i];
    const b = route![i + 1];
    const steps = Math.ceil(Math.max(Math.abs(b.gx - a.gx), Math.abs(b.gy - a.gy)) * 4);
    for (let k = 0; k <= steps; k++) {
      const x = Math.floor(a.gx + ((b.gx - a.gx) * k) / steps);
      const y = Math.floor(a.gy + ((b.gy - a.gy) * k) / steps);
      const t = tileAt(x, y);
      assert.equal(t.wall, false, `segment ${i} crosses a wall at ${x},${y}`);
      assert.ok(t.kind !== 'water' && t.kind !== 'mount', `segment ${i} crosses ${t.kind} at ${x},${y}`);
    }
  }
}
console.log('PLACEMENT_ROUTES_PASS');

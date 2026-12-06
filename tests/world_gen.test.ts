import assert from 'node:assert/strict';
import { computeDailyEconomyBreakdown } from '../src/engine/economy';
import {
  CASTLE_INFLUENCE_RADIUS,
  computeWorldProductionModifiers,
  newWorld,
  WORLD_COLS,
  WORLD_RESOURCE_BY_ID,
  WORLD_RESOURCES,
  WORLD_ROWS,
} from '../src/engine/worldGen';
import {
  createInitialGameState,
  extractFacilityStates,
  computeSoldierCounts,
  getEffectiveSoldierCost,
} from '../src/engine/simulation';
import {
  buildIsoTerrainMap,
  findBlueprintAtTile,
  gridToIsoLocal,
  isoGridToWorldOffset,
  worldOffsetToIsoGrid,
} from '../src/engine/isoGrid';
import { validateEngineeringBlueprints } from '../src/config/architecture';

// 1. PDF Page 8 & 12 Acceptance Suite across 300 distinct seeds
for (let i = 0; i < 300; i++) {
  const seed = 1000 + i * 7919;
  const world = newWorld(seed);

  // West rises, East slopes down to sea
  const westMeanH =
    world.tiles.filter((t) => t.x < 16).reduce((acc, t) => acc + t.h, 0) / (16 * WORLD_ROWS);
  const eastMeanH =
    world.tiles.filter((t) => t.x >= WORLD_COLS - 16).reduce((acc, t) => acc + t.h, 0) /
    (16 * WORLD_ROWS);
  assert.ok(westMeanH > eastMeanH, `Seed ${seed}: west elevation must exceed east elevation`);

  // Every river tile flows downhill strictly terminating in non-land water
  for (const t of world.tiles) {
    if (!t.river) continue;
    assert.ok(t.b !== 'desert' || t.dr === 0);
    let cur = t;
    let steps = 0;
    while (cur.land && cur.down && steps < 200) {
      cur = cur.down;
      steps++;
    }
    assert.equal(cur.land, false, `Seed ${seed}: river from (${t.x},${t.y}) must reach sea/lake`);
  }

  assert.equal(world.castles.length, 5, `Seed ${seed} must produce 5 kingdom spots`);
  assert.equal(world.home.t.b, 'plain', `Seed ${seed} player castle must be on plain`);
  assert.equal(world.home.s.water, true, `Seed ${seed} player castle must have river water within radius`);
  assert.ok(
    (world.home.s.k.wheat ?? 0) + (world.home.s.k.fish ?? 0) > 0,
    `Seed ${seed} player castle must have food (wheat or fish)`
  );
  assert.ok((world.home.s.k.wood ?? 0) > 0, `Seed ${seed} player castle must have wood`);
  assert.ok((world.home.s.k.stone ?? 0) > 0, `Seed ${seed} player castle must have stone`);

  // Wealth score matches sum(count * value)
  const expectedWealth = WORLD_RESOURCES.reduce(
    (sum, spec) => sum + (world.home.s.k[spec.id] ?? 0) * spec.value,
    0
  );
  assert.equal(world.home.s.total, expectedWealth, `Seed ${seed}: wealth total must match resource values`);

  // Resource counts, spacing & strict biome rules
  const positionsByRes = new Map<string, Array<{ x: number; y: number }>>();
  for (const t of world.tiles) {
    if (!t.res) continue;
    assert.equal(t.river, false, `Resource ${t.res} must not spawn on river`);
    assert.equal(
      WORLD_RESOURCE_BY_ID[t.res].ok(t),
      true,
      `Resource ${t.res} at (${t.x},${t.y}) biome=${t.b} dr=${t.dr} shore=${t.shore} violated biome rule`
    );
    const arr = positionsByRes.get(t.res) ?? [];
    arr.push({ x: t.x, y: t.y });
    positionsByRes.set(t.res, arr);
  }
  for (const spec of WORLD_RESOURCES) {
    const pts = positionsByRes.get(spec.id) ?? [];
    assert.ok(pts.length <= spec.count, `Seed ${seed}: ${spec.id} count ${pts.length} > ${spec.count}`);
    const minDist = spec.id === 'wheat' ? 2.5 : 4;
    for (let a = 0; a < pts.length; a++) {
      for (let b = a + 1; b < pts.length; b++) {
        assert.ok(
          Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y) >= minDist,
          `Seed ${seed}: ${spec.id} minDist violated`
        );
      }
    }
  }

  // Pairwise spacing >= 11 between all 5 castles & dry flat plain within radius 2.2
  for (let a = 0; a < world.castles.length; a++) {
    for (let b = a + 1; b < world.castles.length; b++) {
      const dist = Math.hypot(
        world.castles[a].t.x - world.castles[b].t.x,
        world.castles[a].t.y - world.castles[b].t.y
      );
      assert.ok(dist >= 11, `Castles ${a} and ${b} too close (${dist.toFixed(1)}) on seed ${seed}`);
    }
  }
  for (const spot of world.castles) {
    assert.equal(spot.t.b, 'plain', `Castle at (${spot.t.x},${spot.t.y}) must sit on plain`);
    assert.equal(spot.t.river, false, `Castle must not sit on a river`);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.hypot(dx, dy) > 2.2) continue;
        const n = world.at(spot.t.x + dx, spot.t.y + dy);
        assert.ok(
          n && n.land && !n.river && n.b !== 'mount',
          `Castle on seed ${seed} too close to water/mount at (${spot.t.x + dx},${spot.t.y + dy})`
        );
      }
    }
  }

  // Isometric Castle Terrain sync check on first 50 seeds
  if (i < 50) {
    const synced = buildIsoTerrainMap(4, world);
    for (const c of synced) {
      if (c.worldRes) {
        assert.equal(findBlueprintAtTile(c.gx, c.gy), null, `Seed ${seed}: worldRes must not overlap building`);
      }
      if (c.gx >= 16 && c.gx <= 32 && c.gy >= 16 && c.gy <= 32) {
        assert.ok(
          c.kind !== 'water' && c.kind !== 'mount',
          `Seed ${seed}: castle clearing (${c.gx},${c.gy}) has ${c.kind}`
        );
      }
    }
  }
}

// 2. Determinism check: repeating same seed yields exact identical world, castles & luck
const s1 = createInitialGameState('normal', 12345);
const s2 = createInitialGameState('normal', 12345);
const w1 = newWorld(12345);
const w2 = newWorld(12345);
assert.equal(w1.tiles.length, w2.tiles.length);
for (let idx = 0; idx < w1.tiles.length; idx++) {
  assert.equal(w1.tiles[idx].b, w2.tiles[idx].b);
  assert.equal(w1.tiles[idx].res, w2.tiles[idx].res);
  assert.equal(w1.tiles[idx].river, w2.tiles[idx].river);
}
assert.equal(s1.seed, s2.seed);
assert.deepEqual(s1.worldSummary, s2.worldSummary);
assert.equal(s1.kingdoms[0].worldCol, s2.kingdoms[0].worldCol);
assert.equal(s1.kingdoms[0].mapX, s2.kingdoms[0].mapX);
for (const k of s1.kingdoms) {
  assert.equal(typeof k.worldCol, 'number');
  assert.equal(typeof k.worldRow, 'number');
  const distFromHome = Math.hypot(
    (k.worldCol ?? 0) - s1.worldSummary!.homeCol,
    (k.worldRow ?? 0) - s1.worldSummary!.homeRow
  );
  assert.ok(distFromHome > CASTLE_INFLUENCE_RADIUS, `Rival kingdom ${k.id} should sit outside home radius`);
}

// 3. Economy & cavalry production links (never negative)
const modsRich = computeWorldProductionModifiers({
  wheat: 4,
  wood: 3,
  stone: 2,
  iron: 2,
  gold: 1,
  horse: 2,
});
assert.ok(modsRich.food > 1.25);
assert.ok(modsRich.wood > 1.15);
assert.ok(modsRich.stone > 1.15);
assert.ok(modsRich.iron > 1.25);
assert.ok(modsRich.gold > 1.15);
assert.ok(modsRich.cavalryGoldDiscount > 0.15);

const modsPoorIron = computeWorldProductionModifiers({ wheat: 1, wood: 1, stone: 1, iron: 0 });
assert.equal(modsPoorIron.iron, 0, 'Zero nearby iron must halt raw iron extraction (0x)');

const modsBarren = computeWorldProductionModifiers({});
assert.equal(modsBarren.food, 0, 'Zero wheat & fish must yield 0x food extraction');
assert.equal(modsBarren.wood, 0, 'Zero forests must yield 0x wood extraction');
assert.equal(modsBarren.stone, 0, 'Zero stone & clay must yield 0x stone extraction');
assert.equal(modsBarren.iron, 0, 'Zero iron veins must yield 0x iron extraction');

const facilities = extractFacilityStates(s1.structures);
const soldiers = computeSoldierCounts(s1.units);
const baseEco = computeDailyEconomyBreakdown(facilities, soldiers, 200, 44, []);
const boostedEco = computeDailyEconomyBreakdown(facilities, soldiers, 200, 44, [], modsRich);
assert.ok(boostedEco.grossIncomePerDay.food > baseEco.grossIncomePerDay.food);
assert.ok(boostedEco.grossIncomePerDay.gold > baseEco.grossIncomePerDay.gold);

// Zero negative stockpiles in initial state & breakdown
for (const key of ['gold', 'wood', 'stone', 'food', 'iron'] as const) {
  assert.ok(s1.resources[key] >= 0, `Initial resource ${key} must be >= 0`);
  assert.ok(boostedEco.grossIncomePerDay[key] >= 0, `Gross daily income for ${key} must be >= 0`);
}

// Cavalry gold discount with horses nearby
s1.worldSummary!.modifiers = modsRich;
const cavCost = getEffectiveSoldierCost(s1, 'cavalry');
assert.ok((cavCost.gold ?? 80) < 80, 'Nearby horse pasture must reduce cavalry gold cost');

// 4. World-to-Castle North-up orientation & terrain/resource sync verification
{
  // North on World Map (dx=0, dy=-4) must map straight UP relative to castle center (x=0, y < centerIso.y)
  const centerIso = gridToIsoLocal(24, 24);
  const northTile = worldOffsetToIsoGrid(0, -4);
  const northIso = gridToIsoLocal(northTile.gx, northTile.gy);
  assert.ok(northIso.y < centerIso.y && Math.abs(northIso.x) < 1e-6, 'World North must map straight UP in Castle view');

  // East on World Map (dx=4, dy=0) must map straight RIGHT relative to castle center (+x, y~centerY)
  const eastTile = worldOffsetToIsoGrid(4, 0);
  const eastIso = gridToIsoLocal(eastTile.gx, eastTile.gy);
  assert.ok(eastIso.x > 0 && Math.abs(eastIso.y - centerIso.y) <= 32, 'World East must map RIGHT in Castle view');

  // Round-trip offset stays centered at castle (24,24)
  const backOffset = isoGridToWorldOffset(24, 24);
  assert.equal(backOffset.dx, 0);
  assert.equal(backOffset.dy, 0);

  // Synced Castle terrain preserves all blueprint pads and reflects world resources/biomes
  const worldSample = newWorld(12345);
  const syncedCells = buildIsoTerrainMap(4, worldSample);
  const syncedLookup = new Map(syncedCells.map((c) => [`${c.gx},${c.gy}`, c]));
  const bpCheck = validateEngineeringBlueprints(syncedLookup);
  assert.equal(bpCheck.ok, true, `Synced castle must keep blueprint validity: ${bpCheck.errors.join(' | ')}`);
  assert.ok(syncedCells.some((c) => c.worldRes !== null && c.worldRes !== undefined), 'Synced castle map must project world resources');
  // Castle plateau (16..32) and outskirt aprons must remain dry and level (zero water/mount under walls or camps)
  for (const c of syncedCells) {
    const inWallApron = c.gx >= 16 && c.gx <= 32 && c.gy >= 16 && c.gy <= 32;
    const nearOutskirts =
      (c.gx >= 22 && c.gx <= 26 && c.gy >= 13 && c.gy <= 17) ||
      (c.gx >= 13 && c.gx <= 17 && c.gy >= 22 && c.gy <= 26) ||
      (c.gx >= 31 && c.gx <= 34 && c.gy >= 18 && c.gy <= 22) ||
      (c.gx >= 22 && c.gx <= 26 && c.gy >= 31 && c.gy <= 34);
    if (inWallApron || nearOutskirts) {
      assert.ok(
        c.kind !== 'water' && c.kind !== 'mount',
        `Castle plateau tile (${c.gx},${c.gy}) must be dry level ground, got ${c.kind}`
      );
    }
  }
}

console.log('WORLD_GEN_TEST_PASS');

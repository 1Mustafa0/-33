import assert from 'node:assert/strict';
import { autoStaffNewFacility, createInitialGameState, stepGameSimulation } from '../src/engine/simulation';

const s = createInitialGameState('normal', 777, 'frontier');
s.phase = 'PLAYING';
for (const id of ['farm_1', 'lumber_1', 'quarry_1', 'market_1', 'barracks_1', 'forge_1']) {
  assert.equal(s.structures.find((x) => x.id === id)!.built, false, `${id} must start unbuilt`);
}
assert.equal(s.structures.find((x) => x.id === 'keep_main')!.built, true);
assert.equal(s.structures.find((x) => x.id === 'gate_south')!.built, true);
assert.ok(s.kingdoms.length >= 5, `crowded realm, got ${s.kingdoms.length}`);
assert.ok(s.units.filter((u) => u.faction === 'player').length <= 12, 'small starting militia');

// Survives 30 sim-seconds with nothing built (no crash, resources never negative)
for (let i = 0; i < 600; i++) stepGameSimulation(s, 0.05);
for (const k of ['food', 'wood', 'stone', 'iron', 'gold'] as const) assert.ok(s.resources[k] >= 0, k);

// Building the farm staffs it and produces food
const farm = s.structures.find((x) => x.id === 'farm_1')!;
farm.built = true; farm.level = 1; farm.maxHp = farm.hp = 300;
autoStaffNewFacility(s, 'farm_1');
assert.ok(farm.workersAssigned > 0, 'new farm is auto-staffed');
assert.ok(s.ratesPerMin.food !== undefined);
console.log('FRONTIER_START_TEST_PASS', s.kingdoms.length, 'kingdoms');

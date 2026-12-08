import assert from 'node:assert/strict';
import { autoStaffNewFacility, createInitialGameState, stepGameSimulation } from '../src/engine/simulation';

const s = createInitialGameState('normal', 777, 'frontier');
s.phase = 'PLAYING';
assert.deepEqual(s.resources, { food: 150, wood: 300, stone: 200, iron: 40, gold: 60 }, 'starting stock');
const built = s.structures.filter((x) => x.built).map((x) => x.id);
assert.deepEqual(built, ['keep_main'], 'only the keep stands');
assert.equal(s.structures.find((x) => x.id === 'keep_main')!.level, 1);
assert.equal(s.structures.filter((x) => x.zone === 'wall' || x.zone === 'gate' || x.zone === 'tower').every((x) => !x.built), true, 'no walls');
assert.equal(s.units.filter((u) => u.faction === 'player').length, 0, 'no army before a barracks');
assert.equal(s.civilianPopulation, 6, 'small household');
assert.equal(s.builtHouses, 1);
assert.equal(s.maxHouses, 2, 'keep level 1 shelters two houses');
assert.ok(s.kingdoms.length >= 5, `crowded realm, got ${s.kingdoms.length}`);

// Bare castle survives: hand labour keeps food and gold above zero for a while
for (let i = 0; i < 600; i++) stepGameSimulation(s, 0.05);
for (const k of ['food', 'wood', 'stone', 'iron', 'gold'] as const) assert.ok(s.resources[k] >= 0, k);
assert.ok(s.resources.food > 0 && s.resources.gold > 0, 'hand labour brings in food and gold');

// Construction is paid in materials only: no building or house costs gold
const { BUILDING_SPECS } = await import('../src/data/gameData');
for (const [id, spec] of Object.entries(BUILDING_SPECS)) assert.equal(spec.baseCost.gold ?? 0, 0, `${id} costs no gold`);
const { CIVIC_SPECS } = await import('../src/engine/civic');
for (const [id, c] of Object.entries(CIVIC_SPECS)) assert.equal(c.cost.gold ?? 0, 0, `${id} costs no gold`);
const { DEFENSE_SPECS } = await import('../src/engine/defenses');
for (const [id, d] of Object.entries(DEFENSE_SPECS)) assert.equal(d.cost.gold ?? 0, 0, `${id} costs no gold`);

// A farm once built is staffed and produces food
const farm = s.structures.find((x) => x.id === 'farm_1')!;
farm.built = true; farm.level = 1; farm.maxHp = farm.hp = 300;
autoStaffNewFacility(s, 'farm_1');
assert.ok(farm.workersAssigned > 0, 'new farm is auto-staffed');
console.log('FRONTIER_START_TEST_PASS', s.kingdoms.length, 'kingdoms');

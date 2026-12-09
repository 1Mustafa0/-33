import assert from 'node:assert/strict';
import { CARAVAN_START_CAVALRY, CARAVAN_START_POPULATION, CARAVAN_START_RESOURCES, createInitialGameState, stepGameSimulation } from '../src/engine/simulation';
import { getBuildRequirement } from '../src/engine/castleLevels';
import { getStructureActionCost } from '../src/engine/simulation';
import { BUILDING_SPECS } from '../src/data/gameData';

const s = createInitialGameState('normal', 777, 'caravan');
s.phase = 'PLAYING';

// Only a small wooden outpost stands: no stone keep at the start
const built = s.structures.filter((x) => x.built).map((x) => x.id);
assert.deepEqual(built, ['keep_main'], 'only the outpost stands');
const outpost = s.structures.find((x) => x.id === 'keep_main')!;
assert.equal(outpost.level, 1);
assert.equal(outpost.material, 'wood', 'outpost is built of wood');
assert.ok(outpost.maxHp < BUILDING_SPECS.keep.baseHp, 'outpost is weaker than the stone keep');

// Tight stock and gold kept for trade
assert.deepEqual(s.resources, { ...CARAVAN_START_RESOURCES }, 'caravan stock');
assert.ok(s.resources.gold > 0, 'gold kept for trade');

// The first three buildings are affordable from the stock alone
const firstThree = ['quarry', 'lumber', 'farm'] as const;
const total: Record<string, number> = {};
for (const t of firstThree) {
  for (const [k, v] of Object.entries(BUILDING_SPECS[t].baseCost)) total[k] = (total[k] ?? 0) + (v ?? 0);
}
for (const [k, v] of Object.entries(total)) assert.ok((s.resources as Record<string, number>)[k] >= v, `${k} covers quarry+lumber+farm`);

// Those buildings are allowed right away from the outpost
for (const id of ['quarry', 'lumber', 'farm']) {
  const st = s.structures.find((x) => x.type === id)!;
  assert.equal(getBuildRequirement(s, st), null, `${id} buildable from the outpost`);
}

// Caravan escort and household
assert.equal(s.civilianPopulation, CARAVAN_START_POPULATION);
const playerUnits = s.units.filter((u) => u.faction === 'player');
assert.equal(playerUnits.length, CARAVAN_START_CAVALRY, 'escort is cavalry only');
assert.ok(playerUnits.every((u) => u.unitClass === 'cavalry'), 'only cavalry in the caravan');

// Every living person is on the land: the population equals the people in the scene
assert.equal(s.civilians.length, CARAVAN_START_POPULATION, 'one civilian entity per living citizen');
assert.equal(s.civilians.filter((c) => c.facilityId).length, 0, 'no workers before their buildings');
assert.equal(s.civilians.length + playerUnits.length, CARAVAN_START_POPULATION + CARAVAN_START_CAVALRY, 'living people match the scene');

// Upgrading the outpost to level 2 is still a keep upgrade (needs buildings), and the material flag is set by the App on upgrade
assert.ok(getBuildRequirement(s, outpost) !== null, 'keep level 2 is gated');

// It survives early game
for (let i = 0; i < 400; i++) stepGameSimulation(s, 0.05);
for (const k of ['food', 'wood', 'stone', 'iron', 'gold'] as const) assert.ok(s.resources[k] >= 0, k);

// The frontier and established starts are unchanged
const f = createInitialGameState('normal', 777, 'frontier');
assert.equal(f.structures.find((x) => x.id === 'keep_main')!.material, undefined, 'frontier keep unchanged');
void getStructureActionCost;
console.log('CARAVAN_START_PASS');

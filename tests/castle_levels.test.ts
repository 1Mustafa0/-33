import assert from 'node:assert/strict';
import { createInitialGameState } from '../src/engine/simulation';
import { getBuildRequirement, housesAllowedForKeep } from '../src/engine/castleLevels';
import { buildResidentialHouse } from '../src/engine/demographics';

const s = createInitialGameState('normal', 4242, 'frontier');
const st = (id: string) => s.structures.find((x) => x.id === id)!;
const keep = st('keep_main');

// First buildings need the right keep level and their prerequisites
assert.equal(getBuildRequirement(s, st('farm_1')), null, 'farm is open at keep 1');
assert.equal(getBuildRequirement(s, st('barracks_1')), null, 'barracks is open at keep 1');
assert.equal(getBuildRequirement(s, st('gate_south')), null, 'gate is open without a keep level');
s.structures.find((x) => x.id === 'keep_main')!.level = 2;
assert.equal(getBuildRequirement(s, st('gate_south')), null, 'gate needs no prerequisite building');
s.structures.find((x) => x.id === 'keep_main')!.level = 1;

// Keep upgrades: buildings and houses are required
assert.match(getBuildRequirement(s, keep)!, /ابنِ/, 'keep 2 needs farm and lumber');
st('farm_1').built = true; st('farm_1').level = 1; st('farm_1').hp = 300;
st('lumber_1').built = true; st('lumber_1').level = 1; st('lumber_1').hp = 300;
assert.match(getBuildRequirement(s, keep)!, /بيوت/, 'keep 2 needs two houses');
s.builtHouses = 2;
assert.equal(getBuildRequirement(s, keep), null, 'keep 2 is open');

// House cap follows keep level
assert.equal(housesAllowedForKeep(1), 2);
assert.equal(housesAllowedForKeep(2), 4);
assert.equal(housesAllowedForKeep(4), 14);
s.maxHouses = housesAllowedForKeep(1);
s.resources = { food: 0, wood: 999, stone: 999, iron: 0, gold: 999 };
assert.equal(buildResidentialHouse(s).ok, false, 'no third house at keep 1');
console.log('CASTLE_LEVELS_TEST_PASS');

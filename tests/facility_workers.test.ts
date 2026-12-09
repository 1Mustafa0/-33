import assert from 'node:assert/strict';
import { autoStaffNewFacility, createInitialGameState, syncFacilityCivilians } from '../src/engine/simulation';

const s = createInitialGameState('normal', 4242, 'caravan');
s.phase = 'PLAYING';
const quarry = s.structures.find((x) => x.id === 'quarry_1')!;
quarry.built = true;
quarry.level = 1;
quarry.hp = quarry.maxHp;

const pop = s.civilians.length;
autoStaffNewFacility(s, 'quarry_1');
const bound = () => s.civilians.filter((c) => c.facilityId === 'quarry_1');

// Workers are taken from the citizens and shown at the facility
assert.ok(quarry.workersAssigned > 0, 'quarry gets workers from the population');
assert.equal(bound().length, quarry.workersAssigned, 'every counted worker is a visible person');
assert.equal(
  s.civilians.filter((c) => !c.facilityId).length,
  pop - quarry.workersAssigned,
  'workers are consumed from the idle population'
);

// Demolition sends them back to the idle crowd
quarry.built = false;
quarry.workersAssigned = 0;
syncFacilityCivilians(s);
assert.equal(bound().length, 0, 'no workers left at a demolished facility');
assert.equal(s.civilians.filter((c) => !c.facilityId).length, pop, 'citizens return to the population');

// A facility without workers is not productive
quarry.built = true;
quarry.workersAssigned = 0;
syncFacilityCivilians(s);
assert.equal(bound().length, 0, 'unstaffed facility shows nobody');

// A caravan outpost staffs small crews: five citizens run about two buildings
const c = createInitialGameState('normal', 4343, 'caravan');
c.phase = 'PLAYING';
const farm = c.structures.find((x) => x.id === 'farm_1')!;
farm.built = true;
farm.level = 1;
farm.hp = farm.maxHp;
autoStaffNewFacility(c, 'farm_1');
assert.equal(farm.workersAssigned, 3, 'farm crew in a caravan campaign');
const lumber = c.structures.find((x) => x.id === 'lumber_1')!;
lumber.built = true;
lumber.level = 1;
lumber.hp = lumber.maxHp;
autoStaffNewFacility(c, 'lumber_1');
assert.equal(lumber.workersAssigned, 2, 'lumber crew in a caravan campaign');

console.log('FACILITY_WORKERS_PASS');

import assert from 'node:assert/strict';
import { createInitialGameState, stepGameSimulation } from '../src/engine/simulation';
import { buildDefense, getDefenseStatus, enemySpeedFactor, stepGateDefenses, hasDefense } from '../src/engine/defenses';
import { getTechStatus, startResearch } from '../src/engine/tech';
import { TECH_BY_ID, TECH_NODES } from '../src/data/techTree';
import { buildCivic } from '../src/engine/civic';

const s = createInitialGameState('normal', 7, 'classic' as never);
s.resources.wood = 5000; s.resources.stone = 5000; s.resources.gold = 5000; s.resources.iron = 500;

assert.equal(TECH_NODES.length, 15, 'simplified tree');
assert.equal(getDefenseStatus(s, 'moat'), 'locked_keep');
assert.equal(getDefenseStatus(s, 'pitch_ditch'), 'locked_prereq');
assert.equal(buildDefense(s, 'stake_pits').ok, true);
assert.equal(buildDefense(s, 'stake_pits').ok, false);

// stake pits wound enemies at the gate only
const near = { x: 500, y: 520, hp: 100 };
const far = { x: 100, y: 100, hp: 100 };
stepGateDefenses(s, 1, [near, far]);
assert.ok(near.hp < 100 && far.hp === 100);

// moat slows, pitch ditch needs it
s.structures.find((x) => x.id === 'keep_main')!.level = 3;
assert.equal(enemySpeedFactor(s), 1);
assert.equal(buildDefense(s, 'moat').ok, true);
assert.equal(enemySpeedFactor(s), 0.75);
assert.equal(buildDefense(s, 'pitch_ditch').ok, true);
const e = { x: 500, y: 540, hp: 200 };
stepGateDefenses(s, 0.1, [e]);
assert.ok(e.hp <= 200 - 55, 'pitch fire hits');

// tech tied to buildings
assert.equal(getTechStatus(s, TECH_BY_ID.mil_whet), 'locked_building');
assert.equal(startResearch(s, 'mil_whet').ok, false);
s.popularity = s.popularity ?? undefined;
assert.equal(buildCivic(s, 'poleturner').ok, true);
assert.equal(getTechStatus(s, TECH_BY_ID.mil_whet), 'available');
assert.equal(getTechStatus(s, TECH_BY_ID.def_tower), 'locked_prereq');
assert.ok(hasDefense(s, 'moat'));
for (let i = 0; i < 5; i++) stepGameSimulation(s, 0.5);
console.log('DEFENSES_TEST_PASS');

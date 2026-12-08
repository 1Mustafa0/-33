import assert from 'node:assert/strict';
import { createInitialGameState, stepGameSimulation } from '../src/engine/simulation';
import {
  buildCivic, ensurePopularity, getCivicStatus, getFoodTypes, setTaxLevel,
  stepDailyPopularity, TAX_LEVELS,
} from '../src/engine/civic';
import { getProductionModifiers } from '../src/engine/tech';

const s = createInitialGameState('normal', 31337);
s.phase = 'PLAYING';
const p = ensurePopularity(s);
assert.ok(p.value >= 35 && p.value <= 60, `start mood sane, got ${p.value}`);
assert.deepEqual(getFoodTypes(s), ['القمح']);

// Locked until prerequisites
s.resources = { food: 500, wood: 999, stone: 999, iron: 50, gold: 999 };
assert.equal(getCivicStatus(s, 'bakery'), 'locked_prereq');
assert.equal(getCivicStatus(s, 'inn'), 'locked_keep');
assert.equal(getCivicStatus(s, 'church'), 'locked_keep');
assert.equal(buildCivic(s, 'bakery').ok, false);

// Food chain raises variety, food modifier and mood
const foodBefore = getProductionModifiers(s)!.food;
assert.ok(buildCivic(s, 'mill').ok);
assert.ok(buildCivic(s, 'bakery').ok);
assert.ok(buildCivic(s, 'orchard').ok);
assert.deepEqual(getFoodTypes(s), ['القمح', 'الخبز', 'الفاكهة']);
assert.ok(getProductionModifiers(s)!.food > foodBefore * 1.2, 'mill + bakery boost food');
const targetAfter = p.target;
assert.ok(targetAfter >= 55 + 16 - 8 - 1, `food variety lifts target (got ${targetAfter})`);

// Taxes: harsh taxes bring gold but sink the mood target
setTaxLevel(s, 0);
const calm = p.target;
setTaxLevel(s, 4);
assert.ok(p.target < calm - 30, 'brutal taxes tank popularity');
const gold0 = s.resources.gold;
stepDailyPopularity(s);
assert.ok(s.resources.gold > gold0, 'taxes pay gold');
setTaxLevel(s, -1);
const gold1 = s.resources.gold;
stepDailyPopularity(s);
assert.ok(s.resources.gold < gold1, 'gifts cost gold');

// Low mood hurts production; mood drifts gradually
setTaxLevel(s, 4);
for (let i = 0; i < 12; i++) stepDailyPopularity(s);
assert.ok(p.value < 40, `mood falls under heavy taxes (${p.value})`);
assert.ok(getProductionModifiers(s)!.food < foodBefore * 1.26, 'unhappy people produce less');

// Whole simulation keeps running with popularity enabled
for (let i = 0; i < 400; i++) stepGameSimulation(s, 0.05);
for (const k of ['food', 'wood', 'stone', 'iron', 'gold'] as const) assert.ok(s.resources[k] >= 0);
console.log('CIVIC_TEST_PASS', TAX_LEVELS.length);

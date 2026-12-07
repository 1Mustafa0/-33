import assert from 'node:assert/strict';
import { GAME_BALANCE } from '../src/config/balance';
import {
  computeDailyEconomyBreakdown,
  getFacilityOutputMultiplier,
  stepEconomyAndMorale,
  type FacilityWorkerState,
} from '../src/engine/economy';
import type { Kingdom, SoldierType } from '../src/types/game';

const army: Record<SoldierType, number> = { spearman: 0, archer: 0, cavalry: 0, engineer: 0 };
const mkKingdom = (garrison: number): Kingdom =>
  ({ id: 'k1', name: 'Test', occupied: true, garrisonAssigned: garrison, specialtyKey: 'iron' } as unknown as Kingdom);

// Garrison upkeep is charged per stationed soldier
const none = computeDailyEconomyBreakdown([], army, Infinity, 10, []);
const garrisoned = computeDailyEconomyBreakdown([], army, Infinity, 10, [mkKingdom(10)]);
const up = GAME_BALANCE.campaign.garrisonUpkeepPerSoldier;
assert.equal(garrisoned.garrisonFoodUpkeepPerDay, 10 * up.food);
assert.equal(garrisoned.garrisonGoldUpkeepPerDay, 10 * up.gold);
assert.equal(none.garrisonFoodUpkeepPerDay, 0);
assert.ok(garrisoned.netPerDay.food < none.netPerDay.food, 'garrison eats');

// The tick charges upkeep but never tribute (tribute is credited once per day elsewhere)
const res = { food: 100, gold: 100, wood: 0, stone: 0, iron: 0 };
const day = GAME_BALANCE.dayDurationSec;
const tick = stepEconomyAndMorale(res, 100, [], army, day, {
  includeProduction: false,
  totalWorkers: 0,
  occupiedKingdoms: [mkKingdom(10)],
});
assert.equal(Math.round(tick.resources.food), 100 - 10 * up.food);
assert.equal(Math.round(tick.resources.gold), 100 - 10 * up.gold);

// A free-standing kingdom (not occupied) costs nothing
const free = { ...mkKingdom(10), occupied: false } as Kingdom;
assert.equal(computeDailyEconomyBreakdown([], army, Infinity, 10, [free]).garrisonFoodUpkeepPerDay, 0);

// Facility level multiplies output
const farm = (level: number): FacilityWorkerState =>
  ({ id: 'farm_1', type: 'farm', level, built: true, hp: 100, workers: 5, lockedByPlayer: false } as FacilityWorkerState);
const l1 = computeDailyEconomyBreakdown([farm(1)], army, Infinity, 0, []).grossIncomePerDay.food;
const l3 = computeDailyEconomyBreakdown([farm(3)], army, Infinity, 0, []).grossIncomePerDay.food;
assert.ok(l3 > l1, 'higher level, higher output');
assert.ok(Math.abs(l3 / l1 - getFacilityOutputMultiplier(3) / getFacilityOutputMultiplier(1)) < 1e-9);

console.log('garrison_levels.test.ts: all checks passed');

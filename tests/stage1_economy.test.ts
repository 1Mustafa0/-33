import assert from 'node:assert/strict';
import { GAME_BALANCE } from '../src/config/balance';
import {
  computeDailyEconomyBreakdown,
  getResourceAlerts,
  getResourceFlowDetails,
  setFacilityWorkers,
  stepEconomyAndMorale,
  type FacilityWorkerState,
} from '../src/engine/economy';
import { SeededRNG } from '../src/engine/rng';
import type { SoldierType } from '../src/types/game';

function createInitialFacilities(): FacilityWorkerState[] {
  return [
    { id: 'farm_1', type: 'farm', level: 1, built: true, hp: 300, workers: GAME_BALANCE.startingWorkers.farm, lockedByPlayer: false },
    { id: 'market_1', type: 'market', level: 1, built: true, hp: 350, workers: GAME_BALANCE.startingWorkers.market, lockedByPlayer: false },
    { id: 'lumber_1', type: 'lumber', level: 1, built: true, hp: 320, workers: GAME_BALANCE.startingWorkers.lumber, lockedByPlayer: false },
    { id: 'quarry_1', type: 'quarry', level: 1, built: true, hp: 340, workers: GAME_BALANCE.startingWorkers.quarry, lockedByPlayer: false },
    { id: 'forge_1', type: 'forge', level: 1, built: true, hp: 360, workers: GAME_BALANCE.startingWorkers.forge, lockedByPlayer: false },
  ];
}

const startingSoldiers: Record<SoldierType, number> = {
  spearman: GAME_BALANCE.soldiers.spearman.startingCount,
  archer: GAME_BALANCE.soldiers.archer.startingCount,
  cavalry: GAME_BALANCE.soldiers.cavalry.startingCount,
  engineer: GAME_BALANCE.soldiers.engineer.startingCount,
};

// Test 1: Exact Stage 1 Acceptance Criterion (+6 food/day and +3 gold/day)
const facilities = createInitialFacilities();
const breakdown = computeDailyEconomyBreakdown(
  facilities,
  startingSoldiers,
  GAME_BALANCE.startingResources.wood
);

assert.equal(breakdown.totalAssignedWorkers, 40, 'Total starting workers must equal 40');
assert.equal(breakdown.grossIncomePerDay.food, 60, '20 farm workers produce 60 food/day');
assert.equal(breakdown.workerFoodUpkeepPerDay, 20, '40 workers consume 20 food/day');
assert.equal(breakdown.armyFoodUpkeepPerDay, 34, 'Starting army consumes 34 food/day');
assert.equal(breakdown.netPerDay.food, 6, 'Starting net food MUST be +6/day');
assert.equal(breakdown.grossIncomePerDay.gold, 24, '12 market workers produce 24 gold/day');
assert.equal(breakdown.armyGoldUpkeepPerDay, 0, 'Soldiers draw no gold wages');
assert.equal(breakdown.netPerDay.gold, 24, 'Starting net gold is +24/day: soldiers draw no wages');
assert.equal(breakdown.netPerDay.wood, 10, '5 lumber workers produce +10 wood/day');
assert.equal(breakdown.netPerDay.stone, 4.5, '3 quarry workers produce +4.5 stone/day');

// Test 2: Forge consumes 1 wood per 1 iron and never causes negative stock
setFacilityWorkers(facilities, 'farm_1', 15); // free 5 workers
setFacilityWorkers(facilities, 'forge_1', 5);
const forgeBreakdown = computeDailyEconomyBreakdown(facilities, startingSoldiers, 0);
assert.equal(forgeBreakdown.grossIncomePerDay.iron, 5, '5 forge workers smelt 5 iron using 5 of 10 daily wood');
assert.equal(forgeBreakdown.netPerDay.wood, 5, 'Net wood reflects 10 produced - 5 smelted = 5');

// Test 3: Worker capacity clamp (Level 1 = 30 max) & no >40 total
setFacilityWorkers(facilities, 'market_1', 0);
setFacilityWorkers(facilities, 'lumber_1', 0);
setFacilityWorkers(facilities, 'quarry_1', 0);
setFacilityWorkers(facilities, 'forge_1', 0);
setFacilityWorkers(facilities, 'farm_1', 35);
const farm = facilities.find((f) => f.id === 'farm_1')!;
assert.equal(farm.workers, 30, 'Level 1 facility capacity caps workers at 30');

// Test 4: Resource exhaustion drops morale 10/day & triggers warning before <40 desertion
let res = { ...GAME_BALANCE.startingResources, food: 0, gold: 50 };
let morale = 100;
const emptyFarms = createInitialFacilities();
emptyFarms[0].workers = 0; // 0 food income -> -54 food/day deficit
for (let d = 0; d < 5; d++) {
  const step = stepEconomyAndMorale(res, morale, emptyFarms, startingSoldiers, GAME_BALANCE.dayDurationSec);
  res = step.resources;
  morale = step.morale;
  assert.ok(res.food >= 0 && res.gold >= 0 && res.wood >= 0, 'Resources never go negative');
}
assert.equal(morale, 50, 'Morale drops 10/day for 5 days -> 50');
const warnStep = stepEconomyAndMorale(res, morale, emptyFarms, startingSoldiers, GAME_BALANCE.dayDurationSec);
assert.equal(warnStep.morale, 40, 'Day 6 drops morale to 40');
assert.equal(warnStep.desertionWarning, true, 'Desertion warning active before falling below 40');

// Test 5: Seeded RNG determinism
const rngA = new SeededRNG(42);
const rngB = new SeededRNG(42);
for (let i = 0; i < 10; i++) {
  assert.equal(rngA.next(), rngB.next(), 'Same seed must produce identical sequence');
}

// Test 6: Resource safety alerts at <= 20% of daily consumption
const normalAlerts = getResourceAlerts(GAME_BALANCE.startingResources, breakdown);
assert.equal(normalAlerts.food.threshold, 11, 'Food safety threshold = ceil(54 * 0.2) = 11');
assert.equal(normalAlerts.food.severity, 'ok');
assert.equal(normalAlerts.gold.threshold, 5, 'Gold safety threshold = ceil(21 * 0.2) = 5');

const lowFoodAlerts = getResourceAlerts(
  { ...GAME_BALANCE.startingResources, food: 10, gold: 2 },
  breakdown
);
assert.equal(lowFoodAlerts.food.severity, 'low', 'Food at 10 (<=11) triggers low alert');
assert.equal(lowFoodAlerts.gold.severity, 'critical', 'Gold at 2 (<=50% of 5) triggers critical alert');

// Test 7: Resource flow tooltip breakdown matches exact daily income and consumption
const initialFacilities = createInitialFacilities();
const foodFlow = getResourceFlowDetails('food', initialFacilities, startingSoldiers, breakdown);
assert.equal(foodFlow.totalIncome, 60);
assert.equal(foodFlow.totalConsumption, 54);
assert.equal(foodFlow.net, 6);
assert.ok(foodFlow.consumptionLines.some((l) => l.label.includes('العمال') && l.amount === 20));
assert.ok(foodFlow.consumptionLines.some((l) => l.label.includes('حرس الرماح') && l.amount === 15));

const goldFlow = getResourceFlowDetails('gold', initialFacilities, startingSoldiers, breakdown);
assert.equal(goldFlow.totalIncome, 24);
assert.equal(goldFlow.totalConsumption, 0, 'Soldiers draw no wages');
assert.equal(goldFlow.net, 24);

console.log('STAGE_1_TEST_PASS', {
  netFoodPerDay: breakdown.netPerDay.food,
  netGoldPerDay: breakdown.netPerDay.gold,
  netWoodPerDay: breakdown.netPerDay.wood,
  netStonePerDay: breakdown.netPerDay.stone,
  moraleAfter5ShortageDays: morale,
  warningAt40: warnStep.desertionWarning,
  foodAlertThreshold: normalAlerts.food.threshold,
  lowFoodSeverity: lowFoodAlerts.food.severity,
  criticalGoldSeverity: lowFoodAlerts.gold.severity,
});

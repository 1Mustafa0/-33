import assert from 'node:assert/strict';
import {
  computeCarryCapacity,
  computeOccupationGarrisonPlan,
  launchOffensiveCampaign,
  orderCampaignRetreat,
  previewVictoryChoices,
  resolveCampaignVictoryDecision,
  setCampaignPriority,
  stepOffensiveCampaign,
  totalTroopCount,
} from '../src/engine/campaign';
import { computeDailyEconomyBreakdown } from '../src/engine/economy';
import { computeMilitaryPowerReport } from '../src/engine/military';
import {
  computeSoldierCounts,
  createInitialGameState,
  extractFacilityStates,
  stepGameSimulation,
} from '../src/engine/simulation';

// 1. Launching a campaign deducts dispatched soldiers from home garrison and lowers home Army Index
const state = createInitialGameState('normal');
state.phase = 'PLAYING';
const initialArmyIndex = computeMilitaryPowerReport(state).armyIndex;
assert.equal(initialArmyIndex, 180, 'Initial Army Index must be 180');

const launchRes = launchOffensiveCampaign(state, 'ash_citadel', {
  spearman: 10,
  archer: 6,
  cavalry: 2,
  engineer: 1,
});
assert.equal(launchRes.ok, true, 'Campaign against Ash Citadel should launch cleanly');
assert.ok(state.activeCampaign !== null, 'activeCampaign should be initialized');

const afterDispatchCounts = computeSoldierCounts(state.units);
assert.equal(afterDispatchCounts.spearman, 5, '10 spearmen removed from 15');
assert.equal(afterDispatchCounts.archer, 4, '6 archers removed from 10');
assert.equal(afterDispatchCounts.cavalry, 1, '2 cavalry removed from 3');
assert.equal(afterDispatchCounts.engineer, 2, '1 engineer removed from 3');

const homeIndexDuringRaid = computeMilitaryPowerReport(state).armyIndex;
assert.ok(homeIndexDuringRaid < initialArmyIndex, 'Home Army Index must drop while troops march away');

// 2. Treaty breach penalties apply when attacking a peace/trade kingdom
const breachState = createInitialGameState('normal');
breachState.phase = 'PLAYING';
const greenPlainsBefore = breachState.kingdoms.find((k) => k.id === 'green_plains')!;
const relationBefore = greenPlainsBefore.relation;
assert.equal(greenPlainsBefore.treaties.peace, true);
assert.equal(greenPlainsBefore.treaties.trade, true);

const breachLaunch = launchOffensiveCampaign(breachState, 'green_plains', {
  spearman: 8,
  archer: 5,
  cavalry: 2,
  engineer: 0,
});
assert.equal(breachLaunch.ok, true);
assert.equal(greenPlainsBefore.stance, 'war');
assert.equal(greenPlainsBefore.treaties.peace, false);
assert.equal(greenPlainsBefore.treaties.trade, false);
assert.ok(
  greenPlainsBefore.relation <= relationBefore - 90,
  'Breaking peace + trade + war declaration must apply steep relation penalty'
);

// 3. Marching -> Engaging -> Priority Switch -> Retreat -> Return restores survivors & loot <= carry cap
for (let i = 0; i < 25; i++) {
  stepOffensiveCampaign(state, 0.6);
  if (state.activeCampaign?.phase === 'engaging') break;
}
assert.equal(state.activeCampaign?.phase, 'engaging', 'Army should arrive at enemy gate');

setCampaignPriority(state, 'archers');
assert.equal(state.activeCampaign?.priority, 'archers');
setCampaignPriority(state, 'gate');
assert.equal(state.activeCampaign?.priority, 'gate');

for (let i = 0; i < 4; i++) {
  stepOffensiveCampaign(state, 1.0);
}

orderCampaignRetreat(state);
assert.equal(state.activeCampaign?.phase, 'returning', 'Retreat should move army into returning phase');

const survivorsBeforeArrival = { ...state.activeCampaign!.troopsAlive };
const carryCap = computeCarryCapacity(survivorsBeforeArrival);
const goldBeforeArrival = state.resources.gold;

for (let i = 0; i < 30; i++) {
  stepOffensiveCampaign(state, 0.6);
  if (!state.activeCampaign) break;
}
assert.equal(state.activeCampaign, null, 'Campaign completes upon returning home');
assert.ok(state.lastCampaignReport !== null, 'Battle report should be generated');
assert.equal(state.lastCampaignReport?.outcome, 'retreat');

const report = state.lastCampaignReport!;
const totalLoot =
  report.lootCaptured.gold +
  report.lootCaptured.stone +
  report.lootCaptured.wood +
  report.lootCaptured.iron +
  report.lootCaptured.food;
assert.ok(totalLoot <= carryCap, `Total loot (${totalLoot}) must not exceed carry capacity (${carryCap})`);
assert.ok(state.resources.gold >= goldBeforeArrival, 'Looted gold added to treasury');

const finalHomeCounts = computeSoldierCounts(state.units);
assert.equal(
  finalHomeCounts.spearman,
  5 + survivorsBeforeArrival.spearman,
  'Surviving spearmen return to home garrison'
);

// 4. Victory pauses in awaiting_decision, supports Loot vs Occupy, daily tribute, and blocks re-attack
const occState = createInitialGameState('normal');
occState.phase = 'PLAYING';
occState.resources.gold += 500;
occState.resources.food += 500;
const coralKingdom = occState.kingdoms.find((k) => k.id === 'coral_port')!;

const occLaunch = launchOffensiveCampaign(occState, 'coral_port', {
  spearman: 12,
  archer: 8,
  cavalry: 3,
  engineer: 2,
});
assert.equal(occLaunch.ok, true);

for (let i = 0; i < 25; i++) {
  stepOffensiveCampaign(occState, 0.6);
  if (occState.activeCampaign?.phase === 'engaging') break;
}
assert.equal(occState.activeCampaign?.phase, 'engaging');

// Simulate fortress falling
occState.activeCampaign!.enemyGateHp = 0;
occState.activeCampaign!.enemyGarrisonHp = 0;
stepOffensiveCampaign(occState, 1.0);
assert.equal(
  occState.activeCampaign?.phase,
  'awaiting_decision',
  'Defeated castle must pause at awaiting_decision for player choice (occupy vs loot)'
);

const preview = previewVictoryChoices(occState, occState.activeCampaign!, coralKingdom);
assert.ok(preview.lootChoice.loot.gold >= preview.occupyChoice.immediateLoot.gold);
assert.ok(preview.occupyChoice.garrisonStayCount >= 1);

const aliveBeforeOccupy = { ...occState.activeCampaign!.troopsAlive };
const totalAliveBefore = totalTroopCount(aliveBeforeOccupy);
const plan = computeOccupationGarrisonPlan(aliveBeforeOccupy);
assert.equal(plan.stayCount + plan.returningCount, totalAliveBefore);

// Add a pending enemy raid from coral_port to verify occupation cancels it
occState.expeditions.push({
  id: 'pending_coral_raid',
  kind: 'enemy_raid',
  kingdomId: 'coral_port',
  direction: 'inbound',
  progress: 0.4,
  durationSec: 20,
  label: 'غارة تجربة',
  payload: { armyStrength: 40 },
});

const occDecisionRes = resolveCampaignVictoryDecision(occState, 'occupy');
assert.equal(occDecisionRes.ok, true);
assert.equal(occState.activeCampaign?.phase, 'returning');
assert.equal(coralKingdom.occupied, true, 'Coral Port should now be marked occupied');
assert.equal(coralKingdom.garrisonAssigned, plan.stayCount);
assert.ok(
  occState.unlockedTechs.includes(coralKingdom.techBonusId),
  'Occupying a castle unlocks its military technology'
);
assert.equal(
  occState.expeditions.some((e) => e.id === 'pending_coral_raid'),
  false,
  'Occupying a castle cancels pending enemy raids from it'
);

// Complete return march and inspect battle report
for (let i = 0; i < 30; i++) {
  stepOffensiveCampaign(occState, 0.6);
  if (!occState.activeCampaign) break;
}
assert.equal(occState.activeCampaign, null);
assert.equal(occState.lastCampaignReport?.decision, 'occupy');
assert.equal(occState.lastCampaignReport?.garrisonDetachedCount, plan.stayCount);
const reportedLost = totalTroopCount(occState.lastCampaignReport!.troopsLost);
const reportedSurvived = totalTroopCount(occState.lastCampaignReport!.troopsSurvived);
assert.equal(
  reportedLost + reportedSurvived + plan.stayCount,
  totalTroopCount(occState.lastCampaignReport!.troopsSent),
  'Detached occupation garrison must not be counted as lost troops'
);

// Cannot launch another campaign against an occupied castle
const reattackRes = launchOffensiveCampaign(occState, 'coral_port', {
  spearman: 5,
  archer: 2,
  cavalry: 0,
  engineer: 0,
});
assert.equal(reattackRes.ok, false, 'Cannot attack an already occupied castle');

// Daily economy breakdown includes occupied castle tribute
const ecoWithOcc = computeDailyEconomyBreakdown(
  extractFacilityStates(occState.structures),
  computeSoldierCounts(occState.units),
  occState.resources.wood,
  40,
  occState.kingdoms
);
const ecoWithoutOcc = computeDailyEconomyBreakdown(
  extractFacilityStates(occState.structures),
  computeSoldierCounts(occState.units),
  occState.resources.wood,
  40,
  []
);
assert.ok(
  ecoWithOcc.grossIncomePerDay.gold > ecoWithoutOcc.grossIncomePerDay.gold,
  'Occupied kingdom must increase daily gold income via tribute'
);

// Loot decision leaves target kingdom unoccupied and awards 100% loot pool share
const lootState = createInitialGameState('normal');
lootState.phase = 'PLAYING';
lootState.resources.gold += 500;
lootState.resources.food += 500;
const ashKingdom = lootState.kingdoms.find((k) => k.id === 'ash_citadel')!;
launchOffensiveCampaign(lootState, 'ash_citadel', {
  spearman: 12,
  archer: 8,
  cavalry: 3,
  engineer: 2,
});
for (let i = 0; i < 25; i++) {
  stepOffensiveCampaign(lootState, 0.6);
  if (lootState.activeCampaign?.phase === 'engaging') break;
}
lootState.activeCampaign!.enemyGateHp = 0;
lootState.activeCampaign!.enemyGarrisonHp = 0;
stepOffensiveCampaign(lootState, 1.0);
assert.equal(lootState.activeCampaign?.phase, 'awaiting_decision');
const lootRes = resolveCampaignVictoryDecision(lootState, 'loot');
assert.equal(lootRes.ok, true);
assert.equal(ashKingdom.occupied ?? false, false, 'Loot decision keeps castle unoccupied');
assert.equal(lootState.activeCampaign?.victoryDecision, 'loot');
for (let i = 0; i < 30; i++) {
  stepOffensiveCampaign(lootState, 0.6);
  if (!lootState.activeCampaign) break;
}
assert.equal(lootState.lastCampaignReport?.decision, 'loot');

// Occupying all kingdoms triggers VICTORY
const winState = createInitialGameState('normal');
winState.phase = 'PLAYING';
winState.kingdoms.forEach((k) => {
  k.occupied = true;
});
stepGameSimulation(winState, 0.05);
assert.equal(winState.phase, 'VICTORY', 'Occupying all 4 kingdoms triggers victory');

console.log('CAMPAIGN_TEST_PASS');


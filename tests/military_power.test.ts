import assert from 'node:assert/strict';
import { computeMilitaryPowerReport, computeThreatLevel } from '../src/engine/military';
import { createInitialGameState } from '../src/engine/simulation';

// 1. Starting Army Index: 15*5 + 10*6 + 3*15 = 75 + 60 + 45 = 180 at 100% morale
const state = createInitialGameState('normal');
const report = computeMilitaryPowerReport(state);

assert.equal(report.rawPoints, 180, 'Starting raw combat points must equal 180');
assert.equal(report.moralePct, 100, 'Starting morale must be 100');
assert.equal(report.moraleFactor, 1.0, 'Morale factor at 100% morale must be 1.0');
assert.equal(report.armyIndex, 180, 'Starting Army Index must equal 180');

// Engineers must NOT be included in Army Index, and repair capacity is exposed separately
const engDetail = report.soldierDetails.find((s) => s.type === 'engineer');
assert.equal(engDetail?.totalPoints, 0, 'Engineers must contribute 0 points to Army Index');
assert.equal(report.engineerCount, 3, 'Starting engineers must equal 3');
assert.equal(report.engineerRepairPerSec, 12, '3 engineers * 4 HP/s = 12 HP/s');

// 2. Morale scaling: at 0% morale -> factor 0.5 -> index 90
state.morale = 0;
const lowMoraleReport = computeMilitaryPowerReport(state);
assert.equal(lowMoraleReport.armyIndex, 90, 'At 0% morale, Army Index must halve to 90');

// 3. Upgrade multiplier: 1 combat upgrade multiplies points by 1.4
state.morale = 100;
const barracks = state.structures.find((s) => s.type === 'barracks');
assert.ok(barracks, 'Barracks must exist');
barracks.level = 2;
const upgradedReport = computeMilitaryPowerReport(state);
assert.equal(upgradedReport.armyIndex, 252, 'Upgraded Army Index: 180 * 1.4 = 252');

// 4. Threat Thresholds: < 1x = low, 1x..2x = medium, > 2x = high
assert.equal(computeThreatLevel(179, 180), 'low', '< 1x must be low');
assert.equal(computeThreatLevel(180, 180), 'medium', '1x must be medium');
assert.equal(computeThreatLevel(360, 180), 'medium', '2x must be medium');
assert.equal(computeThreatLevel(361, 180), 'high', '> 2x must be high');

console.log('MILITARY_POWER_TEST_PASS', {
  startingArmyIndex: report.armyIndex,
  engineerRepairPerSec: report.engineerRepairPerSec,
  upgradedArmyIndex: upgradedReport.armyIndex,
  threatSample: report.threat,
});

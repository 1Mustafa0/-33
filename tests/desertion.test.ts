import assert from 'node:assert/strict';
import { GAME_BALANCE } from '../src/config/balance';
import { stepEconomyAndMorale } from '../src/engine/economy';
import type { SoldierType } from '../src/types/game';

// The game loop advances in tiny steps (max 0.05s). Desertion has to work at that step size,
// with the caller feeding `desertionProgress` back each tick and removing the deserters.
const STEP = 0.05;
const DAY = GAME_BALANCE.dayDurationSec;

function run(days: number, startResources: { food: number; gold: number }) {
  const resources = { food: startResources.food, gold: startResources.gold, wood: 100, stone: 100, iron: 10 };
  const soldiers: Record<SoldierType, number> = { spearman: 15, archer: 10, cavalry: 3, engineer: 3 };
  const total = () => Object.values(soldiers).reduce((a, b) => a + b, 0);
  let morale = 100;
  let progress = 0;
  let firstBelowThresholdTick = -1;
  const leftByDay: number[] = [];
  const ticks = Math.round((days * DAY) / STEP);
  for (let i = 1; i <= ticks; i++) {
    const r = stepEconomyAndMorale(resources, morale, [], soldiers, STEP, {
      includeProduction: false,
      desertionProgress: progress,
    });
    morale = r.morale;
    progress = r.desertionProgress;
    for (const [type, n] of Object.entries(r.desertedSoldiers) as Array<[SoldierType, number]>) {
      soldiers[type] -= n;
    }
    if (morale < GAME_BALANCE.moraleDesertionThreshold && firstBelowThresholdTick < 0) {
      firstBelowThresholdTick = i;
    }
    if (i % Math.round(DAY / STEP) === 0) leftByDay.push(total());
  }
  return { soldiers, total: total(), morale, firstBelowThresholdTick, leftByDay };
}

// Test 1: prolonged starvation makes soldiers leave, roughly one per day once morale is under 40
const starving = run(20, { food: 0, gold: 0 });
assert.equal(starving.morale, 0, 'morale bottoms out under starvation');
assert.ok(starving.firstBelowThresholdTick > 0, 'morale does fall under the desertion threshold');
const dayMoraleBroke = starving.firstBelowThresholdTick * STEP / DAY;
const daysUnderThreshold = 20 - dayMoraleBroke;
const lost = 31 - starving.total;
assert.ok(lost >= Math.floor(daysUnderThreshold) - 1, `expected ~1 deserter per day, lost ${lost} over ${daysUnderThreshold.toFixed(1)} days`);
assert.ok(lost <= Math.ceil(daysUnderThreshold) + 1, `no mass exodus: lost ${lost} over ${daysUnderThreshold.toFixed(1)} days`);

// Test 2: nobody leaves while the army is fed and paid
const healthy = run(20, { food: 99999, gold: 99999 });
assert.equal(healthy.total, 31, 'a fed and paid army keeps every soldier');
assert.equal(healthy.morale, 100);

// Test 3: with nobody left to desert, the counter does not run away and nothing goes negative
const tiny = stepEconomyAndMorale(
  { food: 0, gold: 0, wood: 0, stone: 0, iron: 0 },
  0,
  [],
  { spearman: 0, archer: 0, cavalry: 0, engineer: 0 },
  DAY * 5,
  { includeProduction: false, desertionProgress: 0.9 }
);
assert.deepEqual(tiny.desertedSoldiers, {}, 'no soldiers -> no deserters');
assert.equal(tiny.desertionProgress, 0, 'progress is reset when nobody is left');

// Test 4: a long gap (e.g. the tab was in the background) can remove several soldiers at once, never more than exist
const gap = stepEconomyAndMorale(
  { food: 0, gold: 0, wood: 0, stone: 0, iron: 0 },
  10,
  [],
  { spearman: 1, archer: 0, cavalry: 0, engineer: 1 },
  DAY * 5,
  { includeProduction: false, desertionProgress: 0 }
);
const gone = Object.values(gap.desertedSoldiers).reduce((a, b) => a + (b ?? 0), 0);
assert.equal(gone, 2, 'a 5-day gap removes the two available soldiers and no more');

console.log('desertion.test.ts: all desertion checks passed');

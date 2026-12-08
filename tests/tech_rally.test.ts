import assert from 'node:assert/strict';
import {
  createInitialGameState,
  getRallySimPoint,
  setRallyPoint,
  stepGameSimulation,
} from '../src/engine/simulation';
import { getTechBonuses, getTechStatus, startResearch, getProductionModifiers } from '../src/engine/tech';
import { TECH_NODES, TECH_BY_ID } from '../src/data/techTree';
import { isoGridToSimPoint } from '../src/engine/isoGrid';

// ── Tech tree data integrity ──
for (const n of TECH_NODES) {
  for (const q of n.requires) {
    assert.ok(TECH_BY_ID[q], `${n.id} requires unknown ${q}`);
    assert.ok(TECH_BY_ID[q].tier <= n.tier, `${n.id} prerequisite ${q} is a higher tier`);
  }
}

// ── Research flow ──
const s = createInitialGameState('normal', 515);
s.phase = 'PLAYING';
s.resources = { food: 999, wood: 999, stone: 999, iron: 999, gold: 999 };
assert.equal(getTechStatus(s, TECH_BY_ID.eco_plow), 'available');
assert.equal(getTechStatus(s, TECH_BY_ID.eco_rotation), 'locked_prereq');
assert.equal(startResearch(s, 'eco_rotation').ok, false);
const goldBefore = s.resources.gold;
assert.equal(startResearch(s, 'eco_plow').ok, true);
assert.equal(s.resources.gold, goldBefore - 40, 'research cost is paid up front');
assert.equal(startResearch(s, 'eco_saw').ok, false, 'only one research at a time');
const foodModBefore = getProductionModifiers(s)?.food ?? 1;
for (let i = 0; i < 40 * 20; i++) stepGameSimulation(s, 0.05);
assert.ok(s.research!.done.includes('eco_plow'), 'research completes');
assert.ok(getTechBonuses(s).food > 0.149);
s.popularity!.value = 50; // isolate tech from mood
assert.ok((getProductionModifiers(s)?.food ?? 1) > foodModBefore, 'food production modifier rises');
assert.equal(getTechStatus(s, TECH_BY_ID.eco_rotation), 'locked_tier', 'tier-2 tech needs keep level 2');

// ── Rally point ──
const r = createInitialGameState('normal', 516);
r.phase = 'PLAYING';
assert.equal(setRallyPoint(r, 5, 5).ok, false, 'outside walls rejected');
assert.equal(setRallyPoint(r, 24, 24).ok, false, 'keep tile rejected');
assert.equal(setRallyPoint(r, 21, 21).ok, true, 'plaza tile accepted');
const unit = r.units.find((u) => u.faction === 'player' && u.unitClass === 'spearman')!;
const target = getRallySimPoint(r, unit);
const expected = isoGridToSimPoint(21.5, 21.5);
assert.ok(Math.hypot(target.x - expected.x, target.y - expected.y) < 80, 'formation stays near rally point');
for (let i = 0; i < 40 * 20; i++) stepGameSimulation(r, 0.05);
assert.ok(Math.hypot(unit.x - target.x, unit.y - target.y) < 40, 'idle spearman walks to rally point');

console.log('TECH_RALLY_TEST_PASS');

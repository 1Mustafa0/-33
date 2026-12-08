import assert from 'node:assert/strict';
import { createInitialGameState, hireMercenaryUnit, stepGameSimulation } from '../src/engine/simulation';
import { buildCivic, stepDailyPopularity } from '../src/engine/civic';
import { canHireMercenary, countMercenaries, mercenaryCap } from '../src/engine/mercenaries';

const s = createInitialGameState('normal', 2024);
s.phase = 'PLAYING';
s.resources = { food: 500, wood: 999, stone: 999, iron: 50, gold: 2000 };
assert.equal(canHireMercenary(s, 'slave').ok, false, 'needs the camp first');
const keep = s.structures.find((x) => x.id === 'keep_main')!;
keep.level = 2;
assert.ok(buildCivic(s, 'mercenary_camp').ok);
const armyBefore = s.units.filter((u) => u.faction === 'player').length;
const pop = s.civilianPopulation;
assert.ok(hireMercenaryUnit(s, 'swordsman').ok);
assert.equal(s.units.filter((u) => u.faction === 'player').length, armyBefore + 1);
assert.equal(s.civilianPopulation, pop, 'mercenaries cost no citizens');
const sword = s.units.find((u) => u.merc === 'swordsman')!;
assert.equal(sword.maxHp, 210);
assert.equal(canHireMercenary(s, 'assassin').ok, false, 'tier-2 needs keep 3');
keep.level = 3;
assert.ok(hireMercenaryUnit(s, 'horse_archer').ok);
assert.ok(s.units.find((u) => u.merc === 'horse_archer')!.range >= 140);

// cap
keep.level = 1;
while (countMercenaries(s) < mercenaryCap(s)) hireMercenaryUnit(s, 'slave');
assert.equal(hireMercenaryUnit(s, 'slave').ok, false, 'cap enforced');

// wages
const gold = s.resources.gold;
stepDailyPopularity(s);
assert.ok(s.resources.gold <= gold - countMercenaries(s) * 0.5 + 200, 'wages paid');

// workshops add weapons
assert.ok(buildCivic(s, 'fletcher').ok);
const w0 = s.workshopInventory!.forgedWeapons;
stepDailyPopularity(s);
assert.equal(s.workshopInventory!.forgedWeapons, w0 + 2);
for (let i = 0; i < 400; i++) stepGameSimulation(s, 0.05);
console.log('MERC_TEST_PASS');

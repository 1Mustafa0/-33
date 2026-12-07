import assert from 'node:assert/strict';
import { GAME_BALANCE } from '../src/config/balance';
import {
  checkRecruitmentEligibility,
  createInitialGameState,
  ensurePopulationState,
  getRecruitmentSummary,
  recruitSoldier,
  stepGameSimulation,
} from '../src/engine/simulation';

// 1. Starting recruitment logistics snapshot
const state = createInitialGameState('normal', 801);
state.phase = 'PLAYING';
const initialSummary = getRecruitmentSummary(state);
assert.equal(initialSummary.totalCitizens, 44, 'Starting population must be 44 (40 working + 4 free)');
assert.equal(initialSummary.maxPopulation, 56, 'Keep Level 1 max population cap must be 56');
assert.equal(initialSummary.availableRecruits, 4, 'Must start with 4 free townsfolk available for recruitment');
assert.equal(initialSummary.forgedWeapons, 10, 'Warehouse starts with 10 forged weapons');
assert.equal(initialSummary.craftedTools, 14, 'Warehouse starts with 14 crafted tools');

// 2. Spearman consumes 1 weapon, 1 citizen, 25 gold, 5 wood, 5 food
const goldBeforeSpear = state.resources.gold;
const woodBeforeSpear = state.resources.wood;
const foodBeforeSpear = state.resources.food;
const spearRes = recruitSoldier(state, 'spearman');
assert.equal(spearRes.ok, true, 'Spearman recruitment should succeed initially');
assert.equal(state.workshopInventory!.forgedWeapons, 9, 'Spearman consumes 1 forged weapon');
assert.equal(state.civilianPopulation, 43, 'Spearman enlists 1 citizen from population');
assert.equal(state.resources.gold, goldBeforeSpear - 25);
assert.equal(state.resources.wood, woodBeforeSpear - 5);
assert.equal(state.resources.food, foodBeforeSpear - 5);

// 3. Cavalry consumes 2 weapons, 1 citizen, 80 gold, 5 iron, 10 food
const ironBeforeCav = state.resources.iron;
const cavRes = recruitSoldier(state, 'cavalry');
assert.equal(cavRes.ok, true, 'Cavalry recruitment should succeed with sufficient weapons, iron, gold, and recruits');
assert.equal(state.workshopInventory!.forgedWeapons, 7, 'Cavalry consumes 2 forged weapons');
assert.equal(state.civilianPopulation, 42);
assert.equal(state.resources.iron, ironBeforeCav - 5);

// 4. Engineer consumes 2 crafted tools (NOT weapons), 1 citizen, 35 gold, 10 wood, 5 food
const engRes = recruitSoldier(state, 'engineer');
assert.equal(engRes.ok, true);
assert.equal(state.workshopInventory!.craftedTools, 12, 'Engineer consumes 2 crafted tools from tool warehouse');
assert.equal(state.workshopInventory!.forgedWeapons, 7, 'Engineer must not consume forged weapons');
assert.equal(state.civilianPopulation, 41);

// 5. Recruiting the 4th free citizen leaves 0 available recruits -> next recruit fails UNTIL a facility worker is freed
const archerRes = recruitSoldier(state, 'archer');
assert.equal(archerRes.ok, true, '4th free citizen can be recruited as archer');
assert.equal(getRecruitmentSummary(state).availableRecruits, 0, 'All 4 free citizens are now enlisted');

const blockedByPop = checkRecruitmentEligibility(state, 'spearman');
assert.equal(blockedByPop.ok, false, 'Recruitment must fail when 0 citizens are available');
assert.ok(blockedByPop.missing.population > 0);
assert.equal(recruitSoldier(state, 'spearman').ok, false);

// Free 1 farm worker -> immediately unlocks 1 available recruit
const farm = state.structures.find((s) => s.id === 'farm_1')!;
farm.workersAssigned -= 1;
assert.equal(getRecruitmentSummary(state).availableRecruits, 1);
assert.equal(recruitSoldier(state, 'spearman').ok, true, 'Unassigning 1 worker unlocks recruitment');

// 6. Depleting weapons blocks melee/archer recruitment even when gold & population are abundant; Forge production restores weapons!
state.civilianPopulation = 50;
state.resources.gold = 500;
state.resources.wood = 200;
state.resources.food = 300;
state.workshopInventory!.forgedWeapons = 0;

const blockedByWeapons = checkRecruitmentEligibility(state, 'spearman');
assert.equal(blockedByWeapons.ok, false, 'Spearman must be blocked when warehouse forgedWeapons === 0');
assert.equal(blockedByWeapons.missing.weapons, 1);

const blockedCavByWeapons = checkRecruitmentEligibility(state, 'cavalry');
assert.equal(blockedCavByWeapons.ok, false, 'Cavalry must require 2 forgedWeapons');
assert.equal(blockedCavByWeapons.missing.weapons, 2);

// Engineer still works if tools are available even when weapons = 0!
assert.equal(checkRecruitmentEligibility(state, 'engineer').ok, true, 'Engineer needs crafted tools, not swords');

// Assign 4 workers to forge_1 and run simulation for 7 seconds -> forge cart produces weapons -> unlocks spearman!
const forge = state.structures.find((s) => s.id === 'forge_1')!;
forge.workersAssigned = 4;
for (let i = 0; i < 140; i++) {
  stepGameSimulation(state, 0.05);
}
assert.ok(
  state.workshopInventory!.forgedWeapons >= 1,
  `Forge deliveries should restock forgedWeapons (got ${state.workshopInventory!.forgedWeapons})`
);
assert.equal(checkRecruitmentEligibility(state, 'spearman').ok, true, 'Weapon restock unlocks spearman recruitment');

// 7. Destroying barracks or depleting gold blocks recruitment
state.resources.gold = 10;
assert.ok(checkRecruitmentEligibility(state, 'spearman').missing.gold > 0);
state.resources.gold = 300;
const barracks = state.structures.find((s) => s.id === 'barracks_1')!;
barracks.hp = 0;
assert.equal(checkRecruitmentEligibility(state, 'spearman').missing.barracks, true);
barracks.hp = barracks.maxHp;

// 8. Upgrading Keep expands maxPopulation (+8) and healthy days grow population
const keep = state.structures.find((s) => s.id === 'keep_main')!;
keep.level = 2;
ensurePopulationState(state);
assert.equal(state.maxPopulation, 64, 'Keep Level 2 must raise maxPopulation to 64');

// Growth needs roofs: unhoused citizens throttle births, so provide housing for the grown population
state.builtHouses = Math.ceil((state.maxPopulation! - 8) / GAME_BALANCE.demographics.membersPerHouse);
const popBeforeDay = state.civilianPopulation!;
state.dayProgress = 0.997;
stepGameSimulation(state, 0.05);
assert.ok(
  state.civilianPopulation! > popBeforeDay,
  `Healthy food & morale should grow population on new day (${popBeforeDay} -> ${state.civilianPopulation})`
);

console.log('RECRUITMENT_ECONOMY_TEST_PASS');

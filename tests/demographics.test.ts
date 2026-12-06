import assert from 'node:assert/strict';
import { GAME_BALANCE } from '../src/config/balance';
import {
  buildResidentialHouse,
  computeHousingSummary,
  computePopulationDynamics,
  stepDailyDemographics,
} from '../src/engine/demographics';
import { createInitialGameState, stepGameSimulation } from '../src/engine/simulation';

// 1. Family split: Royal family (in Keep) + Citizen families summing strictly to civilianPopulation (44)
{
  const state = createInitialGameState('normal', 901);
  assert.equal(state.royalFamily?.length, GAME_BALANCE.demographics.royalFamilyCount);
  const famSum = (state.citizenFamilies ?? []).reduce((s, f) => s + f.members, 0);
  assert.equal(famSum, state.civilianPopulation, 'Sum of citizen families must equal civilianPopulation');
  assert.equal(famSum, 44);

  const housing = computeHousingSummary(state);
  assert.equal(housing.royalFamilyCount, 5);
  assert.equal(housing.commonerPopulation, 44);
  assert.equal(housing.totalPopulationWithRoyals, 49);
  assert.equal(housing.housesRequired, Math.ceil(44 / GAME_BALANCE.demographics.membersPerHouse)); // 8
  assert.equal(housing.builtHouses, 7);
  assert.equal(housing.housingCapacity, 42);
  assert.equal(housing.housingDeficit, 1);
  assert.equal(housing.unhousedCitizens, 2);
  assert.equal(housing.needsNewHouse, true);
}

// 2. Building a new residential house obeys cost & equation and eliminates deficit
{
  const state = createInitialGameState('normal', 902);
  const woodBefore = state.resources.wood;
  const stoneBefore = state.resources.stone;
  const goldBefore = state.resources.gold;

  const built = buildResidentialHouse(state);
  assert.equal(built.ok, true);
  assert.equal(built.builtHouses, 8);
  assert.equal(state.resources.wood, woodBefore - (GAME_BALANCE.demographics.houseBuildCost.wood ?? 0));
  assert.equal(state.resources.stone, stoneBefore - (GAME_BALANCE.demographics.houseBuildCost.stone ?? 0));
  assert.equal(state.resources.gold, goldBefore - (GAME_BALANCE.demographics.houseBuildCost.gold ?? 0));

  const housing = computeHousingSummary(state);
  assert.equal(housing.housingCapacity, 48);
  assert.equal(housing.housingDeficit, 0);
  assert.equal(housing.unhousedCitizens, 0);
  assert.equal(housing.needsNewHouse, false);
  assert.equal(
    state.citizenFamilies?.every((f) => f.assignedHouseIndex !== null),
    true,
    'Every citizen family must be housed once deficit is resolved'
  );
}

// 3. Growth & mortality equations reflect nutrition, housing & famine logically
{
  const prosperous = createInitialGameState('normal', 903);
  prosperous.phase = 'PLAYING';
  prosperous.resources.food = 300;
  prosperous.morale = 100;
  buildResidentialHouse(prosperous); // resolve deficit
  const prospReport = computePopulationDynamics(prosperous);
  assert.ok(
    prospReport.dailyBirthRate > prospReport.dailyDeathRate,
    'Prosperous well-housed castle must have net positive daily growth'
  );

  // Overcrowding & famine produce strong mortality and zero births
  const crisis = createInitialGameState('normal', 904);
  crisis.phase = 'PLAYING';
  crisis.resources.food = 0;
  crisis.morale = 25;
  crisis.civilianPopulation = 60; // with builtHouses=7 (cap 42) => 18 unhoused
  const crisisReport = computePopulationDynamics(crisis);
  assert.equal(crisisReport.dailyBirthRate, 0, 'Starving & demoralized settlement must have 0 births');
  assert.ok(
    crisisReport.dailyDeathRate > 1.5,
    `Famine + unhoused exposure must produce clear mortality rate (got ${crisisReport.dailyDeathRate})`
  );

  const popBefore = crisis.civilianPopulation;
  stepDailyDemographics(crisis);
  assert.ok(crisis.civilianPopulation < popBefore, 'Famine mortality day step must shrink population');
  assert.ok((crisis.totalDeaths ?? 0) >= 1, 'totalDeaths counter must increment');
  const famSumAfter = (crisis.citizenFamilies ?? []).reduce((s, f) => s + f.members, 0);
  assert.equal(famSumAfter, crisis.civilianPopulation, 'Citizen family member sum must stay synced');
}

// 4. Multi-day peaceful prosperity increases population & dynamically increases housing requirement
{
  const state = createInitialGameState('normal', 905);
  state.phase = 'PLAYING';
  state.units = state.units.filter((u) => u.faction !== 'enemy');
  state.resources.food = 600;
  state.morale = 100;
  buildResidentialHouse(state); // 8 houses, cap 48 (44 starting pop)

  const popStart = state.civilianPopulation!;
  for (let d = 0; d < 4; d++) {
    state.dayProgress = 0.997;
    stepGameSimulation(state, 0.05);
  }
  assert.ok(
    (state.civilianPopulation ?? 0) > popStart,
    'Peaceful surplus days must grow civilian population'
  );
  assert.ok((state.totalBirths ?? 0) >= 1, 'totalBirths must track cumulative births');
  const postHousing = computeHousingSummary(state);
  assert.equal(postHousing.housesRequired, Math.ceil((state.civilianPopulation ?? 0) / 6));
}

console.log('DEMOGRAPHICS_TEST_PASS');

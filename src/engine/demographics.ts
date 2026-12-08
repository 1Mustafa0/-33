import { GAME_BALANCE } from '../config/balance';
import { popularityBirthFactor, popularityEmigrationFraction } from './civic';
import type {
  CitizenFamily,
  GameState,
  HousingSummary,
  PopulationDynamicsReport,
  RoyalFamilyMember,
} from '../types/game';

const ROYAL_FAMILY_TEMPLATE: RoyalFamilyMember[] = [
  {
    id: 'rf_king',
    name: 'السلطان سيف الدين',
    title: 'حاكم القلعة',
    role: 'القيادة العليا والعدل',
    age: 42,
  },
  {
    id: 'rf_queen',
    name: 'الأميرة نور الهدى',
    title: 'عقيلة الحاكم',
    role: 'رعاية شؤون القصر والرعية',
    age: 36,
  },
  {
    id: 'rf_heir',
    name: 'الأمير صلاح الدين',
    title: 'ولي العهد',
    role: 'قيادة الفرسان وحرس القصبة',
    age: 20,
  },
  {
    id: 'rf_daughter',
    name: 'الأميرة ياسمينة',
    title: 'ابنة الحاكم',
    role: 'الإشراف على مخازن الغلال',
    age: 16,
  },
  {
    id: 'rf_vizier',
    name: 'القائد عماد الدين',
    title: 'شقيق الحاكم ونائبه',
    role: 'إدارة التحصينات والحامية',
    age: 39,
  },
];

const CITIZEN_FAMILY_TEMPLATES: Array<{ id: string; surname: string; trade: string }> = [
  { id: 'fam_1', surname: 'آل الحداد', trade: 'الحدادة وصناعة السلاح' },
  { id: 'fam_2', surname: 'آل الفلاح', trade: 'زراعة الحقول والغلال' },
  { id: 'fam_3', surname: 'آل القافلة', trade: 'التجارة وسوق القوافل' },
  { id: 'fam_4', surname: 'آل الصخر', trade: 'قطع الحجارة والبناء' },
  { id: 'fam_5', surname: 'آل السنديان', trade: 'تحطيب الغابات والنجارة' },
  { id: 'fam_6', surname: 'آل السقيا', trade: 'خدمة البئر والساحة' },
  { id: 'fam_7', surname: 'آل المرابط', trade: 'تجهيز الثكنات والعتاد' },
  { id: 'fam_8', surname: 'آل البناء', trade: 'ترميم الأسوار والجسور' },
  { id: 'fam_9', surname: 'آل الطحان', trade: 'طحن القمح والتموين' },
  { id: 'fam_10', surname: 'آل الخراز', trade: 'صناعة الجلود والدروع' },
  { id: 'fam_11', surname: 'آل العطار', trade: 'التداوي والأعشاب' },
  { id: 'fam_12', surname: 'آل السراج', trade: 'إسراج الخيل والسرج' },
  { id: 'fam_13', surname: 'آل النجار', trade: 'نجارة العربات والسلالم' },
  { id: 'fam_14', surname: 'آل الدار', trade: 'ضيافة القصر والخدمة' },
];

export function createInitialRoyalFamily(): RoyalFamilyMember[] {
  return ROYAL_FAMILY_TEMPLATE.map((m) => ({ ...m }));
}

function splitAgeBuckets(members: number): { adults: number; children: number; elders: number } {
  const safe = Math.max(0, Math.round(members));
  if (safe === 0) return { adults: 0, children: 0, elders: 0 };
  if (safe === 1) return { adults: 1, children: 0, elders: 0 };
  if (safe === 2) return { adults: 1, children: 1, elders: 0 };
  const elders = safe >= 5 ? 1 : 0;
  const children = Math.max(1, Math.floor((safe - elders) * 0.35));
  const adults = safe - elders - children;
  return { adults, children, elders };
}

export function createInitialCitizenFamilies(
  totalCommoners: number = GAME_BALANCE.startingPopulation,
  builtHouses: number = GAME_BALANCE.demographics.startingBuiltHouses
): CitizenFamily[] {
  const perHouse = GAME_BALANCE.demographics.membersPerHouse;
  const families: CitizenFamily[] = [];
  let remaining = Math.max(0, Math.round(totalCommoners));

  for (let i = 0; i < CITIZEN_FAMILY_TEMPLATES.length && remaining > 0; i++) {
    const tpl = CITIZEN_FAMILY_TEMPLATES[i];
    const isLast = i === CITIZEN_FAMILY_TEMPLATES.length - 1;
    const count = isLast ? remaining : Math.min(perHouse, remaining);
    remaining -= count;
    const ages = splitAgeBuckets(count);
    families.push({
      id: tpl.id,
      surname: tpl.surname,
      trade: tpl.trade,
      members: count,
      ...ages,
      assignedHouseIndex: i < builtHouses ? i + 1 : null,
    });
  }
  return families;
}

function assignFamilyHouses(families: CitizenFamily[], builtHouses: number): void {
  families.forEach((f, idx) => {
    f.assignedHouseIndex = idx < builtHouses ? idx + 1 : null;
  });
}

export function syncCitizenFamiliesWithPopulation(state: GameState): void {
  const perHouse = GAME_BALANCE.demographics.membersPerHouse;
  const builtHouses = Math.max(
    1,
    Math.min(
      GAME_BALANCE.demographics.maxHouses,
      state.builtHouses ?? GAME_BALANCE.demographics.startingBuiltHouses
    )
  );
  const target = Math.max(0, Math.round(state.civilianPopulation ?? GAME_BALANCE.startingPopulation));

  if (!Array.isArray(state.citizenFamilies) || state.citizenFamilies.length === 0) {
    state.citizenFamilies = createInitialCitizenFamilies(target, builtHouses);
    return;
  }

  let currentTotal = state.citizenFamilies.reduce((sum, f) => sum + Math.max(0, f.members), 0);

  // Add population into under-full families first, then spawn new families up to 14
  while (currentTotal < target) {
    const underCap = state.citizenFamilies.find((f) => f.members < perHouse);
    if (underCap) {
      underCap.members += 1;
      const ages = splitAgeBuckets(underCap.members);
      underCap.adults = ages.adults;
      underCap.children = ages.children;
      underCap.elders = ages.elders;
      currentTotal += 1;
      continue;
    }

    if (state.citizenFamilies.length < CITIZEN_FAMILY_TEMPLATES.length) {
      const tpl = CITIZEN_FAMILY_TEMPLATES[state.citizenFamilies.length];
      const ages = splitAgeBuckets(1);
      state.citizenFamilies.push({
        id: tpl.id,
        surname: tpl.surname,
        trade: tpl.trade,
        members: 1,
        ...ages,
        assignedHouseIndex: null,
      });
      currentTotal += 1;
      continue;
    }

    // All 14 families exist: expand smallest family
    const smallest = [...state.citizenFamilies].sort((a, b) => a.members - b.members)[0];
    smallest.members += 1;
    const ages = splitAgeBuckets(smallest.members);
    smallest.adults = ages.adults;
    smallest.children = ages.children;
    smallest.elders = ages.elders;
    currentTotal += 1;
  }

  // Remove population from tail/unhoused families first while preserving core households
  while (currentTotal > target && state.citizenFamilies.length > 0) {
    const lastIdx = state.citizenFamilies.length - 1;
    const tail = state.citizenFamilies[lastIdx];
    if (tail.members > 1) {
      tail.members -= 1;
      const ages = splitAgeBuckets(tail.members);
      tail.adults = ages.adults;
      tail.children = ages.children;
      tail.elders = ages.elders;
      currentTotal -= 1;
    } else if (state.citizenFamilies.length > 1) {
      state.citizenFamilies.pop();
      currentTotal -= 1;
    } else {
      tail.members = 0;
      tail.adults = 0;
      tail.children = 0;
      tail.elders = 0;
      currentTotal -= 1;
    }
  }

  assignFamilyHouses(state.citizenFamilies, builtHouses);
}

export function ensureDemographicsState(state: GameState): void {
  if (!Array.isArray(state.royalFamily) || state.royalFamily.length === 0) {
    state.royalFamily = createInitialRoyalFamily();
  }
  if (typeof state.maxHouses !== 'number') {
    state.maxHouses = GAME_BALANCE.demographics.maxHouses;
  }
  if (typeof state.builtHouses !== 'number') {
    state.builtHouses = GAME_BALANCE.demographics.startingBuiltHouses;
  }
  if (typeof state.populationGrowthAccum !== 'number') {
    state.populationGrowthAccum = 0;
  }
  if (typeof state.populationDeathAccum !== 'number') {
    state.populationDeathAccum = 0;
  }
  if (typeof state.totalBirths !== 'number') {
    state.totalBirths = 0;
  }
  if (typeof state.totalDeaths !== 'number') {
    state.totalDeaths = 0;
  }
  if (typeof state.lastDayBirths !== 'number') {
    state.lastDayBirths = 0;
  }
  if (typeof state.lastDayDeaths !== 'number') {
    state.lastDayDeaths = 0;
  }
  syncCitizenFamiliesWithPopulation(state);
}

/**
 * Housing equation:
 *   housesRequired = ceil(commonerPopulation / membersPerHouse)
 *   housingCapacity = builtHouses * membersPerHouse
 *   housingDeficit = max(0, housesRequired - builtHouses)
 */
export function computeHousingSummary(state: GameState): HousingSummary {
  const cfg = GAME_BALANCE.demographics;
  const royalFamilyCount = Array.isArray(state.royalFamily)
    ? state.royalFamily.length
    : cfg.royalFamilyCount;
  const commonerPopulation = Math.max(
    0,
    Math.round(state.civilianPopulation ?? GAME_BALANCE.startingPopulation)
  );
  const builtHouses = Math.max(
    0,
    Math.min(cfg.maxHouses, Math.round(state.builtHouses ?? cfg.startingBuiltHouses))
  );
  const maxHouses = state.maxHouses ?? cfg.maxHouses;
  const membersPerHouse = cfg.membersPerHouse;
  const housesRequired = Math.ceil(commonerPopulation / membersPerHouse);
  const housingCapacity = builtHouses * membersPerHouse;
  const housingDeficit = Math.max(0, housesRequired - builtHouses);
  const unhousedCitizens = Math.max(0, commonerPopulation - housingCapacity);
  const occupancyPct =
    housingCapacity > 0
      ? Math.min(100, Math.round((Math.min(commonerPopulation, housingCapacity) / housingCapacity) * 100))
      : 100;
  const nextHouseThresholdPop = housingCapacity + 1;

  return {
    royalFamilyCount,
    commonerPopulation,
    totalPopulationWithRoyals: royalFamilyCount + commonerPopulation,
    membersPerHouse,
    builtHouses,
    maxHouses,
    housesRequired,
    housingCapacity,
    housingDeficit,
    unhousedCitizens,
    occupancyPct,
    nextHouseThresholdPop,
    needsNewHouse: housingDeficit > 0,
  };
}

/**
 * Logical Population Growth & Mortality Equations:
 *   Growth = P * 0.024 * nutritionFactor * housingFactor * moraleFactor   (0 in siege/famine/low morale/at cap)
 *   Mortality = (naturalDeaths + exposureDeaths) * wellSanitationFactor + famineDeaths + siegeStressDeaths + lowMoraleDeaths
 */
export function computePopulationDynamics(state: GameState): PopulationDynamicsReport {
  const cfg = GAME_BALANCE.demographics;
  const housing = computeHousingSummary(state);
  const pop = housing.commonerPopulation;
  const maxPop = state.maxPopulation ?? GAME_BALANCE.basePopulationCap + GAME_BALANCE.populationCapPerKeepLevel;
  const food = Math.max(0, state.resources.food ?? 0);
  const morale = state.morale ?? GAME_BALANCE.startingMorale;
  const enemiesAlive = state.units.some((u) => u.faction === 'enemy' && u.hp > 0);
  const peaceActive = !enemiesAlive;
  const atCap = pop >= maxPop;

  const nutritionFactor =
    food >= 120 ? 1.25 : food >= 40 ? 1.0 : food >= 20 ? 0.65 : food > 0 ? 0.25 : 0;

  const housingFactor =
    housing.unhousedCitizens === 0
      ? housing.housingCapacity > pop
        ? 1.15
        : 1.0
      : Math.max(cfg.unhousedBirthFloor, 1.0 - housing.unhousedCitizens * cfg.unhousedBirthPenaltyEach);

  const moraleFactor = morale >= 85 ? 1.2 : morale >= 65 ? 1.0 : morale >= 45 ? 0.55 : 0;

  const baseRate = pop * cfg.baseDailyBirthFraction * popularityBirthFactor(state);
  const dailyBirthRate =
    peaceActive && !atCap
      ? Number((baseRate * nutritionFactor * housingFactor * moraleFactor).toFixed(2))
      : 0;

  // NOTE: `village_well` is not a buildable structure in state.structures (it exists only as a
  // decorative blueprint/canvas anchor), so `well` is normally undefined and the sanitation bonus
  // is effectively always on. It only switches off if a well structure is added and destroyed.
  const well = state.structures.find((s) => s.id === 'village_well');
  const wellIntact = !well || (well.built && well.hp > 0);
  const wellSanitationFactor = wellIntact ? cfg.wellSanitationFactor : 1.0;

  const naturalDeaths = pop * cfg.naturalDeathFraction;
  const exposureDeaths = housing.unhousedCitizens * cfg.exposureDeathPerUnhoused;
  const famineDeaths =
    food <= 0
      ? pop * cfg.famineDeathFraction
      : food < 15
      ? pop * cfg.lowFoodDeathFraction
      : 0;
  const siegeStressDeaths =
    (!peaceActive ? pop * cfg.siegeStressDeathFraction : 0) +
    (morale < 35 ? pop * cfg.lowMoraleDeathFraction : 0);

  const emigrants = pop * popularityEmigrationFraction(state);
  const rawMortality =
    (naturalDeaths + exposureDeaths) * wellSanitationFactor + famineDeaths + siegeStressDeaths + emigrants;
  const dailyDeathRate = pop > 0 ? Number(rawMortality.toFixed(2)) : 0;

  return {
    dailyBirthRate,
    dailyDeathRate,
    netDailyChange: Number((dailyBirthRate - dailyDeathRate).toFixed(2)),
    growthFactors: {
      baseRate: Number(baseRate.toFixed(2)),
      nutritionFactor,
      housingFactor: Number(housingFactor.toFixed(2)),
      moraleFactor,
      peaceActive,
      atCap,
    },
    mortalityFactors: {
      naturalDeaths: Number((naturalDeaths * wellSanitationFactor).toFixed(2)),
      exposureDeaths: Number((exposureDeaths * wellSanitationFactor).toFixed(2)),
      famineDeaths: Number(famineDeaths.toFixed(2)),
      siegeStressDeaths: Number(siegeStressDeaths.toFixed(2)),
      wellSanitationFactor,
    },
    totalBirths: state.totalBirths ?? 0,
    totalDeaths: state.totalDeaths ?? 0,
    lastDayBirths: state.lastDayBirths ?? 0,
    lastDayDeaths: state.lastDayDeaths ?? 0,
  };
}

function unassignExcessWorkers(state: GameState): void {
  const pop = state.civilianPopulation ?? GAME_BALANCE.startingPopulation;
  let totalAssigned = state.structures.reduce((sum, s) => sum + (s.workersAssigned ?? 0), 0);
  while (totalAssigned > pop) {
    const busiest = state.structures
      .filter((s) => (s.workersAssigned ?? 0) > 0)
      .sort((a, b) => (b.workersAssigned ?? 0) - (a.workersAssigned ?? 0))[0];
    if (!busiest) break;
    busiest.workersAssigned -= 1;
    totalAssigned -= 1;
  }
}

export function stepDailyDemographics(
  state: GameState,
  onChronicle?: (category: 'economy' | 'combat', text: string) => void
): { births: number; deaths: number; housing: HousingSummary } {
  ensureDemographicsState(state);
  const report = computePopulationDynamics(state);
  const maxPop =
    state.maxPopulation ?? GAME_BALANCE.basePopulationCap + GAME_BALANCE.populationCapPerKeepLevel;

  state.populationGrowthAccum = (state.populationGrowthAccum ?? 0) + report.dailyBirthRate;
  state.populationDeathAccum = (state.populationDeathAccum ?? 0) + report.dailyDeathRate;

  let births = Math.floor(state.populationGrowthAccum);
  state.populationGrowthAccum -= births;

  let deaths = Math.floor(state.populationDeathAccum);
  state.populationDeathAccum -= deaths;

  let pop = Math.max(0, state.civilianPopulation ?? GAME_BALANCE.startingPopulation);
  const maxAddable = Math.max(0, maxPop - pop);
  if (births > maxAddable) {
    births = maxAddable;
  }
  pop += births;

  if (deaths > pop) {
    deaths = pop;
  }
  pop -= deaths;

  state.civilianPopulation = pop;
  state.totalBirths = (state.totalBirths ?? 0) + births;
  state.totalDeaths = (state.totalDeaths ?? 0) + deaths;
  state.lastDayBirths = births;
  state.lastDayDeaths = deaths;

  if (deaths > 0) {
    unassignExcessWorkers(state);
  }
  syncCitizenFamiliesWithPopulation(state);

  const housing = computeHousingSummary(state);

  if (onChronicle) {
    if (deaths > 0 && state.resources.food < 15) {
      onChronicle(
        'economy',
        `نقص الغذاء والمأوى أودى بحياة ${deaths} من الرعية اليوم — أمّن الحبوب والبيوت فوراً.`
      );
    } else if (deaths > 0 && housing.housingDeficit > 0) {
      onChronicle(
        'economy',
        `العراء والازدحام تسبّبا في وفاة ${deaths} من الرعية؛ تحتاج الساحة إلى ${housing.housingDeficit} بيت إضافي.`
      );
    } else if (births > 0) {
      onChronicle(
        'economy',
        `نمو سكاني: وُلد ${births} من الأبناء في عائلات الرعية (إجمالي السكان ${housing.totalPopulationWithRoyals}).`
      );
    }
  }

  return { births, deaths, housing };
}

export function buildResidentialHouse(state: GameState): {
  ok: boolean;
  reason?: string;
  builtHouses: number;
} {
  ensureDemographicsState(state);
  const built = state.builtHouses ?? GAME_BALANCE.demographics.startingBuiltHouses;
  const maxHouses = state.maxHouses ?? GAME_BALANCE.demographics.maxHouses;
  if (built >= maxHouses) {
    return {
      ok: false,
      reason: `بلغت الأحياء السكنية أقصى طاقتها عند هذا مستوى القصبة (${maxHouses} بيتاً). ارقِّ القصبة لتوسيعها.`,
      builtHouses: built,
    };
  }

  const cost = GAME_BALANCE.demographics.houseBuildCost;
  if (
    state.resources.wood < (cost.wood ?? 0) ||
    state.resources.stone < (cost.stone ?? 0) ||
    state.resources.gold < (cost.gold ?? 0)
  ) {
    return {
      ok: false,
      reason: `تحتاج ${cost.wood} خشب و${cost.stone} حجر و${cost.gold} ذهب لتشييد بيت جديد.`,
      builtHouses: built,
    };
  }

  state.resources = {
    ...state.resources,
    wood: Math.max(0, state.resources.wood - (cost.wood ?? 0)),
    stone: Math.max(0, state.resources.stone - (cost.stone ?? 0)),
    gold: Math.max(0, state.resources.gold - (cost.gold ?? 0)),
  };
  state.builtHouses = built + 1;
  state.score += 65;
  syncCitizenFamiliesWithPopulation(state);

  return { ok: true, builtHouses: state.builtHouses };
}

export function recordFamilyCasualty(state: GameState): void {
  ensureDemographicsState(state);
  state.totalDeaths = (state.totalDeaths ?? 0) + 1;
  state.lastDayDeaths = (state.lastDayDeaths ?? 0) + 1;
  syncCitizenFamiliesWithPopulation(state);
}

import assert from 'node:assert/strict';
import { createInitialGameState, stepGameSimulation } from '../src/engine/simulation';
import { getTotalLogisticsInTransit, getWarehouseInventorySummary } from '../src/engine/logistics';

// 1. Stockpiles MUST NOT increase while carriers are still mid-route
const state = createInitialGameState('normal', 12346);
state.phase = 'PLAYING';

const startFood = state.resources.food;
const startStone = state.resources.stone;
const startWood = state.resources.wood;
const startGold = state.resources.gold;

// Step 1.0 second (carriers are all still traveling, earliest delivery is ~2.5s+)
for (let i = 0; i < 20; i++) {
  stepGameSimulation(state, 0.05);
}

assert.equal(
  state.logisticsDeliveriesCount,
  0,
  'No logistics carrier should have arrived within 1.0s'
);
assert.equal(
  state.resources.stone,
  startStone,
  'Stone stockpile must not increase before quarry cargo arrives'
);
assert.equal(
  state.resources.wood,
  startWood,
  'Wood stockpile must not increase before timber cargo arrives'
);
assert.ok(
  state.resources.food < startFood,
  'Food only drains from upkeep before farm shipment arrives'
);
assert.equal(
  state.resources.gold,
  startGold,
  'Soldiers draw no wages, so gold does not drain before caravan shipment arrives'
);

const inTransit = getTotalLogisticsInTransit(state);
assert.ok(inTransit.food > 0 && inTransit.stone > 0 && inTransit.wood > 0 && inTransit.gold > 0);

// 2. Advance simulation until shipments arrive at Storage Yard & Keep Steps
let maxStoneSeen = state.resources.stone;
let maxWoodSeen = state.resources.wood;
let sawFloatingDeliveryText = false;
for (let i = 0; i < 140; i++) {
  stepGameSimulation(state, 0.05); // +7.0 seconds total -> all initial outbound carriers arrive
  maxStoneSeen = Math.max(maxStoneSeen, state.resources.stone);
  maxWoodSeen = Math.max(maxWoodSeen, state.resources.wood);
  if (state.floatingTexts.length > 0) sawFloatingDeliveryText = true;
}

assert.ok(
  state.logisticsDeliveriesCount >= 4,
  `Expected >= 4 physical deliveries after 8s, got ${state.logisticsDeliveriesCount}`
);
assert.ok(maxStoneSeen > startStone, 'Stone increased after quarry carrier arrived');
assert.ok(maxWoodSeen > startWood, 'Wood increased after lumber carrier arrived');
assert.ok(sawFloatingDeliveryText, 'Delivery floating texts spawned on arrival');

// 3. During active siege, external carriers halt at the barred gate and resume after victory
const siegeState = createInitialGameState('normal', 54321);
siegeState.phase = 'PLAYING';
siegeState.units.push({
  id: 'test_enemy_1',
  faction: 'enemy',
  unitClass: 'raider',
  x: 650,
  y: 520,
  vx: 0,
  vy: 0,
  hp: 5000,
  maxHp: 5000,
  damage: 10,
  speed: 1,
  range: 20,
  attackCooldown: 1,
  attackInterval: 1,
  morale: 100,
  stamina: 100,
  state: 'march',
  hitFlash: 0,
});

for (let i = 0; i < 100; i++) {
  stepGameSimulation(siegeState, 0.05);
}

const blockedCount = siegeState.logisticsCarriers.filter((c) => c.blockedByGate).length;
assert.ok(blockedCount >= 1, 'External carriers must halt at closed gate during active siege');

// Clear enemy -> gate opens -> blocked carriers resume
siegeState.units = siegeState.units.filter((u) => u.faction !== 'enemy');
stepGameSimulation(siegeState, 0.05);
const blockedAfterClear = siegeState.logisticsCarriers.filter((c) => c.blockedByGate).length;
assert.equal(blockedAfterClear, 0, 'Carriers resume passing once gate opens');

// 4. Forge smelts wood -> iron only after forge runner delivers ingots
const forgeState = createInitialGameState('normal', 1004);
forgeState.phase = 'PLAYING';
const forge = forgeState.structures.find((s) => s.id === 'forge_1')!;
forge.workersAssigned = 4;
const initIron = forgeState.resources.iron;

for (let i = 0; i < 20; i++) {
  stepGameSimulation(forgeState, 0.05); // 1.0s: runner picks up wood, has NOT delivered iron yet
}
assert.equal(
  forgeState.resources.iron,
  initIron,
  'Iron must not increase before forge runner returns with ingots'
);

for (let i = 0; i < 120; i++) {
  stepGameSimulation(forgeState, 0.05); // +6.0s: forge runner finishes smelting & delivers ingots
}
assert.ok(
  forgeState.resources.iron > initIron,
  'Iron increases once forge runner arrives at storage depot with smelted ingots'
);
const forgeWarehouse = getWarehouseInventorySummary(forgeState);
assert.ok(
  forgeWarehouse.craftedTools > 14,
  `Crafted tools should increase after forge deliveries (got ${forgeWarehouse.craftedTools})`
);
assert.ok(
  forgeWarehouse.forgedWeapons > 10,
  `Forged weapons should increase after forge deliveries (got ${forgeWarehouse.forgedWeapons})`
);
assert.ok(
  forgeWarehouse.cartRoster.some((c) => c.id === 'carrier_forge_runner' && c.active),
  'Forge transport cart must be active when smithy workers are assigned'
);

// 5. Source-gated extraction: on seed 12346 (0 iron veins nearby), forge CANNOT conjure raw iron out of wood;
// once iron is imported into storage, forge smiths weapons/tools using imported iron + wood without duplicating raw iron.
const noIronState = createInitialGameState('normal', 12346);
noIronState.phase = 'PLAYING';
assert.equal(noIronState.worldSummary?.nearbyCounts.iron ?? 0, 0, 'Seed 12346 must have 0 nearby iron veins');
assert.equal(noIronState.worldSummary?.modifiers.iron, 0, 'Seed 12346 must have 0x raw iron modifier');

const noIronForge = noIronState.structures.find((s) => s.id === 'forge_1')!;
noIronForge.workersAssigned = 4;
noIronState.resources.iron = 0;
const toolsBeforeEmpty = getWarehouseInventorySummary(noIronState).craftedTools;

for (let i = 0; i < 140; i++) {
  stepGameSimulation(noIronState, 0.05); // 7.0s
}
assert.equal(
  noIronState.resources.iron,
  0,
  'Forge must NOT conjure raw iron when territory has 0 iron veins and 0 imported iron'
);
assert.equal(
  getWarehouseInventorySummary(noIronState).craftedTools,
  toolsBeforeEmpty,
  'Forge must NOT craft tools out of thin air without local veins or imported iron'
);

// Now import 20 iron ingots into storage -> forge can smith tools & weapons by consuming imported iron + wood
noIronState.resources.iron = 20;
const woodBeforeImportedSmith = noIronState.resources.wood;
for (let i = 0; i < 140; i++) {
  stepGameSimulation(noIronState, 0.05); // +7.0s
}
assert.ok(
  noIronState.resources.iron < 20,
  'Imported iron ingots are consumed when smithing without local mines'
);
assert.ok(
  getWarehouseInventorySummary(noIronState).craftedTools > toolsBeforeEmpty,
  'Forge crafts tools from imported iron ingots + wood'
);
assert.ok(
  noIronState.resources.wood <= woodBeforeImportedSmith + 50,
  'Forge simulation remained consistent with imported smithing'
);

assert.equal(forgeWarehouse.storageBays.length, 5, 'Warehouse must expose all 5 physical storage bays');
assert.equal(forgeWarehouse.detailedRoutes.length, 5, 'Warehouse must track all 5 logistics supply routes');
const lv1StoneCap = forgeWarehouse.storageBays.find((b) => b.resourceKey === 'stone')!.capacity;
const keep = forgeState.structures.find((s) => s.id === 'keep_main')!;
keep.level = 2;
const lv2Warehouse = getWarehouseInventorySummary(forgeState);
const lv2StoneCap = lv2Warehouse.storageBays.find((b) => b.resourceKey === 'stone')!.capacity;
assert.ok(lv2StoneCap > lv1StoneCap, 'Upgrading Keep must expand logical warehouse bay capacity');

console.log('LOGISTICS_TEST_PASS', {
  deliveriesIn8s: state.logisticsDeliveriesCount,
  stoneAfterDelivery: maxStoneSeen,
  woodAfterDelivery: maxWoodSeen,
  blockedDuringSiege: blockedCount,
  ironAfterForgeDelivery: forgeState.resources.iron,
  craftedTools: forgeWarehouse.craftedTools,
  forgedWeapons: forgeWarehouse.forgedWeapons,
  importedIronRemaining: noIronState.resources.iron,
  importedToolsMade: getWarehouseInventorySummary(noIronState).craftedTools - toolsBeforeEmpty,
  lv1StoneCap,
  lv2StoneCap,
});

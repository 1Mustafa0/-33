import assert from 'node:assert/strict';
import { isoGridToSimPoint } from '../src/engine/isoGrid';
import {
  createInitialGameState,
  getCivilianEvacuationSummary,
  isGateOpenForEvacuation,
  orderCivilianEvacuation,
  stepGameSimulation,
} from '../src/engine/simulation';

// 1. Evacuation order switches residents/workers to fleeing and routes them inside Keep while gate is open
{
  const state = createInitialGameState('normal', 701);
  state.phase = 'PLAYING';
  state.units = state.units.filter((u) => u.faction !== 'enemy');

  // Place a distant slow enemy outside archer 220px range & expanded gate threshold (gx > 36.0)
  const farEnemyPos = isoGridToSimPoint(46.5, 25.0);
  state.units.push({
    id: 'distant_raider_1',
    faction: 'enemy',
    unitClass: 'raider',
    x: farEnemyPos.x,
    y: farEnemyPos.y,
    vx: 0,
    vy: 0,
    hp: 150,
    maxHp: 150,
    damage: 10,
    speed: 1, // barely moving so workers can evacuate before it arrives
    range: 24,
    attackCooldown: 0,
    attackInterval: 1.0,
    morale: 100,
    stamina: 100,
    state: 'march',
    hitFlash: 0,
  });

  orderCivilianEvacuation(state);
  assert.equal(state.evacuationOrdered, true, 'Evacuation flag must be active');
  assert.equal(
    isGateOpenForEvacuation(state),
    true,
    'Auto gate must remain open while fleeing stragglers are outside and enemy is far (gx > 32.0)'
  );

  // Advance 14 seconds -> civilians sprint inside walls and reach Keep sanctuary
  for (let i = 0; i < 280; i++) {
    stepGameSimulation(state, 0.05);
  }

  const summary = getCivilianEvacuationSummary(state);
  assert.ok(
    summary.shelteredCount >= 8,
    `Expected most residents to shelter inside Keep after 14s (sheltered=${summary.shelteredCount})`
  );
  assert.equal(
    summary.casualtiesCount,
    0,
    'No civilians should be killed when gate stays open against a distant slow enemy'
  );
}

// 2. Sealed gate traps outside civilians -> enemy soldiers intercept & kill them, spawning corpses & lowering morale
{
  const state = createInitialGameState('normal', 702);
  state.phase = 'PLAYING';
  state.units = []; // remove friendly archers so enemies aren't shot down immediately
  state.gateEmergencyMode = 'sealed';
  orderCivilianEvacuation(state);

  const trappedFarmWorker = state.civilians.find((c) => c.outsideWalls)!;
  const nearEnemyPos = isoGridToSimPoint(trappedFarmWorker.gx + 0.8, trappedFarmWorker.gy + 0.6);
  state.units.push({
    id: 'hunter_raider_1',
    faction: 'enemy',
    unitClass: 'raider',
    x: nearEnemyPos.x,
    y: nearEnemyPos.y,
    vx: 0,
    vy: 0,
    hp: 400,
    maxHp: 400,
    damage: 25,
    speed: 55,
    range: 30,
    attackCooldown: 0,
    attackInterval: 0.7,
    morale: 100,
    stamina: 100,
    state: 'march',
    hitFlash: 0,
  });

  const moraleBefore = state.morale;
  assert.equal(isGateOpenForEvacuation(state), false, 'Gate must be shut in sealed mode');

  for (let i = 0; i < 160; i++) {
    stepGameSimulation(state, 0.05);
  }

  assert.ok(
    state.civilianCasualties >= 1,
    `Expected sealed-outside civilians to suffer casualties (got ${state.civilianCasualties})`
  );
  assert.ok(
    state.corpses.length >= 1,
    `Expected persistent battlefield corpses to spawn on death (got ${state.corpses.length})`
  );
  assert.ok(state.morale < moraleBefore, 'Morale must drop when civilians are slain');
}

// 3. Breaching gate spawns destruction debris and lets raiders kill un-sheltered workers & damage structures
{
  const state = createInitialGameState('normal', 703);
  state.phase = 'PLAYING';
  state.units = []; // isolate gate breach + interior attack

  const gate = state.structures.find((s) => s.id === 'gate_south')!;
  gate.hp = 35; // about to collapse

  const gateSim = isoGridToSimPoint(34.0, 25.0);
  state.units.push({
    id: 'siege_ram_breach',
    faction: 'enemy',
    unitClass: 'battering_ram',
    x: gateSim.x,
    y: gateSim.y,
    vx: 0,
    vy: 0,
    hp: 600,
    maxHp: 600,
    damage: 80,
    speed: 32,
    range: 45,
    attackCooldown: 0,
    attackInterval: 0.8,
    morale: 100,
    stamina: 100,
    state: 'attack',
    hitFlash: 0,
  });

  // Step until battering ram collapses the gate
  for (let i = 0; i < 60; i++) {
    stepGameSimulation(state, 0.05);
  }

  assert.equal(gate.hp, 0, 'Battering ram must breach weakened south gate to 0 HP');
  assert.ok(
    state.destructionDebris.length >= 1,
    `Gate collapse must emit destruction debris (got ${state.destructionDebris.length})`
  );

  // Now add enemy raiders inside courtyard near forge worker & verify carnage
  const smithWorker = state.civilians.find((c) => !c.outsideWalls && c.state !== 'dead')!;
  smithWorker.state = 'working'; // exposed in courtyard before reaching Keep
  const rPos = isoGridToSimPoint(smithWorker.gx + 0.5, smithWorker.gy + 0.4);
  state.units.push({
    id: 'breach_raider_1',
    faction: 'enemy',
    unitClass: 'raider',
    x: rPos.x,
    y: rPos.y,
    vx: 0,
    vy: 0,
    hp: 400,
    maxHp: 400,
    damage: 30,
    speed: 60,
    range: 30,
    attackCooldown: 0,
    attackInterval: 0.6,
    morale: 100,
    stamina: 100,
    state: 'march',
    hitFlash: 0,
  });

  const casualtiesBefore = state.civilianCasualties;
  for (let i = 0; i < 120; i++) {
    stepGameSimulation(state, 0.05);
  }

  assert.ok(
    state.civilianCasualties > casualtiesBefore,
    'Raiders breaching courtyard must hunt down un-sheltered workers inside walls'
  );
}

// 4. Eliminating final enemy ends evacuation automatically and returns sheltered villagers to work; manual cancel works too
{
  const state = createInitialGameState('normal', 704);
  state.phase = 'PLAYING';
  state.units = [];
  state.expeditions = [];
  orderCivilianEvacuation(state);
  for (const c of state.civilians) {
    c.state = 'sheltered';
  }

  // Test manual cancellation in peacetime
  const { cancelCivilianEvacuation } = await import('../src/engine/simulation');
  cancelCivilianEvacuation(state);
  assert.equal(state.evacuationOrdered, false, 'Manual peacetime cancellation must clear evacuationOrdered');

  // Test automatic post-siege recovery when last live enemy is slain by defenders
  const recoverState = createInitialGameState('normal', 705);
  recoverState.phase = 'PLAYING';
  recoverState.expeditions = [];
  orderCivilianEvacuation(recoverState);
  for (const c of recoverState.civilians) {
    c.state = 'sheltered';
  }
  recoverState.units.push({
    id: 'final_weak_raider',
    faction: 'enemy',
    unitClass: 'raider',
    x: 495,
    y: 515,
    vx: 0,
    vy: 0,
    hp: 10,
    maxHp: 120,
    damage: 2,
    speed: 10,
    range: 20,
    attackCooldown: 0,
    attackInterval: 1,
    morale: 100,
    stamina: 100,
    state: 'march',
    hitFlash: 0,
  });

  for (let i = 0; i < 60; i++) {
    stepGameSimulation(recoverState, 0.05);
  }

  assert.equal(
    recoverState.evacuationOrdered,
    false,
    'Evacuation order must automatically stand down when final siege enemy dies'
  );
  const workingCount = recoverState.civilians.filter((c) => c.state === 'working').length;
  assert.ok(
    workingCount >= 10,
    `Sheltered villagers must return to work once danger passes (working=${workingCount})`
  );
}

// 5. Arrow impact particles (armored deflection + ground dust/shard) & soldier movement dust particles
{
  const pState = createInitialGameState('normal', 706);
  pState.phase = 'PLAYING';
  pState.particles = [];
  pState.projectiles = [];

  // A. Moving cavalry & rushing raider emit trailing dust particles
  const cav = pState.units.find((u) => u.unitClass === 'cavalry')!;
  cav.vx = 65;
  cav.vy = 20;
  pState.units.push({
    id: 'marching_shieldbearer',
    faction: 'enemy',
    unitClass: 'shieldbearer',
    x: 500,
    y: 590,
    vx: 0,
    vy: -40,
    hp: 320,
    maxHp: 320,
    damage: 14,
    speed: 38,
    range: 24,
    attackCooldown: 0,
    attackInterval: 1.0,
    morale: 100,
    stamina: 100,
    state: 'march',
    hitFlash: 0,
  });

  for (let i = 0; i < 20; i++) {
    stepGameSimulation(pState, 0.05);
  }
  assert.ok(
    pState.particles.some((pt) => pt.kind === 'dust'),
    'Moving soldiers and cavalry must emit trailing dust particles'
  );

  // B. Arrow impacting armored shieldbearer spawns spark/ring/splinter deflection particles
  pState.particles = [];
  pState.projectiles.push({
    id: 'test_armored_arrow',
    kind: 'arrow',
    faction: 'player',
    startX: 460,
    startY: 500,
    x: 500,
    y: 560,
    targetX: 500,
    targetY: 560,
    progress: 0.98,
    duration: 0.25,
    arcHeight: 24,
    damage: 18,
    splashRadius: 0,
  });
  // Place target shieldbearer directly at impact point
  const sb = pState.units.find((u) => u.id === 'marching_shieldbearer')!;
  sb.x = 500;
  sb.y = 560;
  stepGameSimulation(pState, 0.05);
  assert.ok(
    pState.particles.some((pt) => pt.kind === 'spark') &&
      pState.particles.some((pt) => pt.kind === 'ring'),
    'Arrow hitting armored shieldbearer must spawn deflection sparks and impact ring'
  );

  // C. Arrow missing into empty ground spawns dirt dust + embedded arrow_shard
  pState.particles = [];
  pState.projectiles.push({
    id: 'test_ground_arrow',
    kind: 'arrow',
    faction: 'player',
    startX: 420,
    startY: 480,
    x: 620,
    y: 620,
    targetX: 620,
    targetY: 620,
    progress: 0.98,
    duration: 0.25,
    arcHeight: 24,
    damage: 18,
    splashRadius: 0,
  });
  stepGameSimulation(pState, 0.05);
  assert.ok(
    pState.particles.some((pt) => pt.kind === 'arrow_shard') &&
      pState.particles.some((pt) => pt.kind === 'dust'),
    'Arrow hitting empty ground must spawn dust puff and embedded arrow_shard'
  );
}

console.log('SIEGE_EVACUATION_TEST_PASS');

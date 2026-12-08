import assert from 'node:assert/strict';
import { createInitialGameState, stepGameSimulation } from '../src/engine/simulation';
import { consumeReserve, ensureReserves, reserveFactor } from '../src/engine/reserves';
import { getProductionModifiers } from '../src/engine/tech';

const s = createInitialGameState('normal', 4242);
s.phase = 'PLAYING';
const r = ensureReserves(s)!;
assert.ok(r.max.stone > 0 && r.max.wood > 0, 'deposits sized from the world');
assert.equal(reserveFactor(s, 'stone'), 1);
const before = getProductionModifiers(s)!.stone;
const warn = consumeReserve(s, 'stone', r.max.stone * 0.95);
assert.ok(warn, 'depletion warning produced');
(r.pending ??= []).push(warn!);
assert.ok(reserveFactor(s, 'stone') < 0.3, 'nearly-empty quarry yields a trickle');
assert.ok(getProductionModifiers(s)!.stone < before * 0.3, 'production modifier drops with depletion');
assert.ok(r.pending && r.pending.length >= 1, 'warning queued');
for (let i = 0; i < 20; i++) stepGameSimulation(s, 0.05);
assert.equal(r.pending!.length, 0, 'warnings drained to chronicle');
// forests regrow, mines do not
r.wood = r.max.wood * 0.2;
for (let i = 0; i < 2000; i++) stepGameSimulation(s, 0.05);
assert.ok(r.wood > r.max.wood * 0.2, 'forest regrows');
console.log('RESERVES_TEST_PASS');

import assert from 'node:assert/strict';
import { createInitialGameState } from '../src/engine/simulation';
import { checkWall, placeWall, removeWall, wallTiles, wallCost, WALL_MAX_RADIUS, type WallEnv } from '../src/engine/walls';

const s = createInitialGameState('normal', 9001, 'caravan');
s.phase = 'PLAYING';
s.resources = { food: 0, wood: 500, stone: 500, iron: 0, gold: 0 };
const env: WallEnv = { keepGx: 24.5, keepGy: 24.5, blocked: () => false, keepLevel: 2 };

// Only straight or 45-degree lines
assert.equal(wallTiles(10, 10, 12, 11), null, 'no knight-move lines');
assert.equal(wallTiles(10, 10, 10, 10), null, 'a single point is not a wall');
assert.deepEqual(wallTiles(20, 20, 23, 20)!.length, 4, 'horizontal line keeps both ends');
assert.equal(wallTiles(20, 20, 23, 23)!.length, 4, 'diagonal line');

// Cost is per tile of length
assert.deepEqual(wallCost('palisade', 4), { wood: 8 });
assert.deepEqual(wallCost('stone', 4), { stone: 12, wood: 8 });

// A valid wall is drawn and paid for
const ok = placeWall(s, [20, 18], [26, 18], 'stone', env);
assert.equal(ok.ok, true, ok.reason);
assert.equal(s.wallSegments!.length, 1);
assert.equal(s.resources.stone, 500 - 18, 'six tiles of stone wall cost 18 stone');
assert.equal(s.resources.wood, 500 - 12, 'and 12 wood');

// Refund on removal is half the cost
assert.equal(removeWall(s, s.wallSegments![0].id).ok, true);
assert.equal(s.resources.stone, 500 - 18 + 9);
assert.equal(s.wallSegments!.length, 0);

// Rules
assert.equal(checkWall(s, [20, 18], [26, 18], 'stone', { ...env, keepLevel: 1 }).ok, false, 'stone needs level 2');
assert.equal(checkWall(s, [20, 18], [26, 18], 'palisade', { ...env, blocked: (x) => x === 23 && 18 === 18 }).ok, false, 'no water or mountain');
assert.equal(checkWall(s, [0, 0], [4, 0], 'palisade', env).ok, false, 'must stay near the keep');
assert.equal(checkWall(s, [24, 24], [30, 24], 'palisade', env).ok, false, 'no wall over a building');
assert.equal(checkWall(s, [20, 30], [20, 40], 'palisade', env).ok, false, 'outside the island grid');
const far = 24 + WALL_MAX_RADIUS + 1;
assert.equal(checkWall(s, [far, 20], [far, 22], 'palisade', env).ok, false, 'too far from keep');

// Walls may meet at an end but not cross in the middle
placeWall(s, [20, 12], [20, 18], 'palisade', env);
assert.equal(placeWall(s, [20, 18], [26, 18], 'palisade', env).ok, true, 'walls can join at an end');
assert.equal(placeWall(s, [18, 15], [22, 15], 'palisade', env).ok, false, 'a crossing wall is refused');

// Not enough resources
s.resources = { food: 0, wood: 0, stone: 0, iron: 0, gold: 0 };
assert.equal(placeWall(s, [12, 12], [12, 16], 'palisade', env).ok, false, 'cannot afford it');

console.log('WALLS_PASS');

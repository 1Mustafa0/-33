import assert from 'node:assert/strict';
import { GAME_BALANCE } from '../src/config/balance';
import { computeCaravanReturn, getCaravanRate } from '../src/engine/trade';
import type { ResourceKey } from '../src/types/game';

const RESOURCES = Object.keys(GAME_BALANCE.trade.baseGoldPrices) as ResourceKey[];
const prices = GAME_BALANCE.trade.baseGoldPrices;

// Every partner shape the game can produce: any scarce/specialty pair, any treaty combination.
const partners = [];
for (const scarcityKey of RESOURCES) {
  for (const specialtyKey of RESOURCES) {
    for (const trade of [false, true]) {
      for (const alliance of [false, true]) {
        partners.push({
          scarcityKey,
          specialtyKey,
          treaties: { peace: false, trade, tech: false, alliance },
        });
      }
    }
  }
}

// Test 1: the payout rate is a fraction of the cargo value and never exceeds it
for (const p of partners) {
  for (const a of RESOURCES) {
    for (const b of RESOURCES) {
      if (a === b) continue;
      const rate = getCaravanRate(p as never, a, b);
      assert.ok(rate > 0 && rate <= 1, `rate ${rate} must stay within (0, 1]`);
    }
  }
}

// Test 2: a caravan never returns more gold-value than it carried (no one-for-one swaps into pricier goods)
for (const p of partners) {
  for (const a of RESOURCES) {
    for (const b of RESOURCES) {
      if (a === b) continue;
      for (const amt of [1, 7, 40, 60, 100, 999]) {
        const out = computeCaravanReturn(p as never, a, amt, b);
        assert.ok(Number.isInteger(out) && out >= 0, 'whole, non-negative units');
        assert.ok(out * prices[b] <= amt * prices[a] + 1e-9, `${a}->${b} x${amt} created value`);
      }
    }
  }
}

// Test 3: round trips and three-leg loops through the best partners can never make a profit
const best = (a: ResourceKey, amt: number, b: ResourceKey) =>
  Math.max(...partners.map((p) => computeCaravanReturn(p as never, a, amt, b)));
for (const a of RESOURCES) {
  for (const b of RESOURCES) {
    if (a === b) continue;
    for (const start of [100, 1000]) {
      const mid = best(a, start, b);
      const back = best(b, mid, a);
      assert.ok(back <= start, `round trip ${a}->${b}->${a}: ${start} became ${back}`);
      for (const c of RESOURCES) {
        if (c === a || c === b) continue;
        const third = best(b, mid, c);
        const home = best(c, third, a);
        assert.ok(home <= start, `loop ${a}->${b}->${c}->${a}: ${start} became ${home}`);
      }
    }
  }
}

// Test 4: the old exploit (cheap food into expensive iron) is gone
const ironValley = {
  scarcityKey: 'food' as ResourceKey,
  specialtyKey: 'iron' as ResourceKey,
  treaties: { peace: true, trade: true, tech: false, alliance: false },
};
const iron = computeCaravanReturn(ironValley as never, 'food', 100, 'iron');
assert.ok(iron <= 25, `100 food must not buy more than a quarter of that in iron (got ${iron})`);

// Test 5: same resource or empty cargo returns nothing
assert.equal(computeCaravanReturn(ironValley as never, 'gold', 100, 'gold'), 0);
assert.equal(computeCaravanReturn(ironValley as never, 'gold', 0, 'food'), 0);
assert.equal(computeCaravanReturn(ironValley as never, 'gold', -5, 'food'), 0);

// Test 6: treaties and matching needs still pay better than a stranger
const stranger = { scarcityKey: 'wood' as ResourceKey, specialtyKey: 'wood' as ResourceKey, treaties: { peace: false, trade: false, tech: false, alliance: false } };
assert.ok(
  computeCaravanReturn(ironValley as never, 'food', 100, 'iron') >
    computeCaravanReturn(stranger as never, 'food', 100, 'iron')
);

console.log('trade.test.ts: all caravan checks passed');

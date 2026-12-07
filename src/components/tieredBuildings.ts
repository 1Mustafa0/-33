import type { Ctx } from './buildingKit';
import { type TierCtx, drawFarm, drawLumber, drawMarket, drawQuarry } from './buildingsEconomy';
import { drawBarracks, drawForge } from './buildingsMilitary';

export type { TierCtx } from './buildingsEconomy';

/** Ids that have a realistic, level-specific model. */
export const TIERED_BUILDING_IDS = new Set([
  'quarry_1',
  'lumber_1',
  'farm_1',
  'market_1',
  'barracks_1',
  'forge_1',
]);

/** Draws the building and returns true, or returns false when the id has no tiered model. */
export function drawTieredBuilding(ctx: Ctx, id: string, gx: number, gy: number, t: TierCtx): boolean {
  switch (id) {
    case 'quarry_1':
      drawQuarry(ctx, gx, gy, t);
      return true;
    case 'lumber_1':
      drawLumber(ctx, gx, gy, t);
      return true;
    case 'farm_1':
      drawFarm(ctx, gx, gy, t);
      return true;
    case 'market_1':
      drawMarket(ctx, gx, gy, t);
      return true;
    case 'barracks_1':
      drawBarracks(ctx, gx, gy, t);
      return true;
    case 'forge_1':
      drawForge(ctx, gx, gy, t);
      return true;
    default:
      return false;
  }
}

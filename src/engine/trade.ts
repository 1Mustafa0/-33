import { GAME_BALANCE } from '../config/balance';
import type { Kingdom, ResourceKey } from '../types/game';

type TradePartner = Pick<Kingdom, 'treaties' | 'scarcityKey' | 'specialtyKey'>;

/**
 * Fraction of the cargo's gold value a kingdom pays back (1.0 = full value, never above).
 * Treaties and matching needs improve the rate; the base rate is a fee/margin for the partner.
 */
export function getCaravanRate(
  partner: TradePartner,
  give: ResourceKey,
  receive: ResourceKey
): number {
  const cfg = GAME_BALANCE.trade.caravan;
  let rate = cfg.baseRate;
  if (partner.treaties.trade) rate += cfg.tradeTreatyBonus;
  if (partner.treaties.alliance) rate += cfg.allianceBonus;
  if (give === partner.scarcityKey) rate += cfg.scarceGiveBonus;
  if (receive === partner.specialtyKey) rate += cfg.specialtyReceiveBonus;
  return Math.min(rate, cfg.maxRate);
}

/**
 * Units of `receive` delivered for `amount` units of `give`.
 *
 * Cargo is converted through its gold value (GAME_BALANCE.trade.baseGoldPrices), so a cheap resource
 * can never be swapped one-for-one into an expensive one. Because every leg returns at most the
 * cargo's value and the result is rounded down, no chain of caravans can ever end up richer.
 */
export function computeCaravanReturn(
  partner: TradePartner,
  give: ResourceKey,
  amount: number,
  receive: ResourceKey
): number {
  if (give === receive || !(amount > 0)) return 0;
  const prices = GAME_BALANCE.trade.baseGoldPrices;
  const valueInGold = amount * prices[give] * getCaravanRate(partner, give, receive);
  return Math.floor(valueInGold / prices[receive]);
}

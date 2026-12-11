/** Largest discount the shop allows: 50%. */
export const MAX_DISCOUNT = 0.5;

/**
 * Price after a discount, rounded to whole cents.
 * Throws when the rate is negative or above MAX_DISCOUNT.
 */
export function applyDiscount(price: number, rate: number): number {
  if (rate < 0 || rate > MAX_DISCOUNT) throw new RangeError("invalid discount rate");
  return Math.round(price * (1 - rate));
}

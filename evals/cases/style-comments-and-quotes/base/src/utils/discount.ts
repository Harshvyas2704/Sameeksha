export const MAX_DISCOUNT = 0.5;

export function applyDiscount(price: number, rate: number): number {
  if (rate < 0 || rate > MAX_DISCOUNT) throw new RangeError('invalid discount rate');
  return Math.round(price * (1 - rate));
}

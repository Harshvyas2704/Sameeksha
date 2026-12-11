import type { CartItem } from "../types";

export function lineTotal(item: CartItem): number {
  return item.price * item.quantity;
}

export function cartTotal(items: CartItem[]): number {
  return items.reduce((total, item) => total + lineTotal(item), 0);
}

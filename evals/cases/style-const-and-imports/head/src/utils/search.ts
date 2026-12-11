import { normalize } from "./text";
import type { Product } from "../types";

export function searchProducts(products: Product[], query: string): Product[] {
  const needle = normalize(query);
  const matches = products.filter((product) => normalize(product.name).includes(needle));
  return matches;
}

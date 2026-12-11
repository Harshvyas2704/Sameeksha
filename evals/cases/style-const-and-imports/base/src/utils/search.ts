import type { Product } from "../types";
import { normalize } from "./text";

export function searchProducts(products: Product[], query: string): Product[] {
  let needle = normalize(query);
  let matches = products.filter((product) => normalize(product.name).includes(needle));
  return matches;
}

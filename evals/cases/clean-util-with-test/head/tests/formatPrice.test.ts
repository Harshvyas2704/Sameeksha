import { describe, expect, it } from "vitest";
import { formatPrice } from "../src/utils/formatPrice";

describe("formatPrice", () => {
  it("formats cents as dollars", () => {
    expect(formatPrice(1999)).toBe("$19.99");
  });

  it("supports other currencies", () => {
    expect(formatPrice(500, "EUR")).toBe("€5.00");
  });
});

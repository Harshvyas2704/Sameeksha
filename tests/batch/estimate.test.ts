import { describe, expect, it } from "vitest";
import { charsToTokens, estimateFileTokens } from "../../src/batch/index.js";
import { fileContext, lines, snippet } from "./helpers.js";

describe("estimate (D3: chars ÷ 4)", () => {
  it("rounds up", () => {
    expect(charsToTokens(0)).toBe(0);
    expect(charsToTokens(8)).toBe(2);
    expect(charsToTokens(9)).toBe(3);
  });

  it("grows with snippet lines", () => {
    const small = estimateFileTokens(fileContext("a.ts", [snippet(1, 10)]));
    const big = estimateFileTokens(fileContext("a.ts", [snippet(1, 100)]));
    expect(big).toBeGreaterThan(small * 5);
  });

  it("counts imports, signatures, diagnostics and removed lines", () => {
    const base = fileContext("a.ts", [snippet(1, 10)]);
    const baseTokens = estimateFileTokens(base);
    const withExtras = fileContext("a.ts", [snippet(1, 10)], {
      imports: lines(1, 4, 40),
      signatures: [{ name: "f", file: "b.ts", startLine: 1, endLine: 3, text: "x".repeat(80) }],
      diagnostics: [{ file: "a.ts", line: 5, code: 2322, message: "y".repeat(80) }],
    });
    expect(estimateFileTokens(withExtras)).toBeGreaterThan(baseTokens + 60);
    const removed = structuredClone(base);
    removed.hunks[0]?.hunk.removed.push({ line: 5, text: "z".repeat(400) });
    expect(estimateFileTokens(removed)).toBeGreaterThan(baseTokens + 100);
  });

  it("a 1000-line file of 60-char lines is about 17k tokens", () => {
    const tokens = estimateFileTokens(fileContext("a.ts", [snippet(1, 1000)]));
    expect(tokens).toBeGreaterThan(16_000);
    expect(tokens).toBeLessThan(18_500);
  });
});

import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../../src/config/defaults.js";
import { applyCaps, compareRank } from "../../src/review/caps.js";
import type { Comment } from "../../src/types.js";
import { comment } from "./fixtures.js";

const LIMITS = DEFAULT_CONFIG.limits;
const lines = (comments: readonly Comment[]) => comments.map((c) => c.line);

describe("applyCaps", () => {
  it("keeps everything inline when under the limits", () => {
    const input = [
      comment({ line: 1, severity: "BLOCKER" }),
      comment({ line: 2 }),
      comment({ line: 3, severity: "BLOCKER" }),
    ];
    const result = applyCaps(input, [], LIMITS);
    expect(result.inline).toEqual(input);
    expect(result.summaryNotes).toEqual([]);
  });

  it("12 BLOCKERs → 10 inline + 2 in notes", () => {
    const input = Array.from({ length: 12 }, (_, i) =>
      comment({ line: i + 1, severity: "BLOCKER" }),
    );
    const result = applyCaps(input, [], LIMITS);
    expect(lines(result.inline)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(lines(result.summaryNotes)).toEqual([11, 12]);
    expect(result.stats).toMatchObject({ blockersInline: 10, extraBlockers: 2 });
  });

  it("over the BLOCKER limit, keeps the best-ranked ones", () => {
    const input = [
      comment({ line: 1, severity: "BLOCKER" }),
      comment({ line: 2, severity: "BLOCKER", ruleId: "SEC-01", layer: "SECURITY" }),
    ];
    const result = applyCaps(input, [], { maxBlockersInline: 1, maxWarningsInline: 3 });
    expect(lines(result.inline)).toEqual([2]);
    expect(lines(result.summaryNotes)).toEqual([1]);
  });

  it("7 WARNINGs → 3 inline by ranking, in input order", () => {
    const input = [
      comment({ line: 1, layer: "GENERAL", fixType: "NONE" }),
      comment({ line: 2, layer: "UI", fixType: "GUIDE" }),
      comment({ line: 3, layer: "GENERAL", ruleId: "GEN-01", fixType: "NONE" }), // rule beats all
      comment({ line: 4, layer: "SECURITY", fixType: "NONE" }), // best layer of the no-rule ones
      comment({ line: 5, layer: "API", fixType: "GUIDE" }),
      comment({ line: 6, layer: "API", fixType: "COMMIT", fixCode: "x" }), // API + COMMIT beats API + GUIDE
      comment({ line: 7, layer: "NAVIGATION", fixType: "COMMIT", fixCode: "x" }),
    ];
    const result = applyCaps(input, [], LIMITS);
    expect(lines(result.inline)).toEqual([3, 4, 6]);
    expect(lines(result.summaryNotes)).toEqual([1, 2, 5, 7]);
    expect(result.stats).toMatchObject({ warningsInline: 3, extraWarnings: 4 });
  });

  it("breaks full ties by input order", () => {
    const input = [1, 2, 3, 4].map((line) => comment({ line }));
    expect(lines(applyCaps(input, [], LIMITS).inline)).toEqual([1, 2, 3]);
  });

  it("always puts nitpicks in notes, even with room inline", () => {
    const nit = comment({ line: 1, severity: "NITPICK", ruleId: "GEN-01" });
    const result = applyCaps([nit], [], LIMITS);
    expect(result.inline).toEqual([]);
    expect(result.summaryNotes).toEqual([nit]);
    expect(result.stats.nitpicks).toBe(1);
  });

  it("caps BLOCKERs and WARNINGs separately", () => {
    const input = [
      ...Array.from({ length: 10 }, (_, i) => comment({ line: i + 1, severity: "BLOCKER" })),
      comment({ line: 20 }),
    ];
    const result = applyCaps(input, [], LIMITS);
    expect(result.inline).toHaveLength(11);
  });

  it("adds unplaced comments to notes, most severe first, then input order", () => {
    const unplacedBlocker = comment({ line: 90, severity: "BLOCKER" });
    const input = [
      comment({ line: 1, severity: "NITPICK" }),
      ...[2, 3, 4, 5].map((line) => comment({ line })),
    ];
    const result = applyCaps(input, [unplacedBlocker], LIMITS);
    expect(lines(result.summaryNotes)).toEqual([90, 5, 1]);
    expect(result.stats.unplaced).toBe(1);
  });

  it("maxWarningsInline 0 sends every WARNING to notes", () => {
    const result = applyCaps([comment({})], [], { maxBlockersInline: 10, maxWarningsInline: 0 });
    expect(result.inline).toEqual([]);
    expect(result.stats.extraWarnings).toBe(1);
  });

  it("reports counts that add up", () => {
    const input = [
      ...Array.from({ length: 11 }, (_, i) => comment({ line: i + 1, severity: "BLOCKER" })),
      ...Array.from({ length: 5 }, (_, i) => comment({ line: i + 20 })),
      comment({ line: 30, severity: "NITPICK" }),
    ];
    const { inline, summaryNotes, stats } = applyCaps(input, [comment({ line: 99 })], LIMITS);
    expect(stats).toEqual({
      blockersInline: 10,
      warningsInline: 3,
      extraBlockers: 1,
      extraWarnings: 2,
      nitpicks: 1,
      unplaced: 1,
    });
    expect(inline.length + summaryNotes.length).toBe(input.length + 1);
  });

  it("is deterministic and does not mutate its input (R5)", () => {
    const input = [comment({ line: 2, layer: "UI" }), comment({ line: 1, layer: "API" })];
    const copy = structuredClone(input);
    const first = applyCaps(input, [], LIMITS);
    expect(applyCaps(input, [], LIMITS)).toEqual(first);
    expect(input).toEqual(copy);
  });
});

describe("compareRank", () => {
  it("orders by ruleId, then layer, then fixType", () => {
    const ruled = comment({ ruleId: "GEN-01", layer: "GENERAL", fixType: "NONE" });
    const security = comment({ layer: "SECURITY", fixType: "NONE" });
    const apiCommit = comment({ layer: "API", fixType: "COMMIT", fixCode: "x" });
    const apiGuide = comment({ layer: "API" });
    const sorted = [apiGuide, apiCommit, security, ruled].sort(compareRank);
    expect(sorted).toEqual([ruled, security, apiCommit, apiGuide]);
  });

  it("ranks layers SECURITY, API, NAVIGATION, UI, GENERAL", () => {
    const layers = ["GENERAL", "UI", "NAVIGATION", "API", "SECURITY"] as const;
    const sorted = layers.map((layer) => comment({ layer })).sort(compareRank);
    expect(sorted.map((c) => c.layer)).toEqual(["SECURITY", "API", "NAVIGATION", "UI", "GENERAL"]);
  });
});

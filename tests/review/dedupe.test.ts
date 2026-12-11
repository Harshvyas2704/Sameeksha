import { describe, expect, it } from "vitest";
import { dedupeComments } from "../../src/review/dedupe.js";
import { comment } from "./fixtures.js";

describe("dedupeComments", () => {
  it("returns distinct comments unchanged", () => {
    const input = [comment({ line: 1 }), comment({ line: 2 })];
    expect(dedupeComments(input)).toEqual({ comments: input, sameLine: 0, mergedRule: 0 });
  });

  describe("same (path, line)", () => {
    it("keeps the highest severity, at the first comment's position", () => {
      const nit = comment({ line: 5, severity: "NITPICK", title: "a" });
      const other = comment({ line: 9 });
      const blocker = comment({ line: 5, severity: "BLOCKER", title: "b" });
      const result = dedupeComments([nit, other, blocker]);
      expect(result.comments).toEqual([blocker, other]);
      expect(result.sameLine).toBe(1);
    });

    it("on a severity tie prefers the rule-backed comment", () => {
      const free = comment({ line: 5 });
      const ruled = comment({ line: 5, ruleId: "GEN-01" });
      expect(dedupeComments([free, ruled]).comments).toEqual([ruled]);
    });

    it("on a full tie keeps the first", () => {
      const first = comment({ line: 5, title: "first" });
      expect(dedupeComments([first, comment({ line: 5, title: "second" })]).comments).toEqual([
        first,
      ]);
    });

    it("does not merge the same line number in different files", () => {
      const input = [comment({ line: 5 }), comment({ path: "src/b.ts", line: 5 })];
      expect(dedupeComments(input).comments).toHaveLength(2);
    });
  });

  describe("same rule in one file", () => {
    it("folds 6 hits into one comment listing the other lines", () => {
      const lines = [40, 12, 30, 18, 22, 35];
      const input = lines.map((line) => comment({ line, ruleId: "UI-01", layer: "UI" }));
      const result = dedupeComments(input);
      expect(result.comments).toEqual([
        comment({ line: 12, ruleId: "UI-01", layer: "UI", alsoLines: [18, 22, 30, 35, 40] }),
      ]);
      expect(result.mergedRule).toBe(5);
    });

    it("keeps the most severe hit as the main comment", () => {
      const result = dedupeComments([
        comment({ line: 3, ruleId: "UI-01" }),
        comment({ line: 8, ruleId: "UI-01", severity: "BLOCKER" }),
      ]);
      expect(result.comments).toEqual([
        comment({ line: 8, ruleId: "UI-01", severity: "BLOCKER", alsoLines: [3] }),
      ]);
    });

    it("keeps the merged comment where its main hit was, between other comments", () => {
      const result = dedupeComments([
        comment({ line: 1 }),
        comment({ line: 9, ruleId: "UI-01" }),
        comment({ line: 5 }),
        comment({ line: 4, ruleId: "UI-01" }),
      ]);
      expect(result.comments.map((c) => c.line)).toEqual([1, 5, 4]);
    });

    it("does not merge across files or rules, or comments with no rule", () => {
      const input = [
        comment({ line: 1, ruleId: "UI-01" }),
        comment({ path: "src/b.ts", line: 2, ruleId: "UI-01" }),
        comment({ line: 3, ruleId: "UI-02" }),
        comment({ line: 4 }),
        comment({ line: 6 }),
      ];
      const result = dedupeComments(input);
      expect(result.comments).toEqual(input);
      expect(result.mergedRule).toBe(0);
    });

    it("runs after the same-line pass, so a line is never listed twice", () => {
      const result = dedupeComments([
        comment({ line: 2, ruleId: "UI-01" }),
        comment({ line: 7, ruleId: "UI-01" }),
        comment({ line: 7, ruleId: "UI-01", title: "dup" }),
      ]);
      expect(result.comments[0]?.alsoLines).toEqual([7]);
      expect(result).toMatchObject({ sameLine: 1, mergedRule: 1 });
    });
  });

  it("does not mutate its input", () => {
    const input = [comment({ line: 1, ruleId: "UI-01" }), comment({ line: 2, ruleId: "UI-01" })];
    const copy = structuredClone(input);
    dedupeComments(input);
    expect(input).toEqual(copy);
  });
});

import { describe, expect, it } from "vitest";
import { mapCommentLines, normalizeQuote } from "../../src/review/lineMap.js";
import type { ChangedFile, Comment, Hunk } from "../../src/types.js";

function hunk(start: number, texts: string[]): Hunk {
  return {
    oldStart: start,
    oldLines: 0,
    newStart: start,
    newLines: texts.length,
    added: texts.map((text, i) => ({ line: start + i, text })),
    removed: [],
  };
}

const file: ChangedFile = {
  path: "src/a.ts",
  status: "modified",
  binary: false,
  hunks: [
    hunk(10, ["  const user = await load(id);", "  save(user);", "  log(user);"]),
    hunk(40, ["  save(user);", "  return user;"]),
  ],
  addedLines: new Set([10, 11, 12, 40, 41]),
};

const comment = (overrides: Partial<Comment>): Comment => ({
  path: "src/a.ts",
  quote: "save(user);",
  line: 11,
  severity: "WARNING",
  layer: "GENERAL",
  ruleId: null,
  title: "t",
  body: "b",
  fixType: "NONE",
  ...overrides,
});

const map = (...comments: Comment[]) => mapCommentLines(comments, [file]);

describe("mapCommentLines (D3)", () => {
  it("exact match stays", () => {
    const result = map(comment({}));
    expect(result.inline).toEqual([comment({})]);
    expect(result.stats).toMatchObject({ exact: 1, corrected: 0 });
  });

  it("a shifted line is fixed by its quote, picking the closest match", () => {
    const result = map(comment({ line: 13 }), comment({ line: 38 }));
    expect(result.inline.map((c) => c.line)).toEqual([11, 40]);
    expect(result.stats.corrected).toBe(2);
  });

  it("accepts a quote that still carries the line label", () => {
    expect(map(comment({ quote: "L11 +   save(user);" })).inline).toHaveLength(1);
    expect(map(comment({ quote: "+ save(user);" })).inline).toHaveLength(1);
    expect(normalizeQuote("L7     x = 1;")).toBe("x = 1;");
  });

  it("quote not found → summary note", () => {
    const result = map(comment({ quote: "deleteEverything();" }), comment({ quote: "" }));
    expect(result.inline).toEqual([]);
    expect(result.notes).toHaveLength(2);
    expect(result.stats.unplaced).toBe(2);
  });

  it("a comment on a context line (not +) is moved to its quote or to notes", () => {
    expect(map(comment({ line: 20, quote: "unchanged();" })).notes).toHaveLength(1);
  });

  it("a path outside the reviewed files → note", () => {
    expect(map(comment({ path: "src/other.ts" })).notes).toHaveLength(1);
  });

  it("valid multi-line range is kept and shifts with the line", () => {
    const ok = map(comment({ startLine: 10, line: 11, fixType: "COMMIT", fixCode: "x" }));
    expect(ok.inline[0]).toMatchObject({ startLine: 10, line: 11, fixType: "COMMIT" });
    const shifted = map(comment({ startLine: 11, line: 12, fixType: "COMMIT", fixCode: "x" }));
    expect(shifted.inline[0]).toMatchObject({ startLine: 10, line: 11, fixType: "COMMIT" });
  });

  it("multi-line across hunks: COMMIT becomes GUIDE with steps, startLine dropped", () => {
    const result = map(
      comment({
        startLine: 12,
        line: 40,
        quote: "save(user);",
        fixType: "COMMIT",
        fixCode: "fix();",
      }),
    );
    expect(result.inline[0]).toMatchObject({ fixType: "GUIDE", fixCode: "fix();", line: 40 });
    expect(result.inline[0]?.fixSteps?.[0]).toContain("Replace lines 12 to 40");
    expect(result.inline[0]).not.toHaveProperty("startLine");
    expect(result.stats.downgraded).toBe(1);
  });

  it("an invalid range on a non-COMMIT comment only loses startLine", () => {
    const result = map(comment({ startLine: 2, line: 11 }));
    expect(result.inline[0]).toEqual(comment({}));
  });

  it("startLine equal to line is dropped", () => {
    expect(map(comment({ startLine: 11 })).inline[0]).toEqual(comment({}));
  });
});

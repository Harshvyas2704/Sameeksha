import { describe, expect, it } from "vitest";
import { estimateFileTokens, planBatches, splitFileContext } from "../../src/batch/index.js";
import { DEFAULT_CONFIG } from "../../src/config/index.js";
import type { BatchPlan, FileContext } from "../../src/types.js";
import { fileContext, snippet } from "./helpers.js";

const limits = DEFAULT_CONFIG.limits; // 26k budget, 5 batches
const pathsOf = (plan: BatchPlan): string[][] =>
  plan.batches.map((b) => b.files.map((f) => f.context.path));

/** A file of about `tokens` tokens (60-char lines are ~17 tokens each). */
function fileOf(path: string, tokens: number, overrides: Partial<FileContext> = {}): FileContext {
  const count = Math.max(1, Math.round(tokens / 17));
  return fileContext(path, [snippet(1, count)], overrides);
}

describe("planBatches", () => {
  it("44k tokens of changes → 2 batches under the 26k budget", () => {
    const files = Array.from({ length: 10 }, (_, i) => fileOf(`src/f${i}.ts`, 4_400));
    const plan = planBatches(files, limits);
    expect(plan.totalTokens).toBeGreaterThan(43_000);
    expect(plan.totalTokens).toBeLessThan(46_000);
    expect(plan.batches).toHaveLength(2);
    expect(plan.batches.every((b) => b.tokens <= limits.tokenBudget)).toBe(true);
    expect(plan.summaryOnly).toBe(false);
  });

  it("keeps linked files together", () => {
    const budget = { tokenBudget: 1_000, maxBatches: 5 };
    // Without the link, first-fit would put C with A and leave B alone.
    const a = fileOf("a.ts", 400, { linkedFiles: ["b.ts"] });
    const b = fileOf("b.ts", 400);
    const c = fileOf("c.ts", 550);
    const plan = planBatches([a, b, c], budget);
    const batchOf = (path: string) => pathsOf(plan).findIndex((paths) => paths.includes(path));
    expect(batchOf("a.ts")).toBe(batchOf("b.ts"));
    expect(batchOf("c.ts")).not.toBe(batchOf("a.ts"));
  });

  it("links work in either direction and through chains", () => {
    const budget = { tokenBudget: 2_000, maxBatches: 5 };
    const a = fileOf("a.ts", 300);
    const b = fileOf("b.ts", 300, { linkedFiles: ["a.ts"] });
    const c = fileOf("c.ts", 300, { linkedFiles: ["b.ts"] });
    const d = fileOf("d.ts", 1_900);
    const plan = planBatches([a, b, c, d], budget);
    expect(pathsOf(plan)).toContainEqual(["a.ts", "b.ts", "c.ts"]);
  });

  it("a linked group over the budget is packed file by file", () => {
    const budget = { tokenBudget: 1_000, maxBatches: 5 };
    const a = fileOf("a.ts", 700, { linkedFiles: ["b.ts"] });
    const b = fileOf("b.ts", 700);
    const plan = planBatches([a, b], budget);
    expect(pathsOf(plan)).toEqual([["a.ts"], ["b.ts"]]);
  });

  it("splits a file over the budget by hunk, numbering the parts", () => {
    const budget = { tokenBudget: 1_000, maxBatches: 5 };
    // Three snippets of ~600 tokens: no two fit together.
    const big = fileContext("big.ts", [snippet(1, 35), snippet(100, 35), snippet(200, 35)], {
      signatures: [
        { name: "f", file: "lib.ts", startLine: 1, endLine: 2, text: "function f(): void" },
      ],
      diagnostics: [{ file: "big.ts", line: 117, code: 2322, message: "bad" }],
    });
    const plan = planBatches([big], budget);
    const files = plan.batches.flatMap((b) => b.files);
    expect(files.map((f) => f.part)).toEqual([
      { index: 1, count: 3 },
      { index: 2, count: 3 },
      { index: 3, count: 3 },
    ]);
    expect(files.every((f) => f.tokens <= budget.tokenBudget)).toBe(true);
    expect(files.every((f) => f.context.signatures.length === 1)).toBe(true);
    expect(files.map((f) => f.context.diagnostics.length)).toEqual([0, 1, 0]);
    expect(files.map((f) => f.context.hunks.length)).toEqual([1, 1, 1]);
  });

  it("cuts one snippet that is too big on its own into runs of lines", () => {
    const parts = splitFileContext(fileContext("new.ts", [snippet(1, 3_000)]), 26_000);
    expect(parts.length).toBe(2);
    expect(parts.every((p) => estimateFileTokens(p) <= 26_000)).toBe(true);
    // Lines stay contiguous and none is lost.
    const all = parts.flatMap((p) => p.snippets.flatMap((s) => s.lines.map((l) => l.line)));
    expect(all).toEqual(Array.from({ length: 3_000 }, (_, i) => i + 1));
    // The change (middle line) lands in exactly one part.
    expect(parts.filter((p) => p.hunks.length === 1)).toHaveLength(1);
  });

  it("a file that fits is never split", () => {
    const file = fileOf("a.ts", 500);
    expect(splitFileContext(file, 1_000)).toEqual([file]);
  });

  it("more than maxBatches batches → summaryOnly", () => {
    const budget = { tokenBudget: 1_000, maxBatches: 5 };
    const six = Array.from({ length: 6 }, (_, i) => fileOf(`f${i}.ts`, 900));
    expect(planBatches(six, budget)).toMatchObject({ summaryOnly: true });
    expect(planBatches(six.slice(0, 5), budget)).toMatchObject({ summaryOnly: false });
  });

  it("keeps diff order inside and across batches, and is deterministic", () => {
    const budget = { tokenBudget: 1_000, maxBatches: 5 };
    const files = [
      fileOf("z.ts", 200),
      fileOf("a.ts", 800),
      fileOf("m.ts", 150),
      fileOf("b.ts", 700),
    ];
    const first = planBatches(files, budget);
    // Largest first: a | b, then z fits only next to b, m next to a. Batches are then
    // ordered by their first file in the diff, and files by diff order inside each batch.
    expect(pathsOf(first)).toEqual([
      ["z.ts", "b.ts"],
      ["a.ts", "m.ts"],
    ]);
    expect(planBatches(files, budget)).toEqual(first);
  });

  it("no files = no batches", () => {
    expect(planBatches([], limits)).toEqual({ batches: [], totalTokens: 0, summaryOnly: false });
  });
});

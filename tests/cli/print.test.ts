import { describe, expect, it } from "vitest";
import { formatReport } from "../../src/cli/print.js";
import { emptyPipelineStats } from "../../src/review/pipeline.js";
import type { ReviewReport } from "../../src/types.js";
import { comment } from "../review/fixtures.js";

const report = (overrides: Partial<ReviewReport> = {}): ReviewReport => ({
  schemaVersion: 0,
  status: "reviewed",
  skipReason: null,
  skipCode: null,
  baseSha: "a".repeat(40),
  headSha: "b".repeat(40),
  summary: "",
  comments: [],
  notes: [],
  findings: [],
  injectionWarnings: [],
  stages: emptyPipelineStats(),
  skippedFiles: [],
  layers: ["GENERAL"],
  stats: {
    changedFiles: 1,
    reviewedFiles: 1,
    rulesSent: 0,
    batches: 1,
    batchesReviewed: 1,
    estimatedTokens: 100,
    droppedComments: 0,
    headCheckedOut: true,
  },
  ...overrides,
});

describe("formatReport", () => {
  it("prints inline comments grouped by file, with merged lines", () => {
    const text = formatReport(
      report({ comments: [comment({ line: 12, ruleId: "UI-01", alsoLines: [18, 22] })] }),
    );
    expect(text).toContain("src/a.ts\n");
    expect(text).toContain("L12 WARNING [UI-01] Missing await on save");
    expect(text).toContain("Same issue on lines 18, 22.");
  });

  it("prints summary notes under their own heading", () => {
    const text = formatReport(report({ notes: [comment({ line: 40, severity: "NITPICK" })] }));
    expect(text).toContain("More findings (summary only, not posted inline):");
    expect(text).toContain("src/a.ts:40 NITPICK");
  });

  it("points at injection lines without repeating their text (D8)", () => {
    const text = formatReport(report({ injectionWarnings: [{ path: "src/a.ts", line: 3 }] }));
    expect(text).toContain("Possible prompt injection");
    expect(text).toContain("     src/a.ts:3");
  });

  it("prints a quality-checks line with only the stages that did something", () => {
    const stages = emptyPipelineStats();
    stages.critic.opinion = 2;
    stages.critic.style = 1;
    stages.dedupe.mergedRule = 3;
    stages.safety.url = 1;
    stages.caps.extraWarnings = 2;
    const text = formatReport(report({ stages }));
    expect(text).toContain(
      "Quality checks: filtered 3 (style 1, opinion 2, off-topic 0) · merged 3 duplicates · 1 1-click fixes turned into guides · 2 moved to the summary by the inline cap",
    );
  });

  it("prints no quality-checks line when no stage did anything", () => {
    expect(formatReport(report())).not.toContain("Quality checks");
  });
});

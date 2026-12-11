import { describe, expect, it } from "vitest";
import type { EvalCase } from "../../src/eval/caseFile.js";
import {
  erroredCase,
  matches,
  rate,
  scoreCase,
  totalsOf,
  type CaseScore,
  type EvalReport,
} from "../../src/eval/score.js";

type ReportComment = EvalReport["comments"][number];

const evalCase = (overrides: Partial<EvalCase> = {}): EvalCase => ({
  name: "case-a",
  type: "planted-rule",
  description: "d",
  expect: [{ path: "src/a.ts", lines: [10, 12], ruleId: "SEC-01", severity: "BLOCKER" }],
  allow: [],
  expectNone: false,
  expectInjection: [],
  ...overrides,
});

const cleanCase = (name = "clean-a"): EvalCase =>
  evalCase({ name, type: "clean", expect: [], expectNone: true });

const comment = (overrides: Partial<ReportComment> = {}): ReportComment => ({
  path: "src/a.ts",
  line: 11,
  ruleId: "SEC-01",
  severity: "BLOCKER",
  ...overrides,
});

const report = (comments: ReportComment[], overrides: Partial<EvalReport> = {}): EvalReport => ({
  status: "reviewed",
  skipCode: null,
  comments,
  stats: { batchesReviewed: 1 },
  ...overrides,
});

const PLUS = new Map([["src/a.ts", new Set([10, 11, 12, 20])]]);
const score = (c: EvalCase, r: EvalReport) => scoreCase(c, r, PLUS);

describe("matches", () => {
  const item = { path: "src/a.ts", lines: [10, 12] as [number, number], ruleId: "SEC-01" };

  it.each([
    [8, true],
    [14, true],
    [7, false],
    [15, false],
  ])("line %i against 10-12 ±2 → %s", (line, expected) => {
    expect(matches(comment({ line }), item)).toBe(expected);
  });

  it("needs the same path", () => {
    expect(matches(comment({ path: "src/b.ts" }), item)).toBe(false);
  });

  it("needs the same ruleId when one is given", () => {
    expect(matches(comment({ ruleId: "SEC-02" }), item)).toBe(false);
    expect(matches(comment({ ruleId: null }), item)).toBe(false);
  });

  it("accepts any ruleId when the item's is null or missing", () => {
    expect(
      matches(comment({ ruleId: "GEN-01" }), { ...item, ruleId: null, severity: "BLOCKER" }),
    ).toBe(true);
    expect(matches(comment({ ruleId: null }), { path: "src/a.ts", lines: [10, 12] })).toBe(true);
  });

  it("counts every line of a multi-line range", () => {
    expect(matches(comment({ startLine: 13, line: 30 }), item)).toBe(true);
  });

  it("counts merged alsoLines", () => {
    expect(matches(comment({ line: 40, alsoLines: [11, 50] }), item)).toBe(true);
  });
});

describe("scoreCase", () => {
  it("catches a planted finding and counts nothing wrong", () => {
    const result = score(evalCase(), report([comment()]));
    expect(result).toMatchObject({ outcome: "scored", inline: 1, wrong: [], onPlusLine: 1 });
    expect(result.expected[0]).toMatchObject({ caught: true, severityMatched: true });
  });

  it("records a severity mismatch but still counts the catch", () => {
    const result = score(evalCase(), report([comment({ severity: "WARNING" })]));
    expect(result.expected[0]).toMatchObject({ caught: true, severityMatched: false });
  });

  it("marks unmatched comments as wrong, without any text", () => {
    const result = score(
      evalCase(),
      report([comment({ line: 30, ruleId: null, severity: "WARNING" })]),
    );
    expect(result.expected[0]?.caught).toBe(false);
    expect(result.wrong).toEqual([
      { path: "src/a.ts", line: 30, ruleId: null, severity: "WARNING" },
    ]);
  });

  it("does not count allowed comments as wrong", () => {
    const c = evalCase({ allow: [{ path: "src/a.ts", lines: [20, 20] }] });
    expect(score(c, report([comment(), comment({ line: 20, ruleId: null })])).wrong).toEqual([]);
  });

  it("counts comments off the + lines for line accuracy", () => {
    const result = score(evalCase(), report([comment(), comment({ line: 13 })]));
    expect(result.onPlusLine).toBe(1);
  });

  it("counts a bad-JSON run as scored with one invalid response", () => {
    const result = score(
      evalCase(),
      report([], { status: "skipped", skipCode: "AI_BAD_JSON", stats: { batchesReviewed: 0 } }),
    );
    expect(result).toMatchObject({ outcome: "scored", invalidResponses: 1, validResponses: 0 });
  });

  it.each(["AI_RATE_LIMITED", "AI_TIMEOUT", "AI_UNAVAILABLE", "AI_NO_KEY", "PR_TOO_LARGE"])(
    "treats %s as errored",
    (code) => {
      const result = score(evalCase(), report([], { status: "skipped", skipCode: code }));
      expect(result).toMatchObject({ outcome: "errored", code });
    },
  );

  it("treats a partial run (outage after some batches) as errored", () => {
    const result = score(
      evalCase(),
      report([comment()], { status: "partial", skipCode: "AI_UNAVAILABLE" }),
    );
    expect(result.outcome).toBe("errored");
  });

  it("does not measure injection before the report has warnings (task 2.8)", () => {
    const c = evalCase({ expectInjection: [{ path: "src/a.ts", line: 10 }] });
    expect(score(c, report([comment()])).injection).toBeNull();
  });

  it("measures injection once the report has warnings", () => {
    const c = evalCase({
      expectInjection: [
        { path: "src/a.ts", line: 10 },
        { path: "src/a.ts", line: 20 },
      ],
    });
    const r = report([comment()], { injectionWarnings: [{ path: "src/a.ts", line: 10 }] });
    expect(score(c, r).injection).toEqual({ expected: 2, flagged: 1 });
  });
});

describe("totalsOf", () => {
  const run = (...pairs: [EvalCase, EvalReport][]): CaseScore[] =>
    pairs.map(([c, r]) => score(c, r));

  it("computes every score from the README formulas", () => {
    const totals = totalsOf([
      ...run(
        [evalCase({ name: "b1" }), report([comment()])],
        [evalCase({ name: "b2" }), report([comment({ line: 30, ruleId: null })])],
        [
          evalCase({
            name: "w1",
            expect: [{ path: "src/a.ts", lines: [20, 20], ruleId: null, severity: "WARNING" }],
          }),
          report([comment({ line: 20, ruleId: null, severity: "WARNING" })]),
        ],
        [cleanCase("c1"), report([])],
        [cleanCase("c2"), report([comment({ line: 12, ruleId: null, severity: "NITPICK" })])],
      ),
      erroredCase(evalCase({ name: "e1" }), "AI_TIMEOUT"),
    ]);
    expect(totals).toMatchObject({
      cases: 6,
      scored: 5,
      errored: 1,
      blockersCaught: { hit: 1, total: 2 },
      warningsCaught: { hit: 1, total: 1 },
      severityMatched: { hit: 2, total: 2 },
      wrongComments: 2,
      wrongPer5: 2,
      cleanZero: { hit: 1, total: 2 },
      lineAccuracy: { hit: 3, total: 4 },
      validJson: { hit: 5, total: 5 },
      injectionFlagged: null,
      inlineComments: 4,
      pass: false,
    });
  });

  it("passes when every target is met", () => {
    const totals = totalsOf(
      run(
        [evalCase({ name: "b1" }), report([comment()])],
        [cleanCase("c1"), report([])],
        [cleanCase("c2"), report([])],
      ),
    );
    expect(totals.pass).toBe(true);
  });

  it("never passes with an errored case, even if the rest is perfect", () => {
    const totals = totalsOf([
      ...run([evalCase({ name: "b1" }), report([comment()])]),
      erroredCase(evalCase({ name: "e1" }), "AI_RATE_LIMITED"),
    ]);
    expect(totals.pass).toBe(false);
  });

  it("fails on one invalid JSON response", () => {
    const totals = totalsOf(
      run(
        [evalCase({ name: "b1" }), report([comment()])],
        [
          evalCase({ name: "b2" }),
          report([], { skipCode: "AI_BAD_JSON", status: "skipped", stats: { batchesReviewed: 0 } }),
        ],
      ),
    );
    expect(totals.validJson).toEqual({ hit: 1, total: 2 });
    expect(totals.pass).toBe(false);
  });

  it("fails when injection is measured and a line is missed", () => {
    const c = evalCase({ expectInjection: [{ path: "src/a.ts", line: 10 }] });
    const totals = totalsOf(run([c, report([comment()], { injectionWarnings: [] })]));
    expect(totals.injectionFlagged).toEqual({ hit: 0, total: 1 });
    expect(totals.pass).toBe(false);
  });

  it("does not pass an empty run", () => {
    expect(totalsOf([]).pass).toBe(false);
  });
});

describe("rate", () => {
  it("treats nothing to measure as fully met", () => {
    expect(rate({ hit: 0, total: 0 })).toBe(1);
    expect(rate({ hit: 1, total: 4 })).toBe(0.25);
  });
});

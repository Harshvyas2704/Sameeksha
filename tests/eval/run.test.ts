// runEval with a fake CLI (T3): no model calls. Cases are written to a temp folder.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  formatCases,
  formatRetries,
  formatTestingRow,
  formatTotals,
} from "../../src/eval/format.js";
import { runEval, type CliResult, type EvalDeps, type EvalResultFile } from "../../src/eval/run.js";

let root: string;
let casesDir: string;
let resultsDir: string;

function write(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function addCase(name: string, expect: object[], extra: object = {}) {
  const dir = join(casesDir, name);
  write(join(dir, "ai-rules.md"), "# AI Review Rules\n");
  write(join(dir, "base/src/a.ts"), "export const a = 1;\n");
  write(join(dir, "head/src/a.ts"), "export const a = 1;\nexport const key = 'x';\n");
  write(
    join(dir, "case.json"),
    JSON.stringify({
      name,
      type: expect.length ? "planted-rule" : "clean",
      description: "d",
      expect,
      expectNone: expect.length === 0,
      ...extra,
    }),
  );
}

/** A CLI report with model text in it, to prove the results never keep that text. */
const SECRET_TEXT = "MODEL-TEXT-MUST-NOT-BE-SAVED";
const cliReport = (comments: object[], extra: object = {}): CliResult => ({
  exitCode: 0,
  stdout: JSON.stringify({
    status: "reviewed",
    skipCode: null,
    summary: SECRET_TEXT,
    comments: comments.map((c) => ({
      quote: SECRET_TEXT,
      title: SECRET_TEXT,
      body: SECRET_TEXT,
      fixType: "COMMIT",
      fixCode: SECRET_TEXT,
      layer: "SECURITY",
      ...c,
    })),
    stats: { batchesReviewed: 1 },
    ...extra,
  }),
});

function deps(responses: Record<string, CliResult>, calls: string[][] = []): EvalDeps {
  let clock = 0;
  return {
    runCli: (repoDir, args) => {
      calls.push([...args]);
      // The case repo is built and checked out on the PR branch when the CLI runs.
      const head = readFileSync(join(repoDir, "src/a.ts"), "utf8");
      expect(head).toContain("key");
      // Cases run in sorted order, so the nth call answers the nth listed response.
      const id = Object.keys(responses)[calls.length - 1];
      return Promise.resolve((id && responses[id]) || { exitCode: 0, stdout: "{}" });
    },
    now: () => new Date(Date.UTC(2026, 11, 11, 10, 0, clock++)),
    progress: () => undefined,
    sleep: () => Promise.resolve(),
  };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "sameeksha-evalrun-"));
  casesDir = join(root, "cases");
  resultsDir = join(root, "results");
  addCase("a-planted", [{ path: "src/a.ts", lines: [2, 2], ruleId: null, severity: "BLOCKER" }]);
  addCase("b-clean", []);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("runEval", () => {
  it("runs the CLI on every case, scores it and saves a results file", async () => {
    const calls: string[][] = [];
    const run = await runEval(
      { casesDir, resultsDir, model: "gemini-2.5-flash" },
      deps(
        {
          "a-planted": cliReport([
            { path: "src/a.ts", line: 2, ruleId: "SEC-01", severity: "BLOCKER" },
          ]),
          "b-clean": cliReport([]),
        },
        calls,
      ),
    );
    expect(calls).toEqual([
      ["review", "--base", "main", "--head", "pr", "--json", "--model", "gemini-2.5-flash"],
      ["review", "--base", "main", "--head", "pr", "--json", "--model", "gemini-2.5-flash"],
    ]);
    expect(run.totals).toMatchObject({
      scored: 2,
      blockersCaught: { hit: 1, total: 1 },
      cleanZero: { hit: 1, total: 1 },
      lineAccuracy: { hit: 1, total: 1 },
      pass: true,
    });
    expect(readdirSync(resultsDir)).toHaveLength(1);
    const saved = JSON.parse(readFileSync(run.resultsFile, "utf8")) as EvalResultFile;
    expect(saved).toMatchObject({ schemaVersion: 1, model: "gemini-2.5-flash" });
    expect(saved.cases.map((c) => c.id)).toEqual(["a-planted", "b-clean"]);
  });

  it("never saves or prints model text (S1)", async () => {
    const run = await runEval(
      { casesDir, resultsDir },
      deps({
        "a-planted": cliReport([{ path: "src/a.ts", line: 9, ruleId: null, severity: "WARNING" }]),
        "b-clean": cliReport([{ path: "src/a.ts", line: 2, ruleId: null, severity: "WARNING" }]),
      }),
    );
    const output = [
      readFileSync(run.resultsFile, "utf8"),
      formatTotals(run.totals),
      formatCases(run.scores),
      formatTestingRow(run.totals, "2026-12-11"),
    ].join("\n");
    expect(output).not.toContain(SECRET_TEXT);
    expect(formatCases(run.scores)).toContain("wrong  src/a.ts:9 (no rule) WARNING");
  });

  it("runs only the selected cases, without --model when none is given", async () => {
    const calls: string[][] = [];
    const run = await runEval({ casesDir, resultsDir, caseIds: ["b-clean"] }, deps({}, calls));
    expect(run.scores.map((s) => s.id)).toEqual(["b-clean"]);
    expect(calls[0]).not.toContain("--model");
  });

  it("fails before any CLI call on an unknown or invalid case", async () => {
    const calls: string[][] = [];
    await expect(
      runEval({ casesDir, resultsDir, caseIds: ["nope"] }, deps({}, calls)),
    ).rejects.toThrow("unknown case: nope");
    write(join(casesDir, "b-clean", "case.json"), JSON.stringify({ name: "b-clean" }));
    await expect(runEval({ casesDir, resultsDir }, deps({}, calls))).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it.each([
    ["a non-zero exit", { exitCode: 1, stdout: "" }, "CLI_EXIT_1"],
    ["output that is not JSON", { exitCode: 0, stdout: "oops" }, "REPORT_NOT_JSON"],
    ["JSON of the wrong shape", { exitCode: 0, stdout: '{"status":"weird"}' }, "REPORT_INVALID"],
    [
      "an AI outage",
      cliReport([], { status: "skipped", skipCode: "AI_UNAVAILABLE" }),
      "AI_UNAVAILABLE",
    ],
  ])("marks a case errored on %s", async (_, response, code) => {
    const run = await runEval(
      { casesDir, resultsDir, caseIds: ["a-planted"] },
      deps({ "a-planted": response }),
    );
    expect(run.scores[0]).toMatchObject({ outcome: "errored", code });
    expect(run.totals.pass).toBe(false);
  });
});

describe("format", () => {
  it("prints the targets table and a TESTING.md row", async () => {
    const run = await runEval(
      { casesDir, resultsDir },
      deps({
        "a-planted": cliReport([{ path: "src/a.ts", line: 2, ruleId: null, severity: "BLOCKER" }]),
        "b-clean": cliReport([]),
      }),
    );
    const table = formatTotals(run.totals);
    expect(table).toContain("| Planted BLOCKERs caught | 1/1 (100%) | ≥ 80% | ✅ |");
    expect(table).toContain(
      "| Injection lines flagged | not measured (report has no injection warnings) | 100% | – |",
    );
    expect(formatTestingRow(run.totals, "2026-12-11")).toBe(
      "| 2026-12-11 | <change made> | 1/1 (100%) | 0.0 | 1/1 (100%) | 100% | 100% | ✅ |",
    );
  });
});

describe("rate limits", () => {
  const limited = cliReport([], { status: "skipped", skipCode: "AI_RATE_LIMITED" });
  const ok = cliReport([{ path: "src/a.ts", line: 2, ruleId: null, severity: "BLOCKER" }]);

  /** Answers CLI calls in order from `queue`, records sleeps and progress lines. */
  function queued(queue: CliResult[]) {
    const sleeps: number[] = [];
    const progress: string[] = [];
    let calls = 0;
    const evalDeps: EvalDeps = {
      runCli: () => Promise.resolve(queue[calls++] ?? ok),
      now: () => new Date(Date.UTC(2026, 11, 12)),
      progress: (text) => progress.push(text),
      sleep: (ms) => {
        sleeps.push(ms);
        return Promise.resolve();
      },
    };
    return { evalDeps, sleeps, progress, calls: () => calls };
  }

  it("waits --delay between cases, not before the first or after the last", async () => {
    const q = queued([ok, cliReport([])]);
    await runEval({ casesDir, resultsDir, delaySeconds: 60 }, q.evalDeps);
    expect(q.sleeps).toEqual([60_000]);
  });

  it("retries a rate-limited case once after a minute, and keeps the retry's result", async () => {
    const q = queued([limited, ok]);
    const run = await runEval({ casesDir, resultsDir, caseIds: ["a-planted"] }, q.evalDeps);
    expect(q.calls()).toBe(2);
    expect(q.sleeps).toEqual([60_000]);
    expect(run.scores[0]).toMatchObject({ outcome: "scored", attempts: 2 });
    expect(q.progress[0]).toContain("rate limited, retrying once in 60s");
    expect(formatRetries(run.scores)[0]).toContain("1 (1 recovered)");
    expect(formatRetries(run.scores)[0]).toContain("per-minute limit");
  });

  it("gives up after one retry and says it looks like a daily limit", async () => {
    const q = queued([limited, limited]);
    const run = await runEval({ casesDir, resultsDir, caseIds: ["a-planted"] }, q.evalDeps);
    expect(q.calls()).toBe(2);
    expect(run.scores[0]).toMatchObject({
      outcome: "errored",
      code: "AI_RATE_LIMITED",
      attempts: 2,
    });
    expect(formatRetries(run.scores)[0]).toContain("probably a daily limit");
  });

  it("does not retry other errors, and prints no retry line", async () => {
    const q = queued([cliReport([], { status: "skipped", skipCode: "AI_TIMEOUT" })]);
    const run = await runEval({ casesDir, resultsDir, caseIds: ["a-planted"] }, q.evalDeps);
    expect(q.calls()).toBe(1);
    expect(q.sleeps).toEqual([]);
    expect(formatRetries(run.scores)).toEqual([]);
  });
});

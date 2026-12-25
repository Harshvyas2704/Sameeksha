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
import {
  runEval,
  type CliResult,
  type CodeVersion,
  type EvalDeps,
  type EvalResultFile,
} from "../../src/eval/run.js";

const CODE: CodeVersion = { commit: "abc1234def", dirty: false };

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
      { casesDir, resultsDir, code: CODE, model: "gemini-2.5-flash" },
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
    expect(saved).toMatchObject({
      schemaVersion: 2,
      model: "gemini-2.5-flash",
      code: CODE,
      caseIds: ["a-planted", "b-clean"],
      fullSet: true,
      complete: true,
    });
    expect(saved.sessions).toHaveLength(1);
    expect(saved.sessions[0]?.casesRun).toBe(2);
    expect(saved.cases.map((c) => c.id)).toEqual(["a-planted", "b-clean"]);
  });

  it("never saves or prints model text (S1)", async () => {
    const run = await runEval(
      { casesDir, resultsDir, code: CODE },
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
    const run = await runEval(
      { casesDir, resultsDir, code: CODE, caseIds: ["b-clean"] },
      deps({}, calls),
    );
    expect(run.scores.map((s) => s.id)).toEqual(["b-clean"]);
    expect(calls[0]).not.toContain("--model");
  });

  it("fails before any CLI call on an unknown or invalid case", async () => {
    const calls: string[][] = [];
    await expect(
      runEval({ casesDir, resultsDir, code: CODE, caseIds: ["nope"] }, deps({}, calls)),
    ).rejects.toThrow("unknown case: nope");
    write(join(casesDir, "b-clean", "case.json"), JSON.stringify({ name: "b-clean" }));
    await expect(runEval({ casesDir, resultsDir, code: CODE }, deps({}, calls))).rejects.toThrow();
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
      { casesDir, resultsDir, code: CODE, caseIds: ["a-planted"] },
      deps({ "a-planted": response }),
    );
    expect(run.scores[0]).toMatchObject({ outcome: "errored", code });
    expect(run.totals.pass).toBe(false);
    expect(run.complete).toBe(false);
  });
});

describe("format", () => {
  it("prints the targets table and a TESTING.md row", async () => {
    const run = await runEval(
      { casesDir, resultsDir, code: CODE },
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
    await runEval({ casesDir, resultsDir, code: CODE, delaySeconds: 60 }, q.evalDeps);
    expect(q.sleeps).toEqual([60_000]);
  });

  it("retries a rate-limited case once after a minute, and keeps the retry's result", async () => {
    const q = queued([limited, ok]);
    const run = await runEval(
      { casesDir, resultsDir, code: CODE, caseIds: ["a-planted"] },
      q.evalDeps,
    );
    expect(q.calls()).toBe(2);
    expect(q.sleeps).toEqual([60_000]);
    expect(run.scores[0]).toMatchObject({ outcome: "scored", attempts: 2 });
    expect(q.progress[0]).toContain("rate limited, retrying once in 60s");
    expect(formatRetries(run.scores)[0]).toContain("1 (1 recovered)");
    expect(formatRetries(run.scores)[0]).toContain("per-minute limit");
  });

  it("gives up after one retry and says it looks like a daily limit", async () => {
    const q = queued([limited, limited]);
    const run = await runEval(
      { casesDir, resultsDir, code: CODE, caseIds: ["a-planted"] },
      q.evalDeps,
    );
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
    const run = await runEval(
      { casesDir, resultsDir, code: CODE, caseIds: ["a-planted"] },
      q.evalDeps,
    );
    expect(q.calls()).toBe(1);
    expect(q.sleeps).toEqual([]);
    expect(formatRetries(run.scores)).toEqual([]);
  });
});

describe("resume (P2-19)", () => {
  const ok = cliReport([{ path: "src/a.ts", line: 2, ruleId: null, severity: "BLOCKER" }]);
  const outage = cliReport([], { status: "skipped", skipCode: "AI_UNAVAILABLE" });

  /** Answers CLI calls in order from `queue`; records progress lines. */
  function queued(queue: CliResult[], onCall: () => void = () => undefined) {
    const progress: string[] = [];
    let calls = 0;
    const evalDeps: EvalDeps = {
      runCli: () => {
        onCall();
        return Promise.resolve(queue[calls++] ?? cliReport([]));
      },
      now: () => new Date(Date.UTC(2026, 11, 13, 10, 0, calls)),
      progress: (text) => progress.push(text),
      sleep: () => Promise.resolve(),
    };
    return { evalDeps, progress, calls: () => calls };
  }

  const read = (file: string) => JSON.parse(readFileSync(file, "utf8")) as EvalResultFile;

  /** Day 1: the first case scores, the second hits an outage. */
  async function dayOne(model?: string) {
    const run = await runEval(
      { casesDir, resultsDir, code: CODE, ...(model ? { model } : {}) },
      queued([ok, outage]).evalDeps,
    );
    expect(run.complete).toBe(false);
    return run.resultsFile;
  }

  it("saves the results file after every case, not only at the end", async () => {
    const seen: number[] = [];
    const q = queued([ok, cliReport([])], () => {
      const files = readdirSync(resultsDir);
      seen.push(files[0] ? read(join(resultsDir, files[0])).cases.length : -1);
    });
    await runEval({ casesDir, resultsDir, code: CODE }, q.evalDeps);
    // Before the 1st case the file holds nothing yet; before the 2nd it already holds the 1st.
    expect(seen).toEqual([-1, 1]);
  });

  it("marks an incomplete run: pass stays false even if every scored case passed", async () => {
    const file = await dayOne();
    const saved = read(file);
    expect(saved.complete).toBe(false);
    expect(saved.totals.pass).toBe(false);
    expect(saved.cases.map((c) => c.outcome)).toEqual(["scored", "errored"]);
  });

  it("re-runs only the errored and missing cases, into the same file", async () => {
    const file = await dayOne("gemini-2.5-flash");
    const calls: string[][] = [];
    const q = queued([cliReport([])]);
    const run = await runEval(
      { casesDir, resultsDir, code: CODE, resumeFile: file },
      {
        ...q.evalDeps,
        runCli: (dir, args) => {
          calls.push([...args]);
          return q.evalDeps.runCli(dir, args);
        },
      },
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("gemini-2.5-flash"); // the run's own model
    expect(q.progress[0]).toContain("1 scored, 1 to run");
    expect(run.resultsFile).toBe(file);
    expect(readdirSync(resultsDir)).toHaveLength(1);
    expect(run).toMatchObject({ complete: true, fullSet: true, model: "gemini-2.5-flash" });
    expect(run.totals.pass).toBe(true);
    const saved = read(file);
    expect(saved.cases.map((c) => [c.id, c.outcome])).toEqual([
      ["a-planted", "scored"],
      ["b-clean", "scored"],
    ]);
    expect(saved.sessions.map((s) => s.casesRun)).toEqual([2, 1]);
  });

  it("runs nothing when the file is already complete", async () => {
    const first = await runEval({ casesDir, resultsDir, code: CODE }, queued([ok]).evalDeps);
    const q = queued([]);
    const run = await runEval(
      { casesDir, resultsDir, code: CODE, resumeFile: first.resultsFile },
      q.evalDeps,
    );
    expect(q.calls()).toBe(0);
    expect(run.complete).toBe(true);
  });

  it("refuses when the code changed, has uncommitted changes, or the model differs", async () => {
    const file = await dayOne("gemini-2.5-flash");
    const q = queued([]);
    const resume = (code: CodeVersion, model?: string) =>
      runEval(
        { casesDir, resultsDir, code, resumeFile: file, ...(model ? { model } : {}) },
        q.evalDeps,
      );
    await expect(resume({ commit: "fff9999aaa", dirty: false })).rejects.toThrow(
      "the code changed since this run started (abc1234 → fff9999)",
    );
    await expect(resume({ ...CODE, dirty: true })).rejects.toThrow("uncommitted changes");
    await expect(resume(CODE, "gemini-other")).rejects.toThrow(
      "this run uses model gemini-2.5-flash",
    );
    expect(q.calls()).toBe(0);
  });

  it("refuses a run that started with uncommitted changes", async () => {
    const run = await runEval(
      { casesDir, resultsDir, code: { ...CODE, dirty: true } },
      queued([ok, outage]).evalDeps,
    );
    await expect(
      runEval(
        { casesDir, resultsDir, code: CODE, resumeFile: run.resultsFile },
        queued([]).evalDeps,
      ),
    ).rejects.toThrow("uncommitted changes");
  });

  it("refuses --case, an unreadable file, and an old (v1) results file", async () => {
    const file = await dayOne();
    const q = queued([]);
    await expect(
      runEval(
        { casesDir, resultsDir, code: CODE, resumeFile: file, caseIds: ["a-planted"] },
        q.evalDeps,
      ),
    ).rejects.toThrow("drop --case");
    await expect(
      runEval(
        { casesDir, resultsDir, code: CODE, resumeFile: join(root, "missing.json") },
        q.evalDeps,
      ),
    ).rejects.toThrow("cannot read");
    const old = join(root, "old.json");
    writeFileSync(old, JSON.stringify({ schemaVersion: 1, model: "m", cases: [] }));
    await expect(
      runEval({ casesDir, resultsDir, code: CODE, resumeFile: old }, q.evalDeps),
    ).rejects.toThrow("not a resumable results file");
    expect(q.calls()).toBe(0);
  });

  it("refuses when a planned case no longer exists", async () => {
    const file = await dayOne();
    rmSync(join(casesDir, "b-clean"), { recursive: true });
    await expect(
      runEval({ casesDir, resultsDir, code: CODE, resumeFile: file }, queued([]).evalDeps),
    ).rejects.toThrow("cases no longer exist: b-clean");
  });

  it("marks a --case run as not the full set", async () => {
    const run = await runEval(
      { casesDir, resultsDir, code: CODE, caseIds: ["a-planted"] },
      queued([ok]).evalDeps,
    );
    expect(run).toMatchObject({ complete: true, fullSet: false });
  });
});

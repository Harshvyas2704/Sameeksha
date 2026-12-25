// One eval run over the case set (D9, task 2.11). The CLI is injected, so tests use a fake.
// A run can span several sessions (P2-19): the results file is saved after every case, and
// `resumeFile` re-runs only the cases that errored or never ran, on the same code and model.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { EVAL } from "../config/defaults.js";
import { getChangedFiles } from "../git/diff.js";
import { buildCaseRepo, CASE_BASE_REF, CASE_HEAD_REF } from "./buildCase.js";
import { listCaseIds, loadCase, type EvalCase } from "./caseFile.js";
import {
  erroredCase,
  ReportSchema,
  scoreCase,
  totalsOf,
  type CaseScore,
  type Totals,
} from "./score.js";

/** The Sameeksha code being measured. A run is only comparable to itself on the same code. */
export interface CodeVersion {
  /** `git rev-parse HEAD` of the Sameeksha repo. */
  commit: string;
  /** Uncommitted changes in src/, evals/cases/ or package*.json. */
  dirty: boolean;
}

export interface EvalOptions {
  casesDir: string;
  resultsDir: string;
  code: CodeVersion;
  /** Run only these cases. Default: all of them. Not allowed with `resumeFile`. */
  caseIds?: readonly string[];
  /** Passed to the CLI as `--model`. Default: the case's config (DEFAULT_CONFIG.model). */
  model?: string;
  /** Wait between cases (not after the last), for per-minute rate limits. Default 0. */
  delaySeconds?: number;
  /** Continue this results file: run only its errored and missing cases. */
  resumeFile?: string;
}

export interface CliResult {
  exitCode: number;
  stdout: string;
}

export interface EvalDeps {
  /** Runs `sameeksha <args>` with `cwd` = the case repo. */
  runCli(repoDir: string, args: readonly string[]): Promise<CliResult>;
  now(): Date;
  progress(text: string): void;
  sleep(ms: number): Promise<void>;
}

export interface EvalRun {
  scores: CaseScore[];
  totals: Totals;
  resultsFile: string;
  /** As saved in the results file ("config default" when no --model was given). */
  model: string;
  /** Every planned case is scored: none errored, none missing. */
  complete: boolean;
  /** The planned cases are the whole eval set (no `--case`). */
  fullSet: boolean;
}

/** Saved to evals/results/. Counts, paths, lines and rule IDs only (README, "Results"). */
export interface EvalResultFile {
  schemaVersion: 2;
  model: string;
  code: CodeVersion;
  /** The planned cases, in run order. */
  caseIds: string[];
  fullSet: boolean;
  complete: boolean;
  /** One entry per `npm run eval` that worked on this file. */
  sessions: { startedAt: string; durationMs: number; casesRun: number }[];
  /** Over the cases in `cases`. `pass` is only true when `complete` is too. */
  totals: Totals;
  /** In `caseIds` order; cases that never ran are absent. */
  cases: CaseScore[];
}

/** Our own file, but read back from disk: the parts resume relies on are validated. */
const ResultFileSchema = z.object({
  schemaVersion: z.literal(2),
  model: z.string(),
  code: z.object({ commit: z.string(), dirty: z.boolean() }),
  caseIds: z.array(z.string()),
  fullSet: z.boolean(),
  sessions: z.array(
    z.object({ startedAt: z.string(), durationMs: z.number(), casesRun: z.number() }),
  ),
  cases: z.array(
    z.custom<CaseScore>(
      (value) =>
        typeof value === "object" &&
        value !== null &&
        typeof (value as { id?: unknown }).id === "string" &&
        ["scored", "errored"].includes(String((value as { outcome?: unknown }).outcome)),
    ),
  ),
});

/** Every case is checked before the first (paid) model call, so a bad case fails fast. */
export async function runEval(options: EvalOptions, deps: EvalDeps): Promise<EvalRun> {
  const all = listCaseIds(options.casesDir);
  const plan = options.resumeFile ? resumePlan(options, all) : freshPlan(options, all, deps);
  const toRun = plan.caseIds.filter((id) => plan.scores.get(id)?.outcome !== "scored");
  const cases = toRun.map((id) => loadCase(options.casesDir, id));
  if (options.resumeFile) {
    deps.progress(
      `Resuming ${options.resumeFile}: ${plan.caseIds.length - toRun.length} scored, ${toRun.length} to run`,
    );
  }

  const sessionStart = deps.now();
  const session = { startedAt: sessionStart.toISOString(), durationMs: 0, casesRun: 0 };
  plan.file.sessions.push(session);
  const save = () => {
    session.durationMs = deps.now().getTime() - sessionStart.getTime();
    writeResults(plan.resultsFile, plan.file, plan.caseIds, plan.scores);
  };

  const delayMs = (options.delaySeconds ?? 0) * 1000;
  for (const [index, evalCase] of cases.entries()) {
    if (index > 0 && delayMs > 0) await deps.sleep(delayMs);
    const label = `[${index + 1}/${cases.length}]`;
    const caseStart = deps.now().getTime();
    let score = await runCase(options.casesDir, plan.model, deps, evalCase);
    // P2-16: one retry after a minute tells a per-minute limit (recovers) from a daily one.
    if (score.outcome === "errored" && score.code === "AI_RATE_LIMITED") {
      deps.progress(
        `${label} ${evalCase.name}: rate limited, retrying once in ${EVAL.rateLimitRetryMs / 1000}s`,
      );
      await deps.sleep(EVAL.rateLimitRetryMs);
      score = { ...(await runCase(options.casesDir, plan.model, deps, evalCase)), attempts: 2 };
    }
    plan.scores.set(evalCase.name, score);
    session.casesRun++;
    // P2-19: saved after every case, so a stopped run or a daily limit loses nothing.
    save();
    const seconds = Math.round((deps.now().getTime() - caseStart) / 1000);
    deps.progress(`${label} ${summary(score)} (${seconds}s)`);
  }
  save();

  const result = plan.file;
  return {
    scores: result.cases,
    totals: result.totals,
    resultsFile: plan.resultsFile,
    model: result.model,
    complete: result.complete,
    fullSet: result.fullSet,
  };
}

interface Plan {
  resultsFile: string;
  file: EvalResultFile;
  caseIds: string[];
  model: string | undefined;
  scores: Map<string, CaseScore>;
}

function freshPlan(options: EvalOptions, all: readonly string[], deps: EvalDeps): Plan {
  const caseIds = options.caseIds?.length ? [...options.caseIds] : [...all];
  const unknown = caseIds.filter((id) => !all.includes(id));
  if (unknown.length) throw new Error(`unknown case: ${unknown.join(", ")}`);
  mkdirSync(options.resultsDir, { recursive: true });
  return {
    resultsFile: join(options.resultsDir, `${fileStamp(deps.now())}.json`),
    caseIds,
    model: options.model,
    scores: new Map(),
    file: {
      schemaVersion: 2,
      model: options.model ?? "config default",
      code: options.code,
      caseIds,
      fullSet: caseIds.length === all.length,
      complete: false,
      sessions: [],
      totals: totalsOf([]),
      cases: [],
    },
  };
}

/** P2-19: resume only on the same committed code and model, so the run stays one version. */
function resumePlan(options: EvalOptions, all: readonly string[]): Plan {
  const resultsFile = options.resumeFile ?? "";
  if (options.caseIds?.length) throw new Error("--resume runs the file's own cases; drop --case");
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(resultsFile, "utf8"));
  } catch {
    throw new Error(`cannot read ${resultsFile}`);
  }
  const parsed = ResultFileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `${resultsFile} is not a resumable results file (made before --resume existed?)`,
    );
  }
  const saved = parsed.data;
  if (saved.code.dirty || options.code.dirty) {
    throw new Error(
      "cannot resume with uncommitted changes in src/, evals/cases/ or package*.json: commit them and start a new run",
    );
  }
  if (saved.code.commit !== options.code.commit) {
    throw new Error(
      `the code changed since this run started (${short(saved.code.commit)} → ${short(options.code.commit)}): start a new run`,
    );
  }
  const savedModel = saved.model === "config default" ? undefined : saved.model;
  if (options.model !== undefined && options.model !== savedModel) {
    throw new Error(`this run uses model ${saved.model}; drop --model or start a new run`);
  }
  const unknown = saved.caseIds.filter((id) => !all.includes(id));
  if (unknown.length) throw new Error(`cases no longer exist: ${unknown.join(", ")}`);
  return {
    resultsFile,
    caseIds: saved.caseIds,
    model: savedModel,
    scores: new Map(saved.cases.map((score) => [score.id, score])),
    file: { ...saved, complete: false, totals: totalsOf([]), cases: [] },
  };
}

function writeResults(
  path: string,
  file: EvalResultFile,
  caseIds: readonly string[],
  scores: ReadonlyMap<string, CaseScore>,
): void {
  file.cases = caseIds.flatMap((id) => scores.get(id) ?? []);
  file.complete = caseIds.every((id) => scores.get(id)?.outcome === "scored");
  const totals = totalsOf(file.cases);
  file.totals = { ...totals, pass: totals.pass && file.complete };
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
}

async function runCase(
  casesDir: string,
  model: string | undefined,
  deps: EvalDeps,
  evalCase: EvalCase,
): Promise<CaseScore> {
  const repo = await buildCaseRepo(join(casesDir, evalCase.name));
  try {
    const changed = await getChangedFiles(repo.dir, CASE_BASE_REF, CASE_HEAD_REF);
    const addedLines = new Map(changed.map((file) => [file.path, file.addedLines]));
    const args = ["review", "--base", CASE_BASE_REF, "--head", CASE_HEAD_REF, "--json"];
    if (model) args.push("--model", model);

    const cli = await deps.runCli(repo.dir, args);
    if (cli.exitCode !== 0) return erroredCase(evalCase, `CLI_EXIT_${cli.exitCode}`);
    let raw: unknown;
    try {
      raw = JSON.parse(cli.stdout);
    } catch {
      return erroredCase(evalCase, "REPORT_NOT_JSON");
    }
    const report = ReportSchema.safeParse(raw);
    if (!report.success) return erroredCase(evalCase, "REPORT_INVALID");
    return scoreCase(evalCase, report.data, addedLines);
  } finally {
    repo.cleanup();
  }
}

function summary(score: CaseScore): string {
  if (score.outcome === "errored") return `${score.id}: errored (${score.code ?? "unknown"})`;
  const caught = score.expected.filter((item) => item.caught).length;
  const expected = score.expected.length ? `, caught ${caught}/${score.expected.length}` : "";
  return `${score.id}: ${score.inline} inline${expected}, wrong ${score.wrong.length}`;
}

function short(sha: string): string {
  return sha.slice(0, 7);
}

/** Local time, e.g. 2026-12-11-1432-05, so results sort by name. */
function fileStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-` +
    `${pad(date.getHours())}${pad(date.getMinutes())}-${pad(date.getSeconds())}`
  );
}

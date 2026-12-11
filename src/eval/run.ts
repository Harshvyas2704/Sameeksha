// One eval run over the case set (D9, task 2.11). The CLI is injected, so tests use a fake.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getChangedFiles } from "../git/diff.js";
import { buildCaseRepo, CASE_BASE_REF, CASE_HEAD_REF } from "./buildCase.js";
import { listCaseIds, loadCase } from "./caseFile.js";
import {
  erroredCase,
  ReportSchema,
  scoreCase,
  totalsOf,
  type CaseScore,
  type Totals,
} from "./score.js";

export interface EvalOptions {
  casesDir: string;
  resultsDir: string;
  /** Run only these cases. Default: all of them. */
  caseIds?: readonly string[];
  /** Passed to the CLI as `--model`. Default: the case's config (DEFAULT_CONFIG.model). */
  model?: string;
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
}

export interface EvalRun {
  scores: CaseScore[];
  totals: Totals;
  resultsFile: string;
}

/** Saved to evals/results/. Counts, paths, lines and rule IDs only (README, "Results"). */
export interface EvalResultFile {
  schemaVersion: 1;
  startedAt: string;
  durationMs: number;
  model: string;
  totals: Totals;
  cases: CaseScore[];
}

/** Every case is checked before the first (paid) model call, so a bad case fails fast. */
export async function runEval(options: EvalOptions, deps: EvalDeps): Promise<EvalRun> {
  const all = listCaseIds(options.casesDir);
  const ids = options.caseIds?.length ? [...options.caseIds] : all;
  const unknown = ids.filter((id) => !all.includes(id));
  if (unknown.length) throw new Error(`unknown case: ${unknown.join(", ")}`);
  const cases = ids.map((id) => loadCase(options.casesDir, id));

  const startedAt = deps.now();
  const scores: CaseScore[] = [];
  for (const [index, evalCase] of cases.entries()) {
    const caseStart = deps.now().getTime();
    const score = await runCase(options, deps, evalCase);
    scores.push(score);
    const seconds = Math.round((deps.now().getTime() - caseStart) / 1000);
    deps.progress(`[${index + 1}/${cases.length}] ${summary(score)} (${seconds}s)`);
  }

  const totals = totalsOf(scores);
  const result: EvalResultFile = {
    schemaVersion: 1,
    startedAt: startedAt.toISOString(),
    durationMs: deps.now().getTime() - startedAt.getTime(),
    model: options.model ?? "config default",
    totals,
    cases: scores,
  };
  mkdirSync(options.resultsDir, { recursive: true });
  const resultsFile = join(options.resultsDir, `${fileStamp(startedAt)}.json`);
  writeFileSync(resultsFile, `${JSON.stringify(result, null, 2)}\n`);
  return { scores, totals, resultsFile };
}

async function runCase(
  options: EvalOptions,
  deps: EvalDeps,
  evalCase: ReturnType<typeof loadCase>,
): Promise<CaseScore> {
  const repo = await buildCaseRepo(join(options.casesDir, evalCase.name));
  try {
    const changed = await getChangedFiles(repo.dir, CASE_BASE_REF, CASE_HEAD_REF);
    const addedLines = new Map(changed.map((file) => [file.path, file.addedLines]));
    const args = ["review", "--base", CASE_BASE_REF, "--head", CASE_HEAD_REF, "--json"];
    if (options.model) args.push("--model", options.model);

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

/** Local time, e.g. 2026-12-11-1432-05, so results sort by name. */
function fileStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-` +
    `${pad(date.getHours())}${pad(date.getMinutes())}-${pad(date.getSeconds())}`
  );
}

// `npm run eval` entry point (bundled to dist/eval.js, next to the CLI's dist/index.js).
// Runs the real CLI on every case: each case is one real Gemini call (D9, RULES T4).
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EVAL } from "../config/defaults.js";
import { EVAL_USAGE, parseEvalArgs } from "./args.js";
import { formatCases, formatRetries, formatTestingRow, formatTotals } from "./format.js";
import { runEval, type CliResult } from "./run.js";

const CLI_PATH = join(dirname(fileURLToPath(import.meta.url)), "index.js");

function runCli(repoDir: string, args: readonly string[]): Promise<CliResult> {
  return new Promise((resolve) => {
    // execFile, not a shell (S2). The key reaches the CLI through the inherited environment
    // only, never through arguments (S6). Its stderr (numbers-only logs) is not shown.
    execFile(
      process.execPath,
      [CLI_PATH, ...args],
      {
        cwd: repoDir,
        timeout: EVAL.caseTimeoutMs,
        maxBuffer: EVAL.maxReportBytes,
        encoding: "utf8",
      },
      (error, stdout) => {
        const code = error && typeof error.code === "number" ? error.code : error ? -1 : 0;
        resolve({ exitCode: code, stdout });
      },
    );
  });
}

async function main(): Promise<number> {
  const args = parseEvalArgs(process.argv.slice(2));
  if (args.command === "help") {
    process.stdout.write(`${EVAL_USAGE}\n`);
    return 0;
  }
  if (args.command === "error") {
    process.stderr.write(`${args.message}\n\n${EVAL_USAGE}\n`);
    return 2;
  }
  if (!process.env.GEMINI_API_KEY) {
    process.stderr.write("GEMINI_API_KEY is not set. Export it in this terminal first.\n");
    return 2;
  }
  const casesDir = join(process.cwd(), "evals", "cases");
  if (!existsSync(casesDir) || !existsSync(CLI_PATH)) {
    process.stderr.write("Run this from the Sameeksha repo root with `npm run eval`.\n");
    return 2;
  }

  try {
    const run = await runEval(
      {
        casesDir,
        resultsDir: join(process.cwd(), "evals", "results"),
        caseIds: args.caseIds,
        delaySeconds: args.delaySeconds,
        ...(args.model ? { model: args.model } : {}),
      },
      {
        runCli,
        now: () => new Date(),
        progress: (text) => process.stdout.write(`${text}\n`),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      },
    );
    // Local date, like the results file name (toISOString would give the UTC date).
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((part) => String(part).padStart(2, "0"))
      .join("-");
    const t = run.totals;
    process.stdout.write(
      [
        "",
        `Eval: ${t.cases} cases (${t.scored} scored, ${t.errored} errored), model ${args.model ?? "from config"}${args.delaySeconds ? `, ${args.delaySeconds}s between cases` : ""}`,
        "",
        formatTotals(t),
        "",
        formatCases(run.scores),
        "",
        ...formatRetries(run.scores),
        `Result: ${t.pass ? "PASS ✅" : "FAIL ❌"}${t.errored ? " (cases errored: re-run before counting this run)" : ""}`,
        `Saved:  ${run.resultsFile}`,
        "",
        "Row for TESTING.md:",
        formatTestingRow(t, date),
        "",
      ].join("\n"),
    );
    return 0;
  } catch (error) {
    // Case files are our own; their errors are safe to show.
    process.stderr.write(
      `Eval failed: ${error instanceof Error ? error.message : "unknown error"}\n`,
    );
    return 2;
  }
}

process.exitCode = await main();

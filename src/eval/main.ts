// `npm run eval` entry point (bundled to dist/eval.js, next to the CLI's dist/index.js).
// Runs the real CLI on every case: each case is one real Gemini call (D9, RULES T4).
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { EVAL } from "../config/defaults.js";
import { ModelIdSchema } from "../config/index.js";
import { formatCases, formatTestingRow, formatTotals } from "./format.js";
import { runEval, type CliResult } from "./run.js";

const USAGE = `Usage: npm run eval -- [--case <id>[,<id>...]] [--model <id>]

  --case <ids>    Run only these cases (comma separated). Default: all of evals/cases/.
  --model <id>    Gemini model for every case, e.g. gemini-2.5-flash. Default: from config.

Needs GEMINI_API_KEY. Every case makes a real model call.`;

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
  let values: { case?: string; model?: string; help?: boolean };
  try {
    ({ values } = parseArgs({
      options: {
        case: { type: "string" },
        model: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    }));
  } catch {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  if (values.help) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  if (values.model !== undefined && !ModelIdSchema.safeParse(values.model).success) {
    process.stderr.write("--model must be a model ID like gemini-2.5-flash\n");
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

  const caseIds = values.case
    ?.split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  try {
    const run = await runEval(
      {
        casesDir,
        resultsDir: join(process.cwd(), "evals", "results"),
        ...(caseIds ? { caseIds } : {}),
        ...(values.model ? { model: values.model } : {}),
      },
      {
        runCli,
        now: () => new Date(),
        progress: (text) => process.stdout.write(`${text}\n`),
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
        `Eval: ${t.cases} cases (${t.scored} scored, ${t.errored} errored), model ${values.model ?? "from config"}`,
        "",
        formatTotals(t),
        "",
        formatCases(run.scores),
        "",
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

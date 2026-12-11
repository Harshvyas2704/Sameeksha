// `npm run eval -- ...` arguments. Pure, so it is unit-tested; main.ts only wires it up.
import { parseArgs } from "node:util";
import { EVAL } from "../config/defaults.js";
import { ModelIdSchema } from "../config/index.js";

export const EVAL_USAGE = `Usage: npm run eval -- [--case <id>[,<id>...]] [--model <id>] [--delay <seconds>]

  --case <ids>       Run only these cases (comma separated). Default: all of evals/cases/.
  --model <id>       Gemini model for every case, e.g. gemini-2.5-flash. Default: from config.
  --delay <seconds>  Wait this long between cases, for per-minute rate limits (0 to ${EVAL.maxDelaySeconds}). Default: 0.

Needs GEMINI_API_KEY. Every case makes a real model call. A case that hits the rate limit
is retried once after ${EVAL.rateLimitRetryMs / 1000} seconds.`;

export type EvalArgs =
  | { command: "run"; caseIds: string[]; model: string | undefined; delaySeconds: number }
  | { command: "help" }
  | { command: "error"; message: string };

export function parseEvalArgs(argv: readonly string[]): EvalArgs {
  let values: { case?: string; model?: string; delay?: string; help?: boolean };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        case: { type: "string" },
        model: { type: "string" },
        delay: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    }));
  } catch {
    return { command: "error", message: "Unknown or incomplete option." };
  }
  if (values.help) return { command: "help" };
  if (values.model !== undefined && !ModelIdSchema.safeParse(values.model).success) {
    return { command: "error", message: "--model must be a model ID like gemini-2.5-flash" };
  }
  let delaySeconds = 0;
  if (values.delay !== undefined) {
    delaySeconds = Number(values.delay);
    if (
      !/^\d+$/.test(values.delay) ||
      !Number.isSafeInteger(delaySeconds) ||
      delaySeconds > EVAL.maxDelaySeconds
    ) {
      return {
        command: "error",
        message: `--delay must be a whole number of seconds from 0 to ${EVAL.maxDelaySeconds}`,
      };
    }
  }
  const caseIds = (values.case ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return { command: "run", caseIds, model: values.model, delaySeconds };
}

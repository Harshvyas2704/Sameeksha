import { parseArgs } from "node:util";
import { ModelIdSchema } from "../config/index.js";

export interface ReviewArgs {
  command: "review";
  base: string;
  head: string;
  json: boolean;
  config: string | undefined;
  /** Overrides the config's model for this run. */
  model: string | undefined;
}

export type ParsedArgs = ReviewArgs | { command: "help" } | { command: "error"; message: string };

export const USAGE = `Usage: sameeksha review --base <ref> [--head <ref>] [--json] [--config <path>] [--model <id>]

  --base <ref>     Branch or commit the PR targets (rules and config are read from here)
  --head <ref>     Branch or commit to review (default: HEAD)
  --json           Print the full report as JSON
  --config <path>  Repo-relative config path (default: .github/sameeksha.yml)
  --model <id>     Gemini model for this run, e.g. gemini-2.5-flash (default: from config)

Needs GEMINI_API_KEY in the environment for the AI review.`;

export function parseCliArgs(argv: readonly string[]): ParsedArgs {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        base: { type: "string" },
        head: { type: "string", default: "HEAD" },
        json: { type: "boolean", default: false },
        config: { type: "string" },
        model: { type: "string" },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (error) {
    // parseArgs messages name the bad option only, never file contents.
    return {
      command: "error",
      message: error instanceof Error ? error.message : "Invalid arguments",
    };
  }
  const { values, positionals } = parsed;
  if (values.help || positionals.length === 0) return { command: "help" };
  if (positionals[0] !== "review" || positionals.length > 1) {
    return { command: "error", message: `Unknown command: ${positionals.join(" ")}` };
  }
  if (!values.base) return { command: "error", message: "Missing --base <ref>" };
  if (values.model !== undefined && !ModelIdSchema.safeParse(values.model).success) {
    return { command: "error", message: "--model must be a model ID like gemini-2.5-flash" };
  }
  return {
    command: "review",
    base: values.base,
    head: values.head,
    json: values.json,
    config: values.config,
    model: values.model,
  };
}

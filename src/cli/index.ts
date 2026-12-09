// `sameeksha review` (task 1.18). Returns an exit code instead of calling process.exit,
// so it stays testable. Exit codes: 0 = done (also when the AI failed, R1),
// 1 = invalid config/rules, bad ref, or a Sameeksha bug (R2), 2 = bad arguments.
import { ConfigError, type Config } from "../config/index.js";
import { GitError } from "../git/run.js";
import { findRepoRoot } from "../git/show.js";
import { log } from "../log/index.js";
import { createGeminiProvider } from "../providers/index.js";
import { runReview } from "../review/run.js";
import { RulesError } from "../rules/index.js";
import type { ReviewProvider } from "../types.js";
import { parseCliArgs, USAGE } from "./args.js";
import { formatReport } from "./print.js";

export interface CliDeps {
  cwd: string;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  createProvider: (config: Config) => ReviewProvider;
}

const defaultDeps = (): CliDeps => ({
  cwd: process.cwd(),
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  createProvider: (config) => createGeminiProvider(config.model),
});

export async function runCli(
  argv: readonly string[],
  overrides: Partial<CliDeps> = {},
): Promise<number> {
  const deps = { ...defaultDeps(), ...overrides };
  const args = parseCliArgs(argv);
  if (args.command === "help") {
    deps.stdout(`${USAGE}\n`);
    return 0;
  }
  if (args.command === "error") {
    deps.stderr(`${args.message}\n\n${USAGE}\n`);
    return 2;
  }

  try {
    const repoDir = await findRepoRoot(deps.cwd);
    const report = await runReview({
      repoDir,
      baseRef: args.base,
      headRef: args.head,
      ...(args.config ? { configPath: args.config } : {}),
      // --model wins over the config file, for this run only.
      createProvider: (config) =>
        deps.createProvider(args.model ? { ...config, model: args.model } : config),
    });
    deps.stdout(args.json ? `${JSON.stringify(report, null, 2)}\n` : formatReport(report));
    return 0;
  } catch (error) {
    // Our own errors carry safe, specific messages (no file contents).
    if (error instanceof ConfigError || error instanceof RulesError || error instanceof GitError) {
      deps.stderr(`Sameeksha: ${error.message}\n`);
      return 1;
    }
    // Anything else is a bug (R2). The raw message could quote code, so only the type is shown.
    log.error("cli.unexpected_error", error);
    const name = error instanceof Error ? error.name : "unknown";
    deps.stderr(`Sameeksha: unexpected error (${name}). This is a bug in Sameeksha.\n`);
    return 1;
  }
}

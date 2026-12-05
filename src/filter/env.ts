import { posix } from "node:path";
import { ENV_TEMPLATE_SUFFIXES } from "../config/defaults.js";
import type { NameStatusEntry } from "../git/parse.js";
import type { FileFinding, SkippedFile } from "../types.js";

export interface EnvFileResult {
  /** One BLOCKER per `.env*` file the PR adds content to. */
  findings: FileFinding[];
  /** Every `.env*` file in the diff: none of them is read or sent (S5). */
  skipped: SkippedFile[];
}

/** `.env`, `.env.local`, `config/.ENV.prod`, `.envrc`: the file name starts with ".env". */
export function isEnvFile(path: string): boolean {
  return posix.basename(path).toLowerCase().startsWith(".env");
}

/** `.env.example`, `.env.local.sample`, `.env.template`. */
export function isEnvTemplate(path: string): boolean {
  const name = posix.basename(path).toLowerCase();
  return ENV_TEMPLATE_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

/**
 * Turns the `.env*` entries of the diff into code-made findings (D3, S5).
 * Pure: it sees paths and statuses only, never contents.
 */
export function detectEnvFiles(entries: readonly NameStatusEntry[]): EnvFileResult {
  const result: EnvFileResult = { findings: [], skipped: [] };
  for (const entry of entries) {
    // The caller asks git for `.env*` files only; this keeps the function safe on any list.
    if (!isEnvFile(entry.path)) continue;
    result.skipped.push({ path: entry.path, reason: "env-file" });
    // Deleting a .env file is the fix, not the problem. Templates hold placeholders.
    if (entry.status === "deleted" || isEnvTemplate(entry.path)) continue;
    result.findings.push(envFileFinding(entry.path));
  }
  return result;
}

// The text never includes the path: it comes from the PR author and could carry markdown.
// The finding is attached to the file, so the reader already sees which one it is.
function envFileFinding(path: string): FileFinding {
  return {
    path,
    severity: "BLOCKER",
    layer: "SECURITY",
    ruleId: null,
    title: "Env file committed",
    body:
      "`.env` files usually hold secrets such as API keys and passwords. " +
      "Sameeksha did not read this file. If it holds real values, treat them as leaked.",
    fixType: "GUIDE",
    fixSteps: [
      "Remove the file from the PR: `git rm --cached <file>`, then commit.",
      "Add `.env*` to `.gitignore`. To share the expected keys, commit a `.env.example` with placeholder values.",
      "If the file held real secrets, rotate them now: they stay in the branch history even after the file is removed.",
    ],
  };
}

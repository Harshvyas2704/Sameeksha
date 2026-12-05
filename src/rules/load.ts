import { RepoPathSchema } from "../config/schema.js";
import { readFileAtRef } from "../git/show.js";
import { log } from "../log/index.js";
import type { Rule } from "../types.js";
import { parseRules, RulesError } from "./parse.js";

export interface LoadRulesOptions {
  repoDir: string;
  /** The base ref (S3). A PR can never change the rules it is reviewed against. */
  baseRef: string;
  /** `config.rulesFile`. */
  path: string;
}

/**
 * Reads and validates the rules file from the base ref. A missing file means no repo rules:
 * the review still runs with the general instructions. An invalid file throws RulesError.
 */
export async function loadRules({ repoDir, baseRef, path }: LoadRulesOptions): Promise<Rule[]> {
  if (!RepoPathSchema.safeParse(path).success) {
    throw new RulesError("Rules file path is invalid: must be a relative path inside the repo");
  }
  const markdown = await readFileAtRef(repoDir, baseRef, path);
  if (markdown === null) {
    log.info("rules.missing");
    return [];
  }
  const rules = parseRules(markdown, path);
  const retired = rules.filter((rule) => rule.status === "retired").length;
  log.info("rules.loaded", { rules: rules.length, active: rules.length - retired, retired });
  return rules;
}

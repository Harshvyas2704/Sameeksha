import type { Config } from "../config/index.js";
import { readFileAtRef } from "../git/show.js";
import { log } from "../log/index.js";
import type { ChangedFile, Layer, Rule } from "../types.js";
import { extractImports } from "./imports.js";
import { buildTriggers, detectLayers, selectRules } from "./layers.js";

export interface RuleSelectionOptions {
  repoDir: string;
  /** Imports are read from the files as they are on the PR head. */
  headRef: string;
  /** The reviewable files only (after the skip list and .env detection). */
  files: readonly ChangedFile[];
  /** All rules from loadRules, retired ones included. */
  rules: readonly Rule[];
  config: Pick<Config, "layers" | "limits">;
}

export interface RuleSelection {
  /** Detected layers in LAYERS order; GENERAL is always there. */
  layers: Layer[];
  /** The active rules to send to the model. */
  rules: Rule[];
}

/** Detects the layers a PR touches and picks the rules to send (D6). */
export async function selectRulesForChanges(options: RuleSelectionOptions): Promise<RuleSelection> {
  const { repoDir, headRef, files, rules, config } = options;
  const active = rules.filter((rule) => rule.status === "active");

  const texts: string[] = [];
  for (const file of files) {
    for (const hunk of file.hunks) texts.push(...hunk.added.map((added) => added.text));
    // Sequential on purpose: one short git call per file, no burst of processes.
    const source = await readFileAtRef(repoDir, headRef, file.path);
    if (source !== null) texts.push(...extractImports(source));
  }

  const layers = detectLayers(texts, buildTriggers(active, config.layers));
  const selected = selectRules(rules, layers, config.limits.ruleFilterThreshold);
  log.info("rules.selected", {
    layers: layers.length,
    active: active.length,
    selected: selected.length,
  });
  return { layers, rules: selected };
}

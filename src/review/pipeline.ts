// The post-model stages in their D4 order (task 2.8). Pure: comments in, comments and
// counts out (RULES A4). runReview calls this once, over the comments of every batch, so
// dedupe and caps see the whole PR.
import type { Config } from "../config/index.js";
import type { ChangedFile, Comment, Layer, Rule } from "../types.js";
import { applyCaps, type CapsResult } from "./caps.js";
import { CRITIC_DROPS, criticFilter, type CriticDrop } from "./critic.js";
import { dedupeComments } from "./dedupe.js";
import { applyFixRules, FIX_RULE_DOWNGRADES, type FixRuleDowngrade } from "./fixRules.js";
import { checkCommitSafety, SAFETY_DOWNGRADES, type SafetyDowngrade } from "./safety.js";

export interface PipelineInput {
  /** Comments on verified `+` lines (after line mapping). */
  inline: readonly Comment[];
  /** Comments whose line could not be verified (D3). */
  unplaced: readonly Comment[];
  /** The rules sent to the model. */
  rules: readonly Rule[];
  /** Layers detected in the PR. */
  layers: readonly Layer[];
  /** The reviewable changed files. */
  files: readonly ChangedFile[];
  limits: Pick<Config["limits"], "maxBlockersInline" | "maxWarningsInline">;
}

/** Counts per stage, every key present (0 when nothing happened). Numbers only (S1). */
export interface PipelineStats {
  critic: Record<CriticDrop | "unknownRules" | "severityLowered", number>;
  dedupe: { sameLine: number; mergedRule: number };
  fixRules: Record<FixRuleDowngrade, number>;
  safety: Record<SafetyDowngrade, number>;
  caps: CapsResult["stats"];
}

export interface PipelineResult {
  /** Comments to post inline. */
  comments: Comment[];
  /** D4 summary notes: NITPICKs, extra BLOCKERs/WARNINGs, unplaced comments. */
  notes: Comment[];
  stats: PipelineStats;
}

/**
 * D4 order: critic → dedupe → fix rules → COMMIT safety (S10) → [verifier, task 2.6] → caps.
 * The critic, fix rules and safety also run on unplaced comments, because they still reach
 * the summary. Dedupe runs on inline comments only: unplaced lines are not trustworthy.
 */
export function refineComments(input: PipelineInput): PipelineResult {
  const options = { rules: input.rules, layers: input.layers };
  const criticInline = criticFilter(input.inline, options);
  const criticUnplaced = criticFilter(input.unplaced, options);

  const deduped = dedupeComments(criticInline.comments);

  const fixedInline = applyFixRules(deduped.comments, input.files);
  const fixedUnplaced = applyFixRules(criticUnplaced.comments, input.files);

  const safeInline = checkCommitSafety(fixedInline.comments, input.files);
  const safeUnplaced = checkCommitSafety(fixedUnplaced.comments, input.files);

  // Task 2.6 (verifier) goes here, before caps, so rejected comments never take a slot.

  const capped = applyCaps(safeInline.comments, safeUnplaced.comments, input.limits);

  return {
    comments: capped.inline,
    notes: capped.summaryNotes,
    stats: {
      critic: {
        ...counts(CRITIC_DROPS, criticInline.dropped, criticUnplaced.dropped),
        unknownRules: criticInline.unknownRules + criticUnplaced.unknownRules,
        severityLowered: criticInline.severityLowered + criticUnplaced.severityLowered,
      },
      dedupe: { sameLine: deduped.sameLine, mergedRule: deduped.mergedRule },
      fixRules: counts(FIX_RULE_DOWNGRADES, fixedInline.downgraded, fixedUnplaced.downgraded),
      safety: counts(SAFETY_DOWNGRADES, safeInline.downgraded, safeUnplaced.downgraded),
      caps: capped.stats,
    },
  };
}

/** An empty result, for runs that never reached the model. */
export function emptyPipelineStats(): PipelineStats {
  return refineComments({
    inline: [],
    unplaced: [],
    rules: [],
    layers: [],
    files: [],
    limits: { maxBlockersInline: 0, maxWarningsInline: 0 },
  }).stats;
}

function counts<K extends string>(
  keys: readonly K[],
  ...parts: Partial<Record<K, number>>[]
): Record<K, number> {
  const result = {} as Record<K, number>;
  for (const key of keys) {
    result[key] = parts.reduce<number>((total, part) => total + (part[key] ?? 0), 0);
  }
  return result;
}

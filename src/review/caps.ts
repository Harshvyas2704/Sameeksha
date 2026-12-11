// Caps and ranking (D4). Pure: comments and limits in, inline comments and summary notes out
// (RULES A4). Developers ignore noisy bots, so only a few comments go inline.
import type { Config } from "../config/index.js";
import { SEVERITY_RANK, type Comment, type FixType, type Layer } from "../types.js";

export interface CapsResult {
  /** Comments to post inline, in input order. */
  inline: Comment[];
  /** D4: the collapsed `<details>` section of the summary. Most severe first, then input order. */
  summaryNotes: Comment[];
  /** Counts for logs (S1). */
  stats: {
    blockersInline: number;
    warningsInline: number;
    /** BLOCKERs past `maxBlockersInline`. */
    extraBlockers: number;
    /** WARNINGs past `maxWarningsInline`. */
    extraWarnings: number;
    nitpicks: number;
    /** Comments whose line could not be verified (D3), passed in as `unplaced`. */
    unplaced: number;
  };
}

/** D4 WARNING ranking: layer order, most important first. */
const LAYER_RANK: Readonly<Record<Layer, number>> = {
  SECURITY: 0,
  API: 1,
  NAVIGATION: 2,
  UI: 3,
  GENERAL: 4,
};

/** D4 WARNING ranking: fixes that are easiest to act on first. */
const FIX_RANK: Readonly<Record<FixType, number>> = { COMMIT: 0, GUIDE: 1, NONE: 2 };

/**
 * D4 caps:
 * - BLOCKERs inline, up to `maxBlockersInline` (a safety limit).
 * - Top `maxWarningsInline` WARNINGs inline, ranked by: has ruleId, then layer (SECURITY, API,
 *   NAVIGATION, UI, GENERAL), then fixType (COMMIT, GUIDE, NONE), then input order.
 * - Everything else goes to the summary notes: NITPICKs, extra BLOCKERs and WARNINGs, and the
 *   `unplaced` comments that failed line validation.
 * BLOCKERs past the limit are chosen with the same ranking, so the limit keeps the best ones.
 */
export function applyCaps(
  comments: readonly Comment[],
  unplaced: readonly Comment[],
  limits: Pick<Config["limits"], "maxBlockersInline" | "maxWarningsInline">,
): CapsResult {
  const blockers = comments.filter((comment) => comment.severity === "BLOCKER");
  const warnings = comments.filter((comment) => comment.severity === "WARNING");
  const nitpicks = comments.filter((comment) => comment.severity === "NITPICK");

  const keptBlockers = topRanked(blockers, limits.maxBlockersInline);
  const keptWarnings = topRanked(warnings, limits.maxWarningsInline);
  const inlineSet = new Set([...keptBlockers, ...keptWarnings]);

  const inline = comments.filter((comment) => inlineSet.has(comment));
  const overflow = comments.filter((comment) => !inlineSet.has(comment));
  const summaryNotes = stableSort(
    [...overflow, ...unplaced],
    (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity],
  );

  return {
    inline,
    summaryNotes,
    stats: {
      blockersInline: keptBlockers.length,
      warningsInline: keptWarnings.length,
      extraBlockers: blockers.length - keptBlockers.length,
      extraWarnings: warnings.length - keptWarnings.length,
      nitpicks: nitpicks.length,
      unplaced: unplaced.length,
    },
  };
}

/** Exported for tests: negative when `a` ranks above `b` (D4 WARNING order). */
export function compareRank(a: Comment, b: Comment): number {
  return (
    Number(a.ruleId === null) - Number(b.ruleId === null) ||
    LAYER_RANK[a.layer] - LAYER_RANK[b.layer] ||
    FIX_RANK[a.fixType] - FIX_RANK[b.fixType]
  );
}

function topRanked(comments: readonly Comment[], limit: number): Comment[] {
  return stableSort(comments, compareRank).slice(0, Math.max(0, limit));
}

/** Sorts a copy; equal items keep their input order (R5: same input, same review). */
function stableSort<T>(items: readonly T[], compare: (a: T, b: T) => number): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => compare(a.item, b.item) || a.index - b.index)
    .map(({ item }) => item);
}

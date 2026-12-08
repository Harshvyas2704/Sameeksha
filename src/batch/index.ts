import type { Config } from "../config/index.js";
import { log } from "../log/index.js";
import type { BatchPlan, FileContext } from "../types.js";
import { planBatches } from "./pack.js";

export { charsToTokens, estimateFileTokens } from "./estimate.js";
export { planBatches } from "./pack.js";
export { splitFileContext } from "./split.js";

/** planBatches plus a numbers-only log line. */
export function batchContexts(
  contexts: readonly FileContext[],
  limits: Pick<Config["limits"], "tokenBudget" | "maxBatches">,
): BatchPlan {
  const plan = planBatches(contexts, limits);
  log.info("batch.planned", {
    files: contexts.length,
    batches: plan.batches.length,
    tokens: plan.totalTokens,
    splitParts: plan.batches.flatMap((b) => b.files).filter((f) => f.part !== null).length,
    summaryOnly: plan.summaryOnly ? 1 : 0,
  });
  return plan;
}

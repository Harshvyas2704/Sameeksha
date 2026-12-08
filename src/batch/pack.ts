// D3 batching: pack file contexts into model requests. Pure and deterministic (R5).
import type { Config } from "../config/index.js";
import type { Batch, BatchFile, BatchPlan, FileContext } from "../types.js";
import { estimateFileTokens } from "./estimate.js";
import { splitFileContext } from "./split.js";

/** A set of batch files that must share a batch. */
interface Unit {
  files: BatchFile[];
  tokens: number;
  /** Diff position of the unit's first file, for stable ordering. */
  order: number;
}

/**
 * 1. Group linked changed files (one imports the other) so they share a batch, if the group fits.
 * 2. Split any file over the budget by hunks.
 * 3. Pack units first-fit, largest first (ties by diff order), and keep diff order inside a batch.
 * More than `maxBatches` batches → `summaryOnly`.
 */
export function planBatches(
  contexts: readonly FileContext[],
  limits: Pick<Config["limits"], "tokenBudget" | "maxBatches">,
): BatchPlan {
  const budget = limits.tokenBudget;
  const order = new Map(contexts.map((context, index) => [context.path, index]));
  const units: Unit[] = [];

  for (const group of linkGroups(contexts)) {
    const files = group.map((context) => ({
      context,
      part: null,
      tokens: estimateFileTokens(context),
    }));
    const tokens = sum(files);
    if (files.length > 1 && tokens <= budget) {
      units.push({ files, tokens, order: order.get(group[0]?.path ?? "") ?? 0 });
      continue;
    }
    // Alone (or a group too big to keep together): each file is its own unit, split if needed.
    for (const file of files) {
      const parts = splitFileContext(file.context, budget);
      parts.forEach((context, index) => {
        const tokens = estimateFileTokens(context);
        const part = parts.length > 1 ? { index: index + 1, count: parts.length } : null;
        units.push({
          files: [{ context, part, tokens }],
          tokens,
          // Parts of one file stay in order after sorting.
          order: (order.get(context.path) ?? 0) + index / parts.length,
        });
      });
    }
  }

  const batches: Batch[] = [];
  const sorted = [...units].sort((a, b) => b.tokens - a.tokens || a.order - b.order);
  for (const unit of sorted) {
    const target = batches.find((batch) => batch.tokens + unit.tokens <= budget);
    if (target) {
      target.files.push(...unit.files);
      target.tokens += unit.tokens;
    } else {
      batches.push({ files: [...unit.files], tokens: unit.tokens });
    }
  }
  for (const batch of batches) {
    batch.files.sort((a, b) => fileOrder(a, order) - fileOrder(b, order));
  }
  batches.sort((a, b) => fileOrder(a.files[0], order) - fileOrder(b.files[0], order));

  return {
    batches,
    totalTokens: batches.reduce((total, batch) => total + batch.tokens, 0),
    summaryOnly: batches.length > limits.maxBatches,
  };
}

/** Connected groups of files linked by imports (either direction), in diff order. */
function linkGroups(contexts: readonly FileContext[]): FileContext[][] {
  const byPath = new Map(contexts.map((context) => [context.path, context]));
  const parent = new Map(contexts.map((context) => [context.path, context.path]));
  const find = (path: string): string => {
    let root = path;
    while (parent.get(root) !== root) root = parent.get(root) ?? root;
    parent.set(path, root);
    return root;
  };
  for (const context of contexts) {
    for (const linked of context.linkedFiles) {
      if (!byPath.has(linked)) continue;
      const a = find(context.path);
      const b = find(linked);
      if (a !== b) parent.set(b, a);
    }
  }
  const groups = new Map<string, FileContext[]>();
  for (const context of contexts) {
    const root = find(context.path);
    groups.set(root, [...(groups.get(root) ?? []), context]);
  }
  return [...groups.values()];
}

function sum(files: readonly BatchFile[]): number {
  return files.reduce((total, file) => total + file.tokens, 0);
}

function fileOrder(file: BatchFile | undefined, order: ReadonlyMap<string, number>): number {
  if (!file) return 0;
  return (
    (order.get(file.context.path) ?? 0) + (file.part ? file.part.index / (file.part.count + 1) : 0)
  );
}

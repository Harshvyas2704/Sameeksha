// The whole review, from git refs to a report (SPEC §7). Plain data in and out, no GitHub
// calls (RULES A3), no AI SDK (A1): the provider comes in through `createProvider`.
import { batchContexts } from "../batch/index.js";
import type { Config } from "../config/index.js";
import { loadConfig } from "../config/index.js";
import {
  attachDiagnostics,
  attachLinks,
  attachSignatures,
  buildContexts,
  loadProject,
  TsMorphResolver,
} from "../context/index.js";
import { filterChangedFiles, findEnvFiles } from "../filter/index.js";
import { getChangedFiles } from "../git/diff.js";
import { resolveCommit } from "../git/show.js";
import { log } from "../log/index.js";
import { buildPrompt } from "../prompt/index.js";
import { ProviderError, skipReason } from "../providers/errors.js";
import { loadRules, selectRulesForChanges } from "../rules/index.js";
import type { Comment, ReviewProvider, ReviewReport } from "../types.js";
import { scanForInjection } from "./injection.js";
import { mapCommentLines } from "./lineMap.js";
import { emptyPipelineStats, refineComments, type PipelineStats } from "./pipeline.js";

export const PR_TOO_LARGE_SUMMARY = "PR too large for full review, consider splitting.";

export interface RunReviewOptions {
  repoDir: string;
  baseRef: string;
  headRef: string;
  /** Repo-relative config path, read from the base ref (S3). Default `.github/sameeksha.yml`. */
  configPath?: string;
  /** Builds the AI provider. May throw ProviderError("AI_NO_KEY"). */
  createProvider: (config: Config) => ReviewProvider;
}

/**
 * Runs a review. AI failures never throw (R1): they come back as status "skipped" or
 * "partial" with a reason. Invalid config or rules, bad refs and bugs do throw.
 */
export async function runReview(options: RunReviewOptions): Promise<ReviewReport> {
  const { repoDir, baseRef, headRef } = options;
  const baseSha = await resolveCommit(repoDir, baseRef);
  const headSha = await resolveCommit(repoDir, headRef);
  const checkedOut = await resolveCommit(repoDir, "HEAD").catch(() => "");

  // S3: config and rules come from the base ref.
  const config = await loadConfig({
    repoDir,
    baseRef: baseSha,
    ...(options.configPath ? { path: options.configPath } : {}),
  });
  const rules = await loadRules({ repoDir, baseRef: baseSha, path: config.rulesFile });

  const changedFiles = await getChangedFiles(repoDir, baseSha, headSha);
  const env = await findEnvFiles({ repoDir, baseRef: baseSha, headRef: headSha });
  const filtered = await filterChangedFiles({
    repoDir,
    baseRef: baseSha,
    files: changedFiles,
    config,
  });
  const reviewable = filtered.reviewable;

  const report: ReviewReport = {
    schemaVersion: 0,
    status: "reviewed",
    skipReason: null,
    skipCode: null,
    baseSha,
    headSha,
    summary: "",
    comments: [],
    notes: [],
    findings: env.findings,
    // D8: code-only, so it is reported even when the AI is skipped or fooled.
    injectionWarnings: scanForInjection(reviewable),
    stages: emptyPipelineStats(),
    skippedFiles: [...filtered.skipped, ...env.skipped],
    layers: [],
    stats: {
      changedFiles: changedFiles.length + env.skipped.length,
      reviewedFiles: reviewable.length,
      rulesSent: 0,
      batches: 0,
      batchesReviewed: 0,
      estimatedTokens: 0,
      droppedComments: 0,
      headCheckedOut: checkedOut === headSha,
    },
  };

  if (report.injectionWarnings.length > 0) {
    log.warn("review.injection", { lines: report.injectionWarnings.length }, "INJECTION_PHRASE");
  }

  if (reviewable.length === 0) {
    report.summary = "No reviewable changes.";
    return report;
  }

  const selection = await selectRulesForChanges({
    repoDir,
    headRef: headSha,
    files: reviewable,
    rules,
    config,
  });
  report.layers = selection.layers;
  report.stats.rulesSent = selection.rules.length;

  let provider: ReviewProvider;
  try {
    provider = options.createProvider(config);
  } catch (error) {
    if (error instanceof ProviderError) return skip(report, error);
    throw error;
  }

  const reviewProject = loadProject(repoDir);
  let contexts = await buildContexts({
    repoDir,
    headRef: headSha,
    files: reviewable,
    reviewProject,
  });
  contexts = attachSignatures({
    resolver: new TsMorphResolver(reviewProject),
    contexts,
    changedFiles,
  });
  contexts = attachDiagnostics(reviewProject, contexts);
  contexts = attachLinks(reviewProject, contexts);

  const plan = batchContexts(contexts, config.limits);
  report.stats.batches = plan.batches.length;
  report.stats.estimatedTokens = plan.totalTokens;
  if (plan.summaryOnly) {
    // D3. Phase 1 makes no AI call for an oversized PR: the summary says why.
    report.status = "skipped";
    report.skipCode = "PR_TOO_LARGE";
    report.skipReason = `${plan.batches.length} batches, the limit is ${config.limits.maxBatches}`;
    report.summary = PR_TOO_LARGE_SUMMARY;
    return report;
  }

  const summaries: string[] = [];
  const inline: Comment[] = [];
  const unplaced: Comment[] = [];
  let failure: ProviderError | null = null;
  for (const [index, batch] of plan.batches.entries()) {
    const prompt = buildPrompt({
      batch,
      batchIndex: index + 1,
      batchCount: plan.batches.length,
      rules: selection.rules,
      layers: selection.layers,
    });
    try {
      const review = await provider.review(prompt);
      const mapped = mapCommentLines(review.result.comments, reviewable);
      inline.push(...mapped.inline);
      unplaced.push(...mapped.notes);
      report.stats.droppedComments += review.droppedComments;
      report.stats.batchesReviewed++;
      if (review.result.summary) summaries.push(review.result.summary);
      log.info("review.batch", {
        batch: index + 1,
        inline: mapped.inline.length,
        notes: mapped.notes.length,
        corrected: mapped.stats.corrected,
        downgraded: mapped.stats.downgraded,
      });
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      // R1: keep what earlier batches found, stop calling a failing API.
      failure = error;
      break;
    }
  }

  // D4 stages run once over every batch's comments, also for a partial run.
  const refined = refineComments({
    inline,
    unplaced,
    rules: selection.rules,
    layers: selection.layers,
    files: reviewable,
    limits: config.limits,
  });
  report.stages = refined.stats;
  logStages(refined.stats);
  const order = new Map(reviewable.map((file, index) => [file.path, index]));
  report.comments = refined.comments.sort(byFileAndLine(order));
  report.notes = refined.notes;
  report.summary = summaries.join("\n\n");

  if (failure) {
    return skip(report, failure, report.stats.batchesReviewed > 0 ? "partial" : "skipped");
  }
  return report;
}

/** One log line per stage, numbers only (S1). */
function logStages(stats: PipelineStats): void {
  log.info("review.critic", stats.critic);
  log.info("review.dedupe", stats.dedupe);
  log.info("review.fix_rules", stats.fixRules);
  log.info("review.safety", stats.safety);
  log.info("review.caps", stats.caps);
}

function skip(
  report: ReviewReport,
  error: ProviderError,
  status: "skipped" | "partial" = "skipped",
): ReviewReport {
  log.warn("review.skipped", { batchesReviewed: report.stats.batchesReviewed }, error.code);
  report.status = status;
  report.skipCode = error.code;
  report.skipReason = skipReason(error.code);
  return report;
}

function byFileAndLine(order: ReadonlyMap<string, number>) {
  return (a: Comment, b: Comment): number =>
    (order.get(a.path) ?? Number.MAX_SAFE_INTEGER) -
      (order.get(b.path) ?? Number.MAX_SAFE_INTEGER) || a.line - b.line;
}

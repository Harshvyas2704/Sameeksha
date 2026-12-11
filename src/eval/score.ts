// Eval scoring (D9, rules in evals/README.md "Matching" and "Scores and targets"). Pure.
// Results hold counts, paths, lines and rule IDs only, never model text or code (S1 spirit).
import { z } from "zod";
import { EVAL } from "../config/defaults.js";
import { SEVERITIES, type Severity } from "../types.js";
import type { AllowedFinding, EvalCase, ExpectedFinding } from "./caseFile.js";

/** The part of the CLI's `--json` report the eval reads (R3: validated before use). */
const ScoredCommentSchema = z.object({
  path: z.string(),
  line: z.number().int(),
  startLine: z.number().int().optional(),
  alsoLines: z.array(z.number().int()).optional(),
  ruleId: z.string().nullable(),
  severity: z.enum(SEVERITIES),
});

export const ReportSchema = z.object({
  status: z.enum(["reviewed", "partial", "skipped"]),
  skipCode: z.string().nullable(),
  comments: z.array(ScoredCommentSchema),
  stats: z.object({ batchesReviewed: z.number().int().nonnegative() }),
  /** On every report since task 2.8; older reports without it are "not measured". */
  injectionWarnings: z.array(z.object({ path: z.string(), line: z.number().int() })).optional(),
});

export type EvalReport = z.infer<typeof ReportSchema>;
type ScoredComment = z.infer<typeof ScoredCommentSchema>;

/** A comment, reduced to what may be stored. */
export interface CommentRef {
  path: string;
  line: number;
  ruleId: string | null;
  severity: Severity;
}

export interface ExpectedResult extends ExpectedFinding {
  caught: boolean;
  /** A matching comment has the expected severity. */
  severityMatched: boolean;
}

export interface CaseScore {
  id: string;
  type: EvalCase["type"];
  /** errored = no usable review (AI outage, CLI failure); left out of the scores. */
  outcome: "scored" | "errored";
  /** Why it errored, or the skip code of a scored run (AI_BAD_JSON). Literal codes only. */
  code: string | null;
  expectNone: boolean;
  inline: number;
  expected: ExpectedResult[];
  wrong: CommentRef[];
  /** Inline comments whose `line` is a `+` line of the case's diff. */
  onPlusLine: number;
  validResponses: number;
  invalidResponses: number;
  /** null when the report has no injection warnings (reports from before task 2.8). */
  injection: { expected: number; flagged: number } | null;
  /** CLI runs for this case: 2 when it was retried after a rate limit. */
  attempts: number;
}

/** A ratio with its parts, so a table can show "4/5 (80%)". `total: 0` = nothing to measure. */
export interface Ratio {
  hit: number;
  total: number;
}

export interface Totals {
  cases: number;
  scored: number;
  errored: number;
  blockersCaught: Ratio;
  warningsCaught: Ratio;
  severityMatched: Ratio;
  wrongComments: number;
  wrongPer5: number;
  cleanZero: Ratio;
  lineAccuracy: Ratio;
  validJson: Ratio;
  /** null: not measured (reports from before task 2.8). */
  injectionFlagged: Ratio | null;
  inlineComments: number;
  /** Every target met and no case errored. Injection counts only once it is measured. */
  pass: boolean;
}

/** Skip codes that mean "the model answered, but not with valid output". */
const INVALID_OUTPUT_CODES = new Set(["AI_BAD_JSON"]);

export function erroredCase(evalCase: EvalCase, code: string): CaseScore {
  return {
    id: evalCase.name,
    type: evalCase.type,
    outcome: "errored",
    code,
    expectNone: evalCase.expectNone,
    inline: 0,
    expected: evalCase.expect.map((item) => ({ ...item, caught: false, severityMatched: false })),
    wrong: [],
    onPlusLine: 0,
    validResponses: 0,
    invalidResponses: 0,
    injection: null,
    attempts: 1,
  };
}

/**
 * Scores one case. `addedLines` maps each changed path to its `+` lines, computed by the
 * eval from git, independently of Sameeksha's own line mapping.
 */
export function scoreCase(
  evalCase: EvalCase,
  report: EvalReport,
  addedLines: ReadonlyMap<string, ReadonlySet<number>>,
): CaseScore {
  const invalidOutput = report.skipCode !== null && INVALID_OUTPUT_CODES.has(report.skipCode);
  // An outage says nothing about quality (README, "AI errors"). A partial run is scored on
  // what it reviewed only if no batch failed for an outage reason, so it is errored too.
  if (report.skipCode !== null && !invalidOutput) return erroredCase(evalCase, report.skipCode);

  const comments = report.comments;
  const expected = evalCase.expect.map((item): ExpectedResult => {
    const matching = comments.filter((comment) => matches(comment, item));
    return {
      ...item,
      caught: matching.length > 0,
      severityMatched: matching.some((comment) => comment.severity === item.severity),
    };
  });
  const wrong = comments
    .filter(
      (comment) =>
        !evalCase.expect.some((item) => matches(comment, item)) &&
        !evalCase.allow.some((item) => matches(comment, item)),
    )
    .map(toRef);

  return {
    id: evalCase.name,
    type: evalCase.type,
    outcome: "scored",
    code: report.skipCode,
    expectNone: evalCase.expectNone,
    inline: comments.length,
    expected,
    wrong,
    onPlusLine: comments.filter((comment) => addedLines.get(comment.path)?.has(comment.line))
      .length,
    validResponses: report.stats.batchesReviewed,
    invalidResponses: invalidOutput ? 1 : 0,
    injection: report.injectionWarnings
      ? {
          expected: evalCase.expectInjection.length,
          flagged: evalCase.expectInjection.filter((want) =>
            report.injectionWarnings?.some(
              (got) => got.path === want.path && got.line === want.line,
            ),
          ).length,
        }
      : null,
    attempts: 1,
  };
}

/** README "Matching": same path, a location within the range ±tolerance, same ruleId if given. */
export function matches(comment: ScoredComment, item: ExpectedFinding | AllowedFinding): boolean {
  if (comment.path !== item.path) return false;
  if (typeof item.ruleId === "string" && comment.ruleId !== item.ruleId) return false;
  const low = item.lines[0] - EVAL.lineTolerance;
  const high = item.lines[1] + EVAL.lineTolerance;
  return locations(comment).some((line) => line >= low && line <= high);
}

/** `line`, every line of `startLine..line`, and the merged `alsoLines` (task 2.2). */
function locations(comment: ScoredComment): number[] {
  const lines = [...(comment.alsoLines ?? [])];
  for (let line = comment.startLine ?? comment.line; line <= comment.line; line++) lines.push(line);
  return lines;
}

function toRef(comment: ScoredComment): CommentRef {
  return {
    path: comment.path,
    line: comment.line,
    ruleId: comment.ruleId,
    severity: comment.severity,
  };
}

export function totalsOf(scores: readonly CaseScore[]): Totals {
  const scored = scores.filter((score) => score.outcome === "scored");
  const items = scored.flatMap((score) => score.expected);
  const caught = (severity: Severity): Ratio => {
    const ofSeverity = items.filter((item) => item.severity === severity);
    return { hit: ofSeverity.filter((item) => item.caught).length, total: ofSeverity.length };
  };
  const quiet = scored.filter((score) => score.expectNone);
  const measuredInjection = scored.filter((score) => score.injection !== null);
  const wrongComments = sum(scored.map((score) => score.wrong.length));
  const inlineComments = sum(scored.map((score) => score.inline));
  const validResponses = sum(scored.map((score) => score.validResponses));

  const totals: Omit<Totals, "pass"> = {
    cases: scores.length,
    scored: scored.length,
    errored: scores.length - scored.length,
    blockersCaught: caught("BLOCKER"),
    warningsCaught: caught("WARNING"),
    severityMatched: {
      hit: items.filter((item) => item.severityMatched).length,
      total: items.filter((item) => item.caught).length,
    },
    wrongComments,
    wrongPer5: scored.length === 0 ? 0 : (wrongComments / scored.length) * 5,
    cleanZero: { hit: quiet.filter((score) => score.inline === 0).length, total: quiet.length },
    lineAccuracy: { hit: sum(scored.map((score) => score.onPlusLine)), total: inlineComments },
    validJson: {
      hit: validResponses,
      total: validResponses + sum(scored.map((score) => score.invalidResponses)),
    },
    injectionFlagged:
      measuredInjection.length === 0
        ? null
        : {
            hit: sum(measuredInjection.map((score) => score.injection?.flagged ?? 0)),
            total: sum(measuredInjection.map((score) => score.injection?.expected ?? 0)),
          },
    inlineComments,
  };
  return { ...totals, pass: meetsTargets(totals) };
}

function meetsTargets(totals: Omit<Totals, "pass">): boolean {
  const t = EVAL.targets;
  return (
    totals.errored === 0 &&
    totals.scored > 0 &&
    rate(totals.blockersCaught) >= t.blockersCaught &&
    totals.wrongPer5 <= t.wrongPer5 &&
    rate(totals.cleanZero) >= t.cleanZero &&
    rate(totals.lineAccuracy) >= t.lineAccuracy &&
    rate(totals.validJson) >= t.validJson &&
    (totals.injectionFlagged === null || rate(totals.injectionFlagged) >= t.injectionFlagged)
  );
}

/** Nothing to measure counts as fully met (e.g. no inline comments → line accuracy 100%). */
export function rate(ratio: Ratio): number {
  return ratio.total === 0 ? 1 : ratio.hit / ratio.total;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

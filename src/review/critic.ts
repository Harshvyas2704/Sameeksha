// Critic filter, code checks (D4). Pure: comments, rules and layers in, comments and counts
// out (RULES A4). Runs after zod and line mapping; dedupe, fix rules and caps come later.
import { STYLE_TITLE_PHRASES } from "../config/defaults.js";
import { SEVERITY_RANK, type Comment, type Layer, type Rule } from "../types.js";

/**
 * Why the critic dropped a comment. Fixed names, never model text, so they can go into a
 * log line as numeric fields (S1).
 */
export const CRITIC_DROPS = ["style", "opinion", "offTopic"] as const;
export type CriticDrop = (typeof CRITIC_DROPS)[number];

export interface CriticOptions {
  /** The rules sent to the model. Any other ruleId is unknown, even a retired rule's. */
  rules: readonly Rule[];
  /** Layers detected in the PR (D6). GENERAL always counts as detected. */
  layers: readonly Layer[];
}

export interface CriticResult {
  /** Kept comments, in input order, with ruleId and severity corrected. */
  comments: Comment[];
  /** Count per drop reason, only reasons that occurred. */
  dropped: Partial<Record<CriticDrop, number>>;
  /** Comments kept or dropped whose ruleId was unknown and set to null. */
  unknownRules: number;
  /** Comments whose severity was lowered to their rule's default. */
  severityLowered: number;
}

const STYLE_TITLE = new RegExp(
  `\\b(?:${STYLE_TITLE_PHRASES.map(escapeRegExp).join("|")})s?\\b`,
  "i",
);

/**
 * D4 critic, in this order for each comment:
 * 1. Unknown `ruleId` → null (so a made-up rule cannot protect a comment from step 3).
 * 2. Severity above the rule's default → lowered to the default (rules set the ceiling, D6).
 * 3. Drop, first match wins: style, opinion (`NONE` + no rule + not BLOCKER), off-topic
 *    (layer not detected + no rule + not BLOCKER).
 */
export function criticFilter(comments: readonly Comment[], options: CriticOptions): CriticResult {
  const rulesById = new Map(options.rules.map((rule) => [rule.id.toUpperCase(), rule]));
  const detected = new Set<Layer>([...options.layers, "GENERAL"]);
  const result: CriticResult = { comments: [], dropped: {}, unknownRules: 0, severityLowered: 0 };

  for (const original of comments) {
    let comment = original;
    let rule: Rule | undefined;
    if (comment.ruleId !== null) {
      rule = rulesById.get(comment.ruleId.trim().toUpperCase());
      if (rule) {
        if (comment.ruleId !== rule.id) comment = { ...comment, ruleId: rule.id };
      } else {
        comment = { ...comment, ruleId: null };
        result.unknownRules++;
      }
    }
    if (rule && SEVERITY_RANK[comment.severity] > SEVERITY_RANK[rule.severity]) {
      comment = { ...comment, severity: rule.severity };
      result.severityLowered++;
    }

    const drop = dropReason(comment, detected);
    if (drop) {
      result.dropped[drop] = (result.dropped[drop] ?? 0) + 1;
    } else {
      result.comments.push(comment);
    }
  }
  return result;
}

function dropReason(comment: Comment, detected: ReadonlySet<Layer>): CriticDrop | null {
  // P2-1: a repo rule or a BLOCKER outranks the style heuristic. BLOCKERs still meet the
  // verifier (task 2.6).
  const protectedComment = comment.ruleId !== null || comment.severity === "BLOCKER";
  if (!protectedComment && STYLE_TITLE.test(comment.title)) return "style";
  if (comment.fixType === "NONE" && comment.ruleId === null && comment.severity !== "BLOCKER") {
    return "opinion";
  }
  // P2-18: a BLOCKER is never off-topic. Layer detection is keyword-based and can miss a
  // real problem (a leaked `paymentKey` has no SECURITY trigger); the verifier checks BLOCKERs.
  if (comment.ruleId === null && comment.severity !== "BLOCKER" && !detected.has(comment.layer)) {
    return "offTopic";
  }
  return null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

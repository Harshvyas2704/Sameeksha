// Dedupe and merge (D4). Pure: comments in, fewer comments out (RULES A4).
import { SEVERITY_RANK, type Comment } from "../types.js";

export interface DedupeResult {
  /** Kept comments, in input order. */
  comments: Comment[];
  /** Comments removed because another comment had the same `(path, line)`. */
  sameLine: number;
  /** Comments folded into another comment for the same rule in the same file. */
  mergedRule: number;
}

/**
 * D4, two passes:
 * 1. Same `(path, line)`: keep the highest severity. Ties: a rule-backed comment, then the
 *    first one.
 * 2. Same non-null `ruleId` more than once in one file: keep one comment (highest severity,
 *    then lowest line) and list the other lines in `alsoLines`.
 */
export function dedupeComments(comments: readonly Comment[]): DedupeResult {
  const byLine = pickBest(
    comments,
    (comment) => `${comment.path}\0${comment.line}`,
    outranksOnLine,
  );
  const sameLine = comments.length - byLine.length;

  const groups = new Map<string, Comment[]>();
  for (const comment of byLine) {
    if (comment.ruleId === null) continue;
    const key = `${comment.path}\0${comment.ruleId}`;
    groups.set(key, [...(groups.get(key) ?? []), comment]);
  }

  const replaced = new Map<Comment, Comment | null>();
  let mergedRule = 0;
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const keeper = group.reduce((best, next) => (outranksInRule(next, best) ? next : best));
    const alsoLines = group
      .filter((comment) => comment !== keeper)
      .map((comment) => comment.line)
      .sort((a, b) => a - b);
    for (const comment of group) replaced.set(comment, null);
    replaced.set(keeper, { ...keeper, alsoLines });
    mergedRule += group.length - 1;
  }

  const kept: Comment[] = [];
  for (const comment of byLine) {
    const swap = replaced.get(comment);
    if (swap === undefined) kept.push(comment);
    else if (swap !== null) kept.push(swap);
  }
  return { comments: kept, sameLine, mergedRule };
}

/** Keeps one comment per key, at the position of the first comment with that key. */
function pickBest(
  comments: readonly Comment[],
  key: (comment: Comment) => string,
  outranks: (a: Comment, b: Comment) => boolean,
): Comment[] {
  const slots = new Map<string, number>();
  const kept: Comment[] = [];
  for (const comment of comments) {
    const slot = slots.get(key(comment));
    if (slot === undefined) {
      slots.set(key(comment), kept.length);
      kept.push(comment);
    } else if (outranks(comment, kept[slot]!)) {
      kept[slot] = comment;
    }
  }
  return kept;
}

function outranksOnLine(a: Comment, b: Comment): boolean {
  const bySeverity = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
  if (bySeverity !== 0) return bySeverity > 0;
  return a.ruleId !== null && b.ruleId === null;
}

function outranksInRule(a: Comment, b: Comment): boolean {
  const bySeverity = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
  if (bySeverity !== 0) return bySeverity > 0;
  return a.line < b.line;
}

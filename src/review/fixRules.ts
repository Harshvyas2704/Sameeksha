// Fix-type rules (D4). Pure: comments and the PR's changed files in, comments out (RULES A4).
// Only COMMIT fixes change; GUIDE and NONE pass through untouched.
import type { ChangedFile, Comment } from "../types.js";
import { downgradeToGuide, filesByPath, fixStart, replacedText } from "./fixes.js";

/** Why a COMMIT fix became GUIDE. Fixed names, safe to log as numeric fields (S1). */
export const FIX_RULE_DOWNGRADES = ["badRange", "securityBlocker", "outsideLines"] as const;
export type FixRuleDowngrade = (typeof FIX_RULE_DOWNGRADES)[number];

export interface FixRulesResult {
  /** Same comments, same order; some COMMIT fixes are now GUIDE. */
  comments: Comment[];
  /** Count per reason, only reasons that occurred. */
  downgraded: Partial<Record<FixRuleDowngrade, number>>;
}

/**
 * D4 fix rules for each COMMIT fix, first match wins:
 * 1. badRange: `startLine..line` is not a run of `+` lines in one hunk.
 * 2. securityBlocker: SECURITY BLOCKERs are GUIDE by default, so a person reads the fix.
 * 3. outsideLines: the fix needs changes outside its lines. Detected by code: it adds an
 *    `import`/`export … from` statement (those belong at the top of the file), or its
 *    brackets do not balance the same way as the lines it replaces (P2-6).
 */
export function applyFixRules(
  comments: readonly Comment[],
  files: readonly ChangedFile[],
): FixRulesResult {
  const byPath = filesByPath(files);
  const result: FixRulesResult = { comments: [], downgraded: {} };
  for (const comment of comments) {
    const reason = comment.fixType === "COMMIT" ? downgradeReason(comment, byPath) : null;
    if (reason === null) {
      result.comments.push(comment);
      continue;
    }
    result.downgraded[reason] = (result.downgraded[reason] ?? 0) + 1;
    result.comments.push(downgradeToGuide(comment, guideStep(reason, comment)));
  }
  return result;
}

function downgradeReason(
  comment: Comment,
  byPath: ReadonlyMap<string, ChangedFile>,
): FixRuleDowngrade | null {
  const replaced = replacedText(comment, byPath.get(comment.path));
  if (replaced === null) return "badRange";
  if (comment.layer === "SECURITY" && comment.severity === "BLOCKER") return "securityBlocker";
  const fixCode = comment.fixCode ?? "";
  if (countImportStatements(fixCode) > countImportStatements(replaced)) return "outsideLines";
  if (!sameBalance(bracketBalance(fixCode), bracketBalance(replaced))) return "outsideLines";
  return null;
}

function guideStep(reason: FixRuleDowngrade, comment: Comment): string {
  const lines = `lines ${fixStart(comment)} to ${comment.line}`;
  switch (reason) {
    case "badRange":
      return `Replace ${lines} with the example code below, adjusting it as needed.`;
    case "securityBlocker":
      return "Apply the example code below by hand and check it carefully: security fixes are not offered as 1-click suggestions.";
    case "outsideLines":
      return `Apply the example code below to ${lines}, and make the related changes outside these lines (for example an import at the top of the file).`;
  }
}

const IMPORT_STATEMENT = /^[ \t]*(?:import[\s{*"']|export\b[^\n;]*\bfrom\s*["'])/gm;

function countImportStatements(code: string): number {
  return code.match(IMPORT_STATEMENT)?.length ?? 0;
}

type Balance = readonly [paren: number, square: number, curly: number];

/**
 * Net open minus close per bracket kind, ignoring string literals and `//` comments.
 * A heuristic: template literals with `${}` or regexes with brackets can fool it, and then
 * the fix is downgraded, which is the safe direction.
 */
function bracketBalance(code: string): Balance {
  const stripped = code
    .split("\n")
    .map((line) => line.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""').replace(/\/\/.*$/, ""))
    .join("\n");
  let paren = 0;
  let square = 0;
  let curly = 0;
  for (const char of stripped) {
    if (char === "(") paren++;
    else if (char === ")") paren--;
    else if (char === "[") square++;
    else if (char === "]") square--;
    else if (char === "{") curly++;
    else if (char === "}") curly--;
  }
  return [paren, square, curly];
}

function sameBalance(a: Balance, b: Balance): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

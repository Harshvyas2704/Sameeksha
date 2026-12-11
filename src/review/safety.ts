// COMMIT safety check (S10, D8). Pure: comments and the PR's changed files in, comments out.
// If the model is fooled, a 1-click suggestion must not be able to slip in a network call,
// dynamic code or a new dependency: such fixes become GUIDE, so a person reads them first.
import { COMMIT_SAFETY } from "../config/defaults.js";
import type { ChangedFile, Comment } from "../types.js";
import { downgradeToGuide, filesByPath, replacedText } from "./fixes.js";

/** Why S10 downgraded a fix. Fixed names, safe to log as numeric fields (S1). */
export const SAFETY_DOWNGRADES = ["url", "network", "dynamicCode", "import", "tooLong"] as const;
export type SafetyDowngrade = (typeof SAFETY_DOWNGRADES)[number];

export interface SafetyResult {
  /** Same comments, same order; unsafe COMMIT fixes are now GUIDE. */
  comments: Comment[];
  /** Count per reason, only reasons that occurred. */
  downgraded: Partial<Record<SafetyDowngrade, number>>;
}

const URL_PATTERN = /\b(?:https?|wss?|ftp):\/\/[^\s"'`)<>]+/gi;
/** D8 lists fetch, axios and XMLHttpRequest; WebSocket and sendBeacon also send data out (P2-7). */
const NETWORK = /\b(?:fetch|axios|XMLHttpRequest|WebSocket|sendBeacon)\b/g;
const DYNAMIC_CODE = /\beval\s*\(|\bFunction\s*\(/g;
const IMPORT = /^[ \t]*import\b|\bimport\s*\(|\brequire\s*\(/gm;

const REASON_TEXT: Readonly<Record<SafetyDowngrade, string>> = {
  url: "adds a URL",
  network: "adds a network call",
  dynamicCode: "adds eval or Function",
  import: "adds an import",
  tooLong: `is longer than ${COMMIT_SAFETY.maxFixLines} lines`,
};

/**
 * S10, run on every COMMIT fix. "Adds" means the fix has more of it than the lines it
 * replaces, so fixing a typo on a line that already calls `fetch` stays a COMMIT. When the
 * replaced lines cannot be found, they count as empty: everything in the fix is "added".
 * First match wins, in the order of SAFETY_DOWNGRADES.
 */
export function checkCommitSafety(
  comments: readonly Comment[],
  files: readonly ChangedFile[],
): SafetyResult {
  const byPath = filesByPath(files);
  const result: SafetyResult = { comments: [], downgraded: {} };
  for (const comment of comments) {
    const reason =
      comment.fixType === "COMMIT"
        ? unsafeReason(comment.fixCode ?? "", replacedText(comment, byPath.get(comment.path)) ?? "")
        : null;
    if (reason === null) {
      result.comments.push(comment);
      continue;
    }
    result.downgraded[reason] = (result.downgraded[reason] ?? 0) + 1;
    result.comments.push(
      downgradeToGuide(
        comment,
        `Apply the example code below by hand after checking it: it was not offered as a 1-click suggestion because it ${REASON_TEXT[reason]}.`,
      ),
    );
  }
  return result;
}

/** Exported for tests: the first S10 problem in `fixCode`, compared with `replaced`. */
export function unsafeReason(fixCode: string, replaced: string): SafetyDowngrade | null {
  if (addsUrl(fixCode, replaced)) return "url";
  if (count(NETWORK, fixCode) > count(NETWORK, replaced)) return "network";
  if (count(DYNAMIC_CODE, fixCode) > count(DYNAMIC_CODE, replaced)) return "dynamicCode";
  if (count(IMPORT, fixCode) > count(IMPORT, replaced)) return "import";
  if (lineCount(fixCode) > COMMIT_SAFETY.maxFixLines) return "tooLong";
  return null;
}

/** Any URL in the fix that is not already in the replaced lines, compared case-insensitively. */
function addsUrl(fixCode: string, replaced: string): boolean {
  const existing = new Set((replaced.match(URL_PATTERN) ?? []).map((url) => url.toLowerCase()));
  return (fixCode.match(URL_PATTERN) ?? []).some((url) => !existing.has(url.toLowerCase()));
}

function count(pattern: RegExp, code: string): number {
  return code.match(pattern)?.length ?? 0;
}

function lineCount(code: string): number {
  const trimmed = code.replace(/\n+$/, "");
  return trimmed === "" ? 0 : trimmed.split("\n").length;
}

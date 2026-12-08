// D3 line mapping: every inline comment must sit on a `+` line whose text matches `quote`.
// Pure: takes the model's comments and the PR's changed files, returns where each comment goes.
import type { ChangedFile, Comment, Hunk } from "../types.js";

export interface LineMapResult {
  /** Comments on verified `+` lines (line possibly corrected). */
  inline: Comment[];
  /** D3: the quote was not found, so these go into the summary as general notes. */
  notes: Comment[];
  /** Counts for logs. */
  stats: { exact: number; corrected: number; downgraded: number; unplaced: number };
}

/**
 * For each comment:
 * 1. The path must be a reviewed file, else it becomes a note.
 * 2. `line` must be a `+` line whose trimmed text equals the trimmed `quote`.
 * 3. Otherwise the file's `+` lines are searched for the quote; the match closest to `line`
 *    wins and `line` (and `startLine`, by the same shift) is corrected.
 * 4. Not found: the comment becomes a note.
 * 5. Multi-line: `startLine` and `line` must both be `+` lines in one hunk, with every line
 *    between them a `+` line. Otherwise a COMMIT fix becomes GUIDE and `startLine` is dropped.
 */
export function mapCommentLines(
  comments: readonly Comment[],
  files: readonly ChangedFile[],
): LineMapResult {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const result: LineMapResult = {
    inline: [],
    notes: [],
    stats: { exact: 0, corrected: 0, downgraded: 0, unplaced: 0 },
  };

  for (const comment of comments) {
    const file = byPath.get(comment.path);
    const addedText = file ? addedTextByLine(file) : null;
    const line = addedText ? placeLine(comment, addedText) : null;
    if (!file || !addedText || line === null) {
      result.notes.push(comment);
      result.stats.unplaced++;
      continue;
    }
    if (line === comment.line) result.stats.exact++;
    else result.stats.corrected++;

    const shifted = shiftTo(comment, line);
    const checked = checkRange(shifted, file);
    if (checked !== shifted) result.stats.downgraded++;
    result.inline.push(checked);
  }
  return result;
}

/** The model sometimes copies the label too: "L41 + foo()" or "+ foo()". */
export function normalizeQuote(quote: string): string {
  return quote
    .replace(/^\s*L\d+\s+[+ ]\s?/, "")
    .replace(/^\s*\+\s/, "")
    .trim();
}

function addedTextByLine(file: ChangedFile): Map<number, string> {
  const map = new Map<number, string>();
  for (const hunk of file.hunks)
    for (const added of hunk.added) map.set(added.line, added.text.trim());
  return map;
}

/** The verified line for a comment, or null if its quote is on no `+` line. */
function placeLine(comment: Comment, addedText: ReadonlyMap<number, string>): number | null {
  const quote = normalizeQuote(comment.quote);
  if (quote === "") return null;
  if (addedText.get(comment.line) === quote) return comment.line;

  let best: number | null = null;
  for (const [line, text] of addedText) {
    if (text !== quote) continue;
    if (best === null || Math.abs(line - comment.line) < Math.abs(best - comment.line)) best = line;
  }
  return best;
}

function shiftTo(comment: Comment, line: number): Comment {
  if (line === comment.line) return comment;
  const delta = line - comment.line;
  return comment.startLine === undefined
    ? { ...comment, line }
    : { ...comment, line, startLine: comment.startLine + delta };
}

/** D3 multi-line check. Returns the same object when nothing changes. */
function checkRange(comment: Comment, file: ChangedFile): Comment {
  const start = comment.startLine;
  if (start === undefined) return comment;
  if (start === comment.line) return withoutStartLine(comment);
  if (file.hunks.some((hunk) => isAddedRange(hunk, start, comment.line))) return comment;

  const rest = withoutStartLine(comment);
  if (comment.fixType !== "COMMIT") return rest;
  // D4: a COMMIT fix whose range fails validation becomes GUIDE. The model's code stays as an example.
  return {
    ...rest,
    fixType: "GUIDE",
    fixSteps: comment.fixSteps?.length
      ? comment.fixSteps
      : [
          `Replace lines ${start} to ${comment.line} with the example code below, adjusting it as needed.`,
        ],
  };
}

function withoutStartLine(comment: Comment): Comment {
  const copy = { ...comment };
  delete copy.startLine;
  return copy;
}

/** Every line from `start` to `end` is a `+` line of this hunk. */
function isAddedRange(hunk: Hunk, start: number, end: number): boolean {
  const lines = new Set(hunk.added.map((added) => added.line));
  for (let line = start; line <= end; line++) if (!lines.has(line)) return false;
  return true;
}

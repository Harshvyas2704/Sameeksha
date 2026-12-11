// Helpers shared by the fix stages (fix rules, COMMIT safety). Pure.
import type { ChangedFile, Comment } from "../types.js";

/** First line a COMMIT fix replaces (D4: `fixCode` replaces exactly `startLine..line`). */
export function fixStart(comment: Comment): number {
  return comment.startLine ?? comment.line;
}

/**
 * The `+` lines a COMMIT fix replaces, joined with newlines, or null when any of them is
 * not a `+` line of one hunk of the file (D3: a suggestion may only touch added lines).
 */
export function replacedText(comment: Comment, file: ChangedFile | undefined): string | null {
  if (!file) return null;
  const start = fixStart(comment);
  for (const hunk of file.hunks) {
    const byLine = new Map(hunk.added.map((added) => [added.line, added.text]));
    const lines: string[] = [];
    for (let line = start; line <= comment.line; line++) {
      const text = byLine.get(line);
      if (text === undefined) break;
      lines.push(text);
    }
    if (lines.length === comment.line - start + 1) return lines.join("\n");
  }
  return null;
}

/**
 * D4: turn a COMMIT fix into GUIDE. The model's code stays as a non-committable example.
 * The model's own steps are kept; if it gave none, `step` (Sameeksha's text) is used, since
 * a GUIDE needs at least one step.
 */
export function downgradeToGuide(comment: Comment, step: string): Comment {
  const copy: Comment = { ...comment, fixType: "GUIDE" };
  if (!copy.fixSteps?.length) copy.fixSteps = [step];
  return copy;
}

export function filesByPath(files: readonly ChangedFile[]): Map<string, ChangedFile> {
  return new Map(files.map((file) => [file.path, file]));
}

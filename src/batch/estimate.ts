// D3: token estimate = characters ÷ 4, over the text the prompt shows for a file.
import { BATCH_ESTIMATE } from "../config/defaults.js";
import { formatDiagnostic, labelLine } from "../context/format.js";
import type { ContextLine, FileContext } from "../types.js";

export function charsToTokens(chars: number): number {
  return Math.ceil(chars / BATCH_ESTIMATE.charsPerToken);
}

/** Characters of labeled lines, one newline each. */
export function linesChars(lines: readonly ContextLine[]): number {
  return lines.reduce((sum, line) => sum + labelLine(line).length + 1, 0);
}

/**
 * Characters a file needs besides its snippets: header, imports, signatures, diagnostics.
 * Every part of a split file carries these.
 */
export function overheadChars(context: FileContext): number {
  return (
    BATCH_ESTIMATE.fileHeaderChars +
    context.path.length +
    linesChars(context.imports) +
    context.signatures.reduce((sum, s) => sum + s.file.length + s.text.length + 2, 0) +
    context.diagnostics.reduce((sum, d) => sum + formatDiagnostic(d).length + 1, 0)
  );
}

/** Characters of the removed lines (`    - text`), which snippets do not show. */
export function removedChars(context: FileContext): number {
  return context.hunks.reduce(
    (sum, hunkContext) =>
      sum + hunkContext.hunk.removed.reduce((lineSum, line) => lineSum + line.text.length + 7, 0),
    0,
  );
}

export function estimateFileTokens(context: FileContext): number {
  const snippetChars = context.snippets.reduce(
    (sum, snippet) => sum + linesChars(snippet.lines),
    0,
  );
  return charsToTokens(overheadChars(context) + snippetChars + removedChars(context));
}

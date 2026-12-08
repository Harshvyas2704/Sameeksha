// D3: a single file over the budget is split by hunks. Pure.
import type { FileContext, HunkContext, Snippet } from "../types.js";
import { charsToTokens, estimateFileTokens, linesChars, overheadChars } from "./estimate.js";

/**
 * Splits a file into parts that each fit `tokenBudget`. The units are the file's snippets
 * (one or more hunks each). A snippet too big on its own is cut into runs of lines. Every
 * part keeps the imports and signatures; hunks and diagnostics go to the part that shows
 * their line. A file that already fits comes back as one part.
 */
export function splitFileContext(context: FileContext, tokenBudget: number): FileContext[] {
  if (estimateFileTokens(context) <= tokenBudget) return [context];

  const overhead = overheadChars(context);
  // Keep at least half the budget for code, even if imports + signatures are huge.
  const capacity = Math.max(tokenBudget - charsToTokens(overhead), Math.floor(tokenBudget / 2));

  const pieces = context.snippets.flatMap((snippet) => cutSnippet(snippet, capacity));
  const groups: Snippet[][] = [];
  let current: Snippet[] = [];
  let currentTokens = 0;
  for (const piece of pieces) {
    const tokens = charsToTokens(linesChars(piece.lines));
    if (current.length > 0 && currentTokens + tokens > capacity) {
      groups.push(current);
      current = [];
      currentTokens = 0;
    }
    current.push(piece);
    currentTokens += tokens;
  }
  if (current.length > 0) groups.push(current);

  return groups.map((snippets) => {
    const shows = (line: number): boolean =>
      snippets.some((snippet) => line >= snippet.startLine && line <= snippet.endLine);
    return {
      ...context,
      fullFile: false,
      snippets,
      hunks: context.hunks.filter((hunkContext) => shows(anchorLine(hunkContext))),
      diagnostics: context.diagnostics.filter((diagnostic) => shows(diagnostic.line)),
    };
  });
}

/** Cuts a snippet into runs of whole lines of at most `capacity` tokens (at least one line). */
function cutSnippet(snippet: Snippet, capacity: number): Snippet[] {
  if (charsToTokens(linesChars(snippet.lines)) <= capacity) return [snippet];
  const runs: Snippet[] = [];
  let lines: Snippet["lines"] = [];
  let tokens = 0;
  for (const line of snippet.lines) {
    const lineTokens = charsToTokens(linesChars([line]));
    if (lines.length > 0 && tokens + lineTokens > capacity) {
      runs.push(toSnippet(lines));
      lines = [];
      tokens = 0;
    }
    lines.push(line);
    tokens += lineTokens;
  }
  if (lines.length > 0) runs.push(toSnippet(lines));
  return runs;
}

function toSnippet(lines: Snippet["lines"]): Snippet {
  return { startLine: lines[0]?.line ?? 0, endLine: lines.at(-1)?.line ?? 0, lines };
}

/** The line that decides which part a hunk belongs to: its first `+` line, or its anchor. */
function anchorLine(hunkContext: HunkContext): number {
  return hunkContext.hunk.added[0]?.line ?? Math.max(1, hunkContext.hunk.newStart);
}

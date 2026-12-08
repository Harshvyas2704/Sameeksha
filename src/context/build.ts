// Builds the context for one changed file (D3). Pure: the caller supplies the file text
// at head and, for TS/JS, the matching ts-morph SourceFile.
import type { SourceFile } from "ts-morph";
import { CONTEXT_LIMITS } from "../config/defaults.js";
import type { ChangedFile, ContextLine, FileContext, HunkContext, Snippet } from "../types.js";
import { findEnclosingBlock, findImportSpans, type LineSpan } from "./blocks.js";

/**
 * D3, smallest first: labeled diff lines per hunk, the enclosing block (or ±30 lines),
 * the import section, or the whole file when it is under 300 lines. A whole file already
 * holds the blocks and imports, so they are not repeated.
 * `sourceFile` is null for non-TS/JS files: they get windows and no import section.
 */
export function buildFileContext(
  file: ChangedFile,
  text: string,
  sourceFile: SourceFile | null,
): FileContext {
  const fileLines = splitLines(text);
  const lineCount = fileLines.length;
  const toContextLine = (line: number): ContextLine => ({
    line,
    text: fileLines[line - 1] ?? "",
    added: file.addedLines.has(line),
  });
  const linesOf = (span: LineSpan): ContextLine[] =>
    range(span.startLine, span.endLine).map(toContextLine);

  const hunks = file.hunks.map((hunk) => hunkContext(hunk, lineCount, sourceFile));

  if (lineCount < CONTEXT_LIMITS.fullFileMaxLines) {
    const whole = { startLine: 1, endLine: lineCount };
    return {
      path: file.path,
      status: file.status,
      lineCount,
      fullFile: true,
      hunks,
      imports: [],
      snippets: lineCount === 0 ? [] : [{ ...whole, lines: linesOf(whole) }],
      astMatchesHead: sourceFile !== null,
      signatures: [],
      diagnostics: [],
      linkedFiles: [],
    };
  }

  const snippets: Snippet[] = mergeSpans(hunks).map((span) => ({ ...span, lines: linesOf(span) }));
  const importLines = sourceFile
    ? mergeSpans(findImportSpans(sourceFile))
        .flatMap(linesOf)
        // Skip import lines a snippet already shows.
        .filter((line) => !snippets.some((s) => line.line >= s.startLine && line.line <= s.endLine))
    : [];

  return {
    path: file.path,
    status: file.status,
    lineCount,
    fullFile: false,
    hunks,
    imports: importLines,
    snippets,
    astMatchesHead: sourceFile !== null,
    signatures: [],
    diagnostics: [],
    linkedFiles: [],
  };
}

function hunkContext(
  hunk: ChangedFile["hunks"][number],
  lineCount: number,
  sourceFile: SourceFile | null,
): HunkContext {
  const span = changedSpan(hunk, lineCount);
  const block = sourceFile
    ? findEnclosingBlock(sourceFile, span, CONTEXT_LIMITS.enclosingBlockMaxLines)
    : null;
  if (block) {
    return {
      hunk,
      kind: "block",
      blockName: block.name,
      startLine: block.startLine,
      endLine: block.endLine,
    };
  }
  const window = CONTEXT_LIMITS.windowLines;
  return {
    hunk,
    kind: "window",
    blockName: null,
    startLine: Math.max(1, span.startLine - window),
    endLine: Math.min(lineCount, span.endLine + window),
  };
}

/**
 * New-file lines a hunk covers. A pure deletion has no `+` lines: `-U0` gives the line
 * before the removed code as `newStart`, so that line (at least line 1) is the anchor.
 */
function changedSpan(hunk: ChangedFile["hunks"][number], lineCount: number): LineSpan {
  if (hunk.added.length > 0) {
    return { startLine: hunk.newStart, endLine: hunk.newStart + hunk.newLines - 1 };
  }
  const anchor = Math.min(Math.max(1, hunk.newStart), Math.max(1, lineCount));
  return { startLine: anchor, endLine: anchor };
}

/** Sorts spans and merges the ones that overlap or touch. */
function mergeSpans(spans: readonly LineSpan[]): LineSpan[] {
  const sorted = [...spans]
    .map((span) => ({ startLine: span.startLine, endLine: span.endLine }))
    .sort((a, b) => a.startLine - b.startLine);
  const merged: LineSpan[] = [];
  for (const span of sorted) {
    const last = merged.at(-1);
    if (last && span.startLine <= last.endLine + 1) {
      last.endLine = Math.max(last.endLine, span.endLine);
    } else {
      merged.push(span);
    }
  }
  return merged;
}

/** Lines of the file. A final newline does not add an empty last line. */
function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

function range(start: number, end: number): number[] {
  return Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i);
}

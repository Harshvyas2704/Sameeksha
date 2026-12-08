import type { ContextLine, FileContext, HunkContext, Snippet } from "../../src/types.js";

/** Lines of `width` characters: L<n> labels add a few chars each. */
export function lines(start: number, count: number, width = 60, added = false): ContextLine[] {
  return Array.from({ length: count }, (_, i) => ({
    line: start + i,
    text: "x".repeat(width),
    added,
  }));
}

export function snippet(start: number, count: number, width = 60): Snippet {
  const body = lines(start, count, width);
  // Mark the middle line as the change.
  const middle = body[Math.floor(count / 2)];
  if (middle) middle.added = true;
  return { startLine: start, endLine: start + count - 1, lines: body };
}

function hunkFor(s: Snippet): HunkContext {
  const changed = s.lines.find((l) => l.added) ?? s.lines[0];
  const line = changed?.line ?? s.startLine;
  return {
    hunk: {
      oldStart: line,
      oldLines: 0,
      newStart: line,
      newLines: 1,
      added: [{ line, text: changed?.text ?? "" }],
      removed: [],
    },
    kind: "window",
    blockName: null,
    startLine: s.startLine,
    endLine: s.endLine,
  };
}

/** A context made of the given snippets, one hunk per snippet. */
export function fileContext(
  path: string,
  snippets: Snippet[],
  overrides: Partial<FileContext> = {},
): FileContext {
  return {
    path,
    status: "modified",
    lineCount: Math.max(0, ...snippets.map((s) => s.endLine)),
    fullFile: false,
    hunks: snippets.map(hunkFor),
    imports: [],
    snippets,
    astMatchesHead: true,
    signatures: [],
    diagnostics: [],
    linkedFiles: [],
    ...overrides,
  };
}

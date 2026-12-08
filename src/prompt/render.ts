// Renders one batch file for the user message. Pure.
import { formatDiagnostic, labelLine } from "../context/format.js";
import type { BatchFile, HunkContext, Snippet } from "../types.js";

/** Everything rendered from a file comes from the PR, so all of it goes inside the boundary. */
export function renderBatchFile(file: BatchFile, nonce: string): string {
  const { context, part } = file;
  // JSON quoting: a path with quotes, ">>" or a newline cannot end the boundary line.
  const attributes = [
    `file=${JSON.stringify(context.path)}`,
    `status=${context.status}`,
    part ? `part=${part.index}/${part.count}` : null,
  ]
    .filter((attribute) => attribute !== null)
    .join(" ");

  const sections: string[] = [];
  for (const snippet of context.snippets) {
    const heading = context.fullFile
      ? "### Whole file"
      : `### Lines ${snippet.startLine}-${snippet.endLine}${blockNames(context.hunks, snippet)}`;
    sections.push([heading, ...renderSnippet(snippet, context.hunks)].join("\n"));
  }
  if (context.imports.length > 0) {
    sections.push(["### Imports", ...context.imports.map(labelLine)].join("\n"));
  }
  if (context.signatures.length > 0) {
    sections.push(
      [
        "### Called functions (signatures only, not changed in this PR)",
        ...context.signatures.map((signature) => `${signature.file}: ${signature.text}`),
      ].join("\n"),
    );
  }
  if (context.diagnostics.length > 0) {
    sections.push(["### Type errors", ...context.diagnostics.map(formatDiagnostic)].join("\n"));
  }

  return [`<<CODE_${nonce} ${attributes}>>`, sections.join("\n\n"), `<<END_CODE_${nonce}>>`].join(
    "\n",
  );
}

/** Text of everything renderBatchFile will put inside the boundary, for the nonce check. */
export function untrustedText(file: BatchFile): string[] {
  const { context } = file;
  return [
    context.path,
    ...context.snippets.flatMap((snippet) => snippet.lines.map((line) => line.text)),
    ...context.hunks.flatMap((hunkContext) => hunkContext.hunk.removed.map((line) => line.text)),
    ...context.hunks.map((hunkContext) => hunkContext.blockName ?? ""),
    ...context.imports.map((line) => line.text),
    ...context.signatures.flatMap((signature) => [signature.file, signature.text]),
    ...context.diagnostics.map((diagnostic) => diagnostic.message),
  ];
}

/**
 * The snippet's labeled lines, with each hunk's removed lines placed where a unified diff
 * shows them: before its first `+` line, or after the anchor line for a pure deletion.
 */
function renderSnippet(snippet: Snippet, hunks: readonly HunkContext[]): string[] {
  const before = new Map<number, string[]>();
  const after = new Map<number, string[]>();
  for (const { hunk } of hunks) {
    if (hunk.removed.length === 0) continue;
    const removed = hunk.removed.map((line) => `    - ${line.text}`);
    const firstAdded = hunk.added[0];
    if (firstAdded) {
      before.set(firstAdded.line, [...(before.get(firstAdded.line) ?? []), ...removed]);
    } else if (hunk.newStart === 0) {
      // A deletion at the very top of the file shows before line 1.
      before.set(1, [...(before.get(1) ?? []), ...removed]);
    } else {
      after.set(hunk.newStart, [...(after.get(hunk.newStart) ?? []), ...removed]);
    }
  }
  const out: string[] = [];
  for (const line of snippet.lines) {
    out.push(...(before.get(line.line) ?? []));
    out.push(labelLine(line));
    out.push(...(after.get(line.line) ?? []));
  }
  return out;
}

/** " (function logout, class Store)" for the named blocks a snippet covers. */
function blockNames(hunks: readonly HunkContext[], snippet: Snippet): string {
  const names = [
    ...new Set(
      hunks
        .filter(
          (hunk) =>
            hunk.kind === "block" &&
            hunk.blockName !== null &&
            hunk.startLine >= snippet.startLine &&
            hunk.endLine <= snippet.endLine,
        )
        .map((hunk) => hunk.blockName),
    ),
  ];
  return names.length > 0 ? ` (in ${names.join(", ")})` : "";
}

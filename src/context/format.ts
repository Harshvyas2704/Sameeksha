// Line labels shared by every place code is shown to the model (D3).
// `L41 + text` is a `+` line, `L40   text` is unchanged context, `    - text` was removed.
// Removed lines get no number: a comment can only target a new-file `+` line.
import type { ContextLine, Hunk, TypeDiagnostic } from "../types.js";

export function labelLine(line: ContextLine): string {
  return `L${line.line} ${line.added ? "+" : " "} ${line.text}`;
}

/** A hunk's diff lines: removed lines first, then added ones, as `-U0` shows them. */
export function labelHunk(hunk: Hunk): string[] {
  return [
    ...hunk.removed.map((removed) => `    - ${removed.text}`),
    ...hunk.added.map((added) => labelLine({ line: added.line, text: added.text, added: true })),
  ];
}

/** D3 short form: `src/a.ts:12 Type 'number' is not assignable to type 'string'.` */
export function formatDiagnostic(diagnostic: TypeDiagnostic): string {
  return `${diagnostic.file}:${diagnostic.line} ${diagnostic.message}`;
}

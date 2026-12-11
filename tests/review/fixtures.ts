// Builders for review-stage tests. Invented code only (G5).
import type { ChangedFile, Comment, Hunk } from "../../src/types.js";

/** A hunk of `+` lines starting at `start`. */
export function hunk(start: number, texts: readonly string[]): Hunk {
  return {
    oldStart: start,
    oldLines: 0,
    newStart: start,
    newLines: texts.length,
    added: texts.map((text, i) => ({ line: start + i, text })),
    removed: [],
  };
}

export function changedFile(path: string, hunks: readonly Hunk[]): ChangedFile {
  return {
    path,
    status: "modified",
    binary: false,
    hunks: [...hunks],
    addedLines: new Set(hunks.flatMap((h) => h.added.map((added) => added.line))),
  };
}

/** A valid comment. GUIDE by default; `fixSteps` is only added for GUIDE, as zod requires. */
export function comment(overrides: Partial<Comment>): Comment {
  const fixType = overrides.fixType ?? "GUIDE";
  return {
    path: "src/a.ts",
    quote: "save(user);",
    line: 11,
    severity: "WARNING",
    layer: "GENERAL",
    ruleId: null,
    title: "Missing await on save",
    body: "b",
    fixType,
    ...(fixType === "GUIDE" ? { fixSteps: ["Add await."] } : {}),
    ...overrides,
  };
}

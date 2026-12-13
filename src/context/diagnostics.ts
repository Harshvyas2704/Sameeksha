// Compiler errors for changed files (D3). RULES A2 allows diagnostics in src/context.
import { ts } from "ts-morph";
import { CONTEXT_LIMITS } from "../config/defaults.js";
import { log } from "../log/index.js";
import type { FileContext, TypeDiagnostic } from "../types.js";
import { addChangedFile, type ReviewProject } from "./project.js";

/**
 * D3: dependencies are never installed (S2), so every package import fails. These codes
 * only say "a dependency or its types is missing" (or follow from it) and are dropped. 2304 "Cannot find name"
 * is kept: it is also what a real typo gives.
 */
export const MISSING_DEPENDENCY_CODES: ReadonlySet<number> = new Set([
  2307, // Cannot find module 'x' or its corresponding type declarations.
  2792, // Cannot find module 'x'. Did you mean to set the 'moduleResolution' option ...
  2882, // Cannot find module or type declarations for side-effect import of 'x'.
  7016, // Could not find a declaration file for module 'x'.
  2875, // This JSX tag requires the module path 'react/jsx-runtime' to exist ...
  7026, // JSX element implicitly has type 'any' because no interface 'JSX.IntrinsicElements' exists.
  2580, // Cannot find name 'require'. Do you need to install type definitions for node?
  2591, // Cannot find name 'process'. Do you need to install type definitions for node? (tsconfig types)
  2582, // Cannot find name 'describe'. Do you need to install type definitions for a test runner?
  2593, // Cannot find name 'describe'. ... (tsconfig types)
  2688, // Cannot find type definition file for 'node'.
  // P2-17: with package types missing, callbacks passed to library components and functions
  // (keyExtractor={(item) => ...}) lose their contextual type and trip noImplicitAny in
  // strict repos. A real implicit any in the repo's own code is caught by its own tsc.
  7006, // Parameter 'x' implicitly has an 'any' type.
  7031, // Binding element 'x' implicitly has an 'any' type.
]);

/**
 * Returns the contexts with `diagnostics` filled, for files whose parsed text matches head.
 * Only errors located in the file itself are used, never errors from the files it imports.
 */
export function attachDiagnostics(
  reviewProject: ReviewProject,
  contexts: readonly FileContext[],
): FileContext[] {
  let total = 0;
  let dropped = 0;

  const result = contexts.map((context) => {
    if (!context.astMatchesHead) return context;
    const sourceFile = addChangedFile(reviewProject, context.path);
    if (!sourceFile) return context;

    const raw: TypeDiagnostic[] = [];
    for (const diagnostic of sourceFile.getPreEmitDiagnostics()) {
      const line = diagnostic.getLineNumber();
      // Global and tsconfig problems have no file or line.
      if (line === undefined || diagnostic.getSourceFile() !== sourceFile) continue;
      raw.push({
        file: context.path,
        line,
        code: diagnostic.getCode(),
        message: firstLine(diagnostic.compilerObject.messageText),
      });
    }
    const diagnostics = selectDiagnostics(raw, context);
    total += diagnostics.length;
    dropped += raw.length - diagnostics.length;
    return { ...context, diagnostics };
  });

  log.info("context.diagnostics", { diagnostics: total, dropped });
  return result;
}

/**
 * Pure part: drops missing-dependency codes and errors on lines the model cannot see
 * (outside the snippets), removes repeats, puts errors on `+` lines first, then caps.
 */
export function selectDiagnostics(
  raw: readonly TypeDiagnostic[],
  context: FileContext,
): TypeDiagnostic[] {
  const added = new Set(
    context.snippets.flatMap((snippet) => snippet.lines.filter((l) => l.added).map((l) => l.line)),
  );
  const visible = (line: number): boolean =>
    context.snippets.some((snippet) => line >= snippet.startLine && line <= snippet.endLine);

  const seen = new Set<string>();
  const kept = raw.filter((diagnostic) => {
    if (MISSING_DEPENDENCY_CODES.has(diagnostic.code) || !visible(diagnostic.line)) return false;
    const key = `${diagnostic.line}:${diagnostic.code}:${diagnostic.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return kept
    .sort(
      (a, b) =>
        Number(added.has(b.line)) - Number(added.has(a.line)) || a.line - b.line || a.code - b.code,
    )
    .slice(0, CONTEXT_LIMITS.maxDiagnosticsPerFile);
}

/** The top message of a diagnostic chain, on one line, shortened. */
function firstLine(messageText: string | ts.DiagnosticMessageChain): string {
  const text = typeof messageText === "string" ? messageText : messageText.messageText;
  const oneLine = text.replace(/\s+/g, " ").trim();
  const max = CONTEXT_LIMITS.maxDiagnosticMessageChars;
  return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine;
}

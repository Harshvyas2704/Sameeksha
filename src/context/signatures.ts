// Collects called-function signatures for each file context (D3). No ts-morph here (RULES A2):
// call sites are found in the `+` line text and looked up through a SymbolResolver.
import { CONTEXT_LIMITS } from "../config/defaults.js";
import { log } from "../log/index.js";
import type { ChangedFile, FileContext, Signature, SymbolResolver } from "../types.js";

export interface CallSite {
  name: string;
  /** 1-based column of the name. */
  column: number;
}

// `name(`, `obj.name(`, `name<T>(`. The look-behind keeps `xname(` from matching `name`.
const CALL = /(?<![\w$])([A-Za-z_$][\w$]*)\s*(?:<[^()]*?>)?\s*\(/g;

// Words followed by "(" that are never calls.
const NOT_CALLS = new Set([
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "function",
  "return",
  "typeof",
  "await",
  "new",
  "super",
  "import",
  "require",
  "constructor",
  "async",
  "yield",
  "void",
  "delete",
  "in",
  "of",
  "do",
  "else",
  "case",
]);

/**
 * Names called on one line of code, with their columns. Only the line where a call starts
 * counts, so a big `useEffect(() => {...})` is not picked up because a line inside it changed.
 */
export function findCallSites(lineText: string): CallSite[] {
  const sites: CallSite[] = [];
  for (const match of lineText.matchAll(CALL)) {
    const name = match[1];
    if (name === undefined || NOT_CALLS.has(name)) continue;
    sites.push({ name, column: match.index + 1 });
  }
  return sites;
}

export interface AttachSignaturesOptions {
  resolver: SymbolResolver;
  contexts: readonly FileContext[];
  /** Every file changed in the PR (skipped ones too): their changed functions are not sent. */
  changedFiles: readonly ChangedFile[];
}

/**
 * Returns the contexts with `signatures` filled. Skips (D3): functions changed in this PR,
 * functions already visible in the same file's snippets, and repeats. At most
 * `maxSignaturesPerFile` per file, in order of first call.
 */
export function attachSignatures(options: AttachSignaturesOptions): FileContext[] {
  const { resolver, contexts, changedFiles } = options;
  const addedLinesByPath = new Map(changedFiles.map((file) => [file.path, file.addedLines]));
  let total = 0;

  const result = contexts.map((context) => {
    // Positions come from head; they are only valid when the parsed file matches head.
    if (!context.astMatchesHead) return context;

    const found = new Map<string, Signature>();
    const addedLines = context.snippets
      .flatMap((snippet) => snippet.lines)
      .filter((line) => line.added);

    for (const line of addedLines) {
      for (const site of findCallSites(line.text)) {
        if (found.size >= CONTEXT_LIMITS.maxSignaturesPerFile) break;
        const signature = resolver.resolve(context.path, line.line, site.column);
        if (!signature) continue;
        const key = `${signature.file}#${signature.startLine}`;
        if (found.has(key)) continue;
        if (changedInPr(signature, addedLinesByPath.get(signature.file))) continue;
        if (signature.file === context.path && visibleIn(context, signature)) continue;
        found.set(key, signature);
      }
    }
    total += found.size;
    return { ...context, signatures: [...found.values()] };
  });

  log.info("context.signatures", { files: contexts.length, signatures: total });
  return result;
}

function changedInPr(signature: Signature, addedLines: ReadonlySet<number> | undefined): boolean {
  if (!addedLines) return false;
  for (let line = signature.startLine; line <= signature.endLine; line++) {
    if (addedLines.has(line)) return true;
  }
  return false;
}

/** The whole declaration is already inside one of the file's snippets. */
function visibleIn(context: FileContext, signature: Signature): boolean {
  return context.snippets.some(
    (snippet) => snippet.startLine <= signature.startLine && snippet.endLine >= signature.endLine,
  );
}

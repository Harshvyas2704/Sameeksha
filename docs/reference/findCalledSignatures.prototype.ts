import path from "node:path";
import { Project, Node, SyntaxKind } from "ts-morph";

// New-file line numbers that were added ("+" lines) in each changed file.
export type ChangedLines = Map<string, Set<number>>; // absolute path -> lines

export type CalledSignature = {
  name: string;      // apiCall
  file: string;      // src/api/client.ts (relative to repo)
  signature: string; // export async function apiCall(userId: string, form: Form): Promise<Res>
};

// ---------------------------------------------------------------------------
// Step 1: read "+" line numbers from `git diff -U0 base...head`
// ---------------------------------------------------------------------------
export function parseAddedLines(diff: string, repoRoot: string): ChangedLines {
  const result: ChangedLines = new Map();
  let current: Set<number> | null = null;
  let lineNo = 0;

  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) {
      const file = line.slice(4).replace(/^b\//, "");
      current = file === "/dev/null" ? null : new Set();
      if (current) result.set(path.resolve(repoRoot, file), current);
    } else if (line.startsWith("@@")) {
      // @@ -10,2 +12,3 @@  -> new-file hunk starts at line 12
      lineNo = Number(/\+(\d+)/.exec(line)![1]);
    } else if (current && line.startsWith("+")) {
      current.add(lineNo++);
    } else if (current && line.startsWith(" ")) {
      lineNo++; // context line (only appears if -U > 0)
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Step 2: for every call on a changed line, find the called function's signature
// ---------------------------------------------------------------------------
export function findCalledSignatures(
  project: Project,
  changed: ChangedLines,
  repoRoot: string
): Map<string, CalledSignature[]> {
  const result = new Map<string, CalledSignature[]>();

  for (const [filePath, lines] of changed) {
    const sf = project.getSourceFile(filePath);
    if (!sf) continue; // not a TS/JS file

    const found = new Map<string, CalledSignature>();

    for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      // Only calls that sit on a changed line. We check the line where the
      // call starts, so a big useEffect(() => {...}) isn't picked up just
      // because some line inside its callback changed.
      if (!lines.has(call.getStartLineNumber())) continue;

      // Ask the TypeScript type checker: "where is this function defined?"
      // This follows imports, re-exports and index.ts barrel files for us.
      let symbol = call.getExpression().getSymbol();
      if (symbol?.isAlias()) symbol = symbol.getAliasedSymbol();
      const decl = symbol?.getDeclarations()[0];
      if (!decl) continue;

      const declFile = decl.getSourceFile();
      // Skip library code (fetch, useState, axios): the model already knows it.
      if (declFile.isInNodeModules() || declFile.isDeclarationFile()) continue;

      // Skip functions that were changed in this PR: they're already in the
      // diff and get reviewed on their own (and batched together with us).
      const declChanged = changed.get(declFile.getFilePath());
      if (declChanged && overlaps(decl, declChanged)) continue;

      const signature = signatureOf(decl);
      if (!signature) continue;

      const rel = path.relative(repoRoot, declFile.getFilePath());
      const name = symbol!.getName();
      found.set(`${rel}#${name}`, { name, file: rel, signature });
    }

    if (found.size) {
      result.set(path.relative(repoRoot, filePath), [...found.values()]);
    }
  }
  return result;
}

// The declaration text up to where its body starts.
function signatureOf(decl: Node): string | null {
  // function apiCall(...) { ... }   |   class method apiCall(...) { ... }
  if (Node.isFunctionDeclaration(decl) || Node.isMethodDeclaration(decl)) {
    const body = decl.getBody();
    return cut(decl, body ?? null);
  }
  // const apiCall = async (...) => { ... }
  if (Node.isVariableDeclaration(decl)) {
    const init = decl.getInitializer();
    if (Node.isArrowFunction(init) || Node.isFunctionExpression(init)) {
      const statement = decl.getVariableStatement() ?? decl;
      return cut(statement, init.getBody());
    }
  }
  return null; // not a function (e.g. a variable or class) -> skip in v1
}

function cut(from: Node, body: Node | null): string {
  const text = from.getSourceFile().getFullText();
  const end = body ? body.getStart() : from.getEnd();
  return text.slice(from.getStart(), end).replace(/\s*(=>)?\s*$/, (_, a) => (a ? " =>" : "")).trim();
}

function overlaps(node: Node, lines: Set<number>): boolean {
  for (let l = node.getStartLineNumber(); l <= node.getEndLineNumber(); l++) {
    if (lines.has(l)) return true;
  }
  return false;
}

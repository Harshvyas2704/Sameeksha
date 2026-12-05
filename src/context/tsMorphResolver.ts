// SymbolResolver for TS/JS (D3), ported from docs/reference/findCalledSignatures.prototype.ts.
import { relative } from "node:path";
import { Node, type Symbol as TsSymbol } from "ts-morph";
import type { Signature, SymbolResolver } from "../types.js";
import { addChangedFile, realPathInsideRepo, type ReviewProject } from "./project.js";

export class TsMorphResolver implements SymbolResolver {
  constructor(private readonly reviewProject: ReviewProject) {}

  resolve(file: string, line: number, column: number): Signature | null {
    const sourceFile = addChangedFile(this.reviewProject, file);
    if (!sourceFile) return null;

    let position: number;
    try {
      position = sourceFile.compilerNode.getPositionOfLineAndCharacter(line - 1, column - 1);
    } catch {
      return null; // position outside the file
    }
    const node = sourceFile.getDescendantAtPos(position);
    if (!node || !Node.isIdentifier(node)) return null;

    // Ask the type checker where it is defined. Aliases cover imports, re-exports and
    // index.ts barrels.
    let symbol: TsSymbol | undefined = node.getSymbol();
    if (symbol?.isAlias()) symbol = symbol.getAliasedSymbol();
    const declaration = symbol?.getDeclarations()[0];
    if (!symbol || !declaration) return null;

    const declarationFile = declaration.getSourceFile();
    // Library code (fetch, useState, axios): the model already knows it.
    if (declarationFile.isInNodeModules() || declarationFile.isDeclarationFile()) return null;
    // P1-32: never send text from outside the repo or from .git/, e.g. through a
    // tsconfig `paths` entry or a symlinked folder.
    const real = realPathInsideRepo(this.reviewProject.repoDir, declarationFile.getFilePath());
    if (real === null) return null;

    const text = signatureOf(declaration);
    if (text === null) return null;
    return {
      name: symbol.getName(),
      file: relative(this.reviewProject.repoDir, real).split("\\").join("/"),
      startLine: declaration.getStartLineNumber(),
      endLine: declaration.getEndLineNumber(),
      text,
    };
  }
}

/** The declaration text up to where its body starts. Null for anything but a function. */
function signatureOf(declaration: Node): string | null {
  // function apiCall(...) { ... }  |  class method load(...) { ... }
  if (Node.isFunctionDeclaration(declaration) || Node.isMethodDeclaration(declaration)) {
    return cut(declaration, declaration.getBody() ?? null);
  }
  // interface Api { get(id: string): Promise<User>; }: already only a signature.
  if (Node.isMethodSignature(declaration)) {
    return declaration.getText().replace(/;\s*$/, "");
  }
  // const apiCall = async (...) => { ... }
  if (Node.isVariableDeclaration(declaration)) {
    const initializer = declaration.getInitializer();
    if (Node.isArrowFunction(initializer) || Node.isFunctionExpression(initializer)) {
      const statement = declaration.getVariableStatement() ?? declaration;
      return cut(statement, initializer.getBody());
    }
  }
  return null; // a variable, class or type: not sent in v1
}

function cut(from: Node, body: Node | null): string {
  const text = from.getSourceFile().getFullText();
  const end = body ? body.getStart() : from.getEnd();
  return text
    .slice(from.getStart(), end)
    .replace(/\s*(=>)?\s*$/, (_match, arrow: string | undefined) => (arrow ? " =>" : ""))
    .trim();
}

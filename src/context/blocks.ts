// AST helpers for the context builder (D3). RULES A2 allows these in src/context.
import { Node, SyntaxKind, type SourceFile } from "ts-morph";

export interface LineSpan {
  startLine: number;
  endLine: number;
}

export interface EnclosingBlock extends LineSpan {
  name: string | null;
}

// "Function / component / class" (D3), plus the type-level blocks a change can sit in.
const BLOCK_KINDS = new Set<SyntaxKind>([
  SyntaxKind.FunctionDeclaration,
  SyntaxKind.FunctionExpression,
  SyntaxKind.ArrowFunction,
  SyntaxKind.MethodDeclaration,
  SyntaxKind.Constructor,
  SyntaxKind.GetAccessor,
  SyntaxKind.SetAccessor,
  SyntaxKind.ClassDeclaration,
  SyntaxKind.ClassExpression,
  SyntaxKind.InterfaceDeclaration,
  SyntaxKind.TypeAliasDeclaration,
  SyntaxKind.EnumDeclaration,
  SyntaxKind.ModuleDeclaration,
]);

/**
 * The block to send for a change on lines `span`: the **outermost** function/class that
 * contains the whole span and has at most `maxLines` lines. Outermost, so a change inside a
 * small callback of a 100-line component sends the component. Null if none fits (the caller
 * then uses a window).
 */
export function findEnclosingBlock(
  sourceFile: SourceFile,
  span: LineSpan,
  maxLines: number,
): EnclosingBlock | null {
  const start = firstCodePosition(sourceFile, span);
  const node = sourceFile.getDescendantAtPos(start);
  if (!node) return null;

  let best: EnclosingBlock | null = null;
  // Ancestors only grow, so the last one that fits is the outermost that fits.
  for (const candidate of [node, ...node.getAncestors()]) {
    if (!BLOCK_KINDS.has(candidate.getKind())) continue;
    const block = blockFor(candidate);
    if (block.startLine > span.startLine || block.endLine < span.endLine) continue;
    if (block.endLine - block.startLine + 1 > maxLines) break;
    best = block;
  }
  return best;
}

/** Line spans of the import (and re-export) declarations, in file order. */
export function findImportSpans(sourceFile: SourceFile): LineSpan[] {
  const nodes: Node[] = [
    ...sourceFile.getImportDeclarations(),
    ...sourceFile.getStatements().filter(Node.isImportEqualsDeclaration),
    ...sourceFile.getExportDeclarations().filter((node) => node.hasModuleSpecifier()),
  ];
  return nodes
    .map((node) => ({ startLine: node.getStartLineNumber(), endLine: node.getEndLineNumber() }))
    .sort((a, b) => a.startLine - b.startLine);
}

/**
 * `const Profile = () => { ... }`: the arrow function alone has no name and misses the
 * `const Profile =` line, so the whole variable statement is used instead.
 */
function blockFor(node: Node): EnclosingBlock {
  const parent = node.getParent();
  if (
    (Node.isArrowFunction(node) ||
      Node.isFunctionExpression(node) ||
      Node.isClassExpression(node)) &&
    parent &&
    Node.isVariableDeclaration(parent)
  ) {
    const statement = parent.getVariableStatement();
    if (statement) {
      return {
        startLine: statement.getStartLineNumber(true),
        endLine: statement.getEndLineNumber(),
        name: parent.getName(),
      };
    }
  }
  return {
    startLine: node.getStartLineNumber(true),
    endLine: node.getEndLineNumber(),
    name: nameOf(node),
  };
}

function nameOf(node: Node): string | null {
  if (Node.isConstructorDeclaration(node)) return "constructor";
  if (
    Node.isFunctionDeclaration(node) ||
    Node.isMethodDeclaration(node) ||
    Node.isGetAccessorDeclaration(node) ||
    Node.isSetAccessorDeclaration(node) ||
    Node.isClassDeclaration(node) ||
    Node.isInterfaceDeclaration(node) ||
    Node.isTypeAliasDeclaration(node) ||
    Node.isEnumDeclaration(node) ||
    Node.isModuleDeclaration(node)
  ) {
    return node.getName() ?? null;
  }
  return null;
}

/** Position of the first non-blank character on the first non-blank line of the span. */
function firstCodePosition(sourceFile: SourceFile, span: LineSpan): number {
  const compiled = sourceFile.compilerNode;
  const lineStarts = compiled.getLineStarts();
  const text = compiled.text;
  for (let line = span.startLine; line <= span.endLine; line++) {
    const lineStart = lineStarts[line - 1];
    if (lineStart === undefined) break;
    const lineEnd = lineStarts[line] ?? text.length;
    const offset = text.slice(lineStart, lineEnd).search(/\S/);
    if (offset !== -1) return lineStart + offset;
  }
  return lineStarts[span.startLine - 1] ?? 0;
}

// D6: a file's imports count toward layer detection. Pure, regex-based on purpose: this only
// needs the import text for keyword matching, not a parsed AST (ts-morph arrives in 1.9).

const IMPORT_PATTERNS: readonly RegExp[] = [
  // JS/TS, also multi-line: import { a,\n b } from "x"; export * from "x". The length cap
  // stops a run-away match across code without semicolons.
  /^[ \t]*(?:import|export)\b[^;]{0,500}?\bfrom\s*["'][^"'\n]+["']/gm,
  // Side-effect import: import "./polyfills"
  /^[ \t]*import\s*["'][^"'\n]+["']/gm,
  // require("x") and dynamic import("x")
  /\b(?:require|import)\(\s*["'][^"'\n]+["']\s*\)/g,
  // Swift, Kotlin, Java, Python: import UIKit / import android.os.Bundle
  /^[ \t]*import\s+[\w.*]+[ \t]*;?[ \t]*$/gm,
  // Python: from x import y
  /^[ \t]*from\s+[\w.]+\s+import\b.*$/gm,
];

/** The import statements in a file's text, in no particular order. */
export function extractImports(source: string): string[] {
  const found: string[] = [];
  for (const pattern of IMPORT_PATTERNS) {
    for (const match of source.matchAll(pattern)) found.push(match[0].trim());
  }
  return found;
}

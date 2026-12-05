import { Project } from "ts-morph";
import { describe, expect, it } from "vitest";
import { buildFileContext } from "../../src/context/build.js";
import { labelHunk, labelLine } from "../../src/context/format.js";
import type { ChangedFile, Hunk } from "../../src/types.js";

/** A ChangedFile whose `+` lines are the given 1-based [start, end] ranges of `text`. */
function changed(path: string, text: string, ranges: [number, number][]): ChangedFile {
  const lines = text.split("\n");
  const hunks: Hunk[] = ranges.map(([start, end]) => ({
    oldStart: start,
    oldLines: 0,
    newStart: start,
    newLines: end - start + 1,
    added: Array.from({ length: end - start + 1 }, (_, i) => ({
      line: start + i,
      text: lines[start + i - 1] ?? "",
    })),
    removed: [],
  }));
  return {
    path,
    status: "modified",
    binary: false,
    hunks,
    addedLines: new Set(hunks.flatMap((hunk) => hunk.added.map((added) => added.line))),
  };
}

const sourceOf = (path: string, text: string) =>
  new Project({ useInMemoryFileSystem: true }).createSourceFile(path, text);

const filler = (count: number, prefix = "export const v") =>
  Array.from({ length: count }, (_, i) => `${prefix}${i} = ${i};`);

/** Line number (1-based) of the first line containing `needle`. */
const lineOf = (text: string, needle: string): number =>
  text.split("\n").findIndex((line) => line.includes(needle)) + 1;

describe("buildFileContext: enclosing block (D3)", () => {
  // 320+ lines, so the file is never sent whole.
  const text = [
    'import { a } from "./a";',
    "import {",
    "  b,",
    "  c,",
    '} from "./bc";',
    "",
    "/** Adds two numbers. */",
    "export function add(x: number, y: number): number {",
    "  const sum = x + y;",
    "  return sum;",
    "}",
    "",
    "export const Profile = () => {",
    "  const name = a();",
    "  return name;",
    "};",
    "",
    "export class Store {",
    "  load(): number {",
    "    return b + c;",
    "  }",
    ...Array.from({ length: 160 }, (_, i) => `  m${i}(): number { return ${i}; }`),
    "}",
    "",
    ...filler(150),
    "",
  ].join("\n");
  const source = sourceOf("src/mod.ts", text);

  it("change in a small function = the whole function, with its JSDoc", () => {
    const line = lineOf(text, "const sum");
    const context = buildFileContext(changed("src/mod.ts", text, [[line, line]]), text, source);
    expect(context.fullFile).toBe(false);
    expect(context.hunks[0]).toMatchObject({
      kind: "block",
      blockName: "add",
      startLine: lineOf(text, "Adds two numbers"),
      endLine: lineOf(text, "return sum") + 1,
    });
  });

  it("arrow component = the whole `const X = () => {}` statement, named", () => {
    const line = lineOf(text, "const name");
    const [hunk] = buildFileContext(
      changed("src/mod.ts", text, [[line, line]]),
      text,
      source,
    ).hunks;
    expect(hunk).toMatchObject({
      kind: "block",
      blockName: "Profile",
      startLine: line - 1,
      endLine: line + 2,
    });
  });

  it("method in a class over 150 lines = the method", () => {
    const line = lineOf(text, "return b + c");
    const [hunk] = buildFileContext(
      changed("src/mod.ts", text, [[line, line]]),
      text,
      source,
    ).hunks;
    expect(hunk).toMatchObject({
      kind: "block",
      blockName: "load",
      startLine: line - 1,
      endLine: line + 1,
    });
  });

  it("imports are included, multi-line ones whole", () => {
    const line = lineOf(text, "const sum");
    const context = buildFileContext(changed("src/mod.ts", text, [[line, line]]), text, source);
    expect(context.imports.map((l) => l.line)).toEqual([1, 2, 3, 4, 5]);
  });

  it("two hunks in one function are merged into one snippet", () => {
    const first = lineOf(text, "const sum");
    const context = buildFileContext(
      changed("src/mod.ts", text, [
        [first, first],
        [first + 1, first + 1],
      ]),
      text,
      source,
    );
    expect(context.hunks).toHaveLength(2);
    expect(context.snippets).toHaveLength(1);
    expect(context.snippets[0]?.lines.filter((l) => l.added).map((l) => l.line)).toEqual([
      first,
      first + 1,
    ]);
  });

  it("a hunk across two functions = a window", () => {
    const start = lineOf(text, "return sum");
    const end = lineOf(text, "const name");
    const [hunk] = buildFileContext(
      changed("src/mod.ts", text, [[start, end]]),
      text,
      source,
    ).hunks;
    expect(hunk).toMatchObject({
      kind: "window",
      startLine: Math.max(1, start - 30),
      endLine: end + 30,
    });
  });
});

describe("buildFileContext: large component", () => {
  // A 900-line component: a change directly in its body gets ±30 lines.
  const body = Array.from({ length: 895 }, (_, i) => `  const v${i} = ${i};`);
  const text = [
    'import React from "react";',
    "export function Big() {",
    ...body.slice(0, 400),
    "  const onPress = () => {",
    "    track('press');",
    "  };",
    ...body.slice(400),
    "  return null;",
    "}",
    "",
  ].join("\n");
  const source = sourceOf("src/Big.tsx", text);

  it("change in a 900-line component = ±30 lines", () => {
    const line = lineOf(text, "const v600 ");
    const context = buildFileContext(changed("src/Big.tsx", text, [[line, line]]), text, source);
    expect(context.hunks[0]).toMatchObject({
      kind: "window",
      startLine: line - 30,
      endLine: line + 30,
    });
    expect(context.snippets[0]?.lines).toHaveLength(61);
    expect(context.imports.map((l) => l.text)).toEqual(['import React from "react";']);
  });

  it("change in a small callback of a huge component = the callback", () => {
    const line = lineOf(text, "track('press')");
    const [hunk] = buildFileContext(
      changed("src/Big.tsx", text, [[line, line]]),
      text,
      source,
    ).hunks;
    expect(hunk).toMatchObject({
      kind: "block",
      blockName: "onPress",
      startLine: line - 1,
      endLine: line + 1,
    });
  });

  it("windows are clamped to the file", () => {
    const context = buildFileContext(changed("src/Big.tsx", text, [[3, 3]]), text, null);
    expect(context.hunks[0]).toMatchObject({ kind: "window", startLine: 1, endLine: 33 });
    const last = context.lineCount;
    const end = buildFileContext(changed("src/Big.tsx", text, [[last, last]]), text, null);
    expect(end.hunks[0]).toMatchObject({ startLine: last - 30, endLine: last });
  });

  it("does not repeat import lines a snippet already shows", () => {
    const context = buildFileContext(changed("src/Big.tsx", text, [[3, 3]]), text, source);
    expect(context.imports).toEqual([]);
  });
});

describe("buildFileContext: small and non-code files", () => {
  it("a file under 300 lines is sent whole, with no separate imports", () => {
    const text = ['import { x } from "./x";', "export function f() {", "  return x;", "}", ""].join(
      "\n",
    );
    const context = buildFileContext(
      changed("src/f.ts", text, [[3, 3]]),
      text,
      sourceOf("src/f.ts", text),
    );
    expect(context.fullFile).toBe(true);
    expect(context.lineCount).toBe(4);
    expect(context.imports).toEqual([]);
    expect(context.snippets).toEqual([
      {
        startLine: 1,
        endLine: 4,
        lines: [
          { line: 1, text: 'import { x } from "./x";', added: false },
          { line: 2, text: "export function f() {", added: false },
          { line: 3, text: "  return x;", added: true },
          { line: 4, text: "}", added: false },
        ],
      },
    ]);
    // The hunk still knows its block (batching uses it).
    expect(context.hunks[0]).toMatchObject({ kind: "block", blockName: "f" });
  });

  it("exactly 300 lines is not sent whole", () => {
    const text = filler(300).join("\n") + "\n";
    const context = buildFileContext(
      changed("a.ts", text, [[150, 150]]),
      text,
      sourceOf("a.ts", text),
    );
    expect(context.fullFile).toBe(false);
  });

  it("a non-code file gets windows and no imports", () => {
    const text = ["import UIKit", ...filler(400, "let v")].join("\n");
    const context = buildFileContext(changed("ios/App.swift", text, [[200, 201]]), text, null);
    expect(context.hunks[0]).toMatchObject({ kind: "window", startLine: 170, endLine: 231 });
    expect(context.imports).toEqual([]);
  });

  it("an empty file has no snippets", () => {
    const file: ChangedFile = { ...changed("e.ts", "", []), addedLines: new Set() };
    expect(buildFileContext(file, "", null)).toMatchObject({
      lineCount: 0,
      fullFile: true,
      snippets: [],
    });
  });

  it("a pure deletion is anchored at the line before it", () => {
    const text = filler(400).join("\n");
    const file = changed("a.ts", text, []);
    file.hunks.push({
      oldStart: 101,
      oldLines: 2,
      newStart: 100,
      newLines: 0,
      added: [],
      removed: [{ line: 101, text: "x" }],
    });
    const [hunk] = buildFileContext(file, text, null).hunks;
    expect(hunk).toMatchObject({ kind: "window", startLine: 70, endLine: 130 });
  });

  it("handles CRLF files", () => {
    const text = "export function f() {\r\n  return 1;\r\n}\r\n";
    const context = buildFileContext(
      changed("f.ts", text.replaceAll("\r\n", "\n"), [[2, 2]]),
      text,
      null,
    );
    expect(context.snippets[0]?.lines.map((l) => l.text)).toEqual([
      "export function f() {",
      "  return 1;",
      "}",
    ]);
  });
});

describe("labels", () => {
  it("labels added, context and removed lines", () => {
    expect(labelLine({ line: 41, text: "await x();", added: true })).toBe("L41 + await x();");
    expect(labelLine({ line: 40, text: "try {", added: false })).toBe("L40   try {");
    expect(
      labelHunk({
        oldStart: 40,
        oldLines: 1,
        newStart: 40,
        newLines: 1,
        removed: [{ line: 40, text: "old();" }],
        added: [{ line: 40, text: "next();" }],
      }),
    ).toEqual(["    - old();", "L40 + next();"]);
  });
});

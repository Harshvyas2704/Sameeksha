import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  attachDiagnostics,
  buildContexts,
  formatDiagnostic,
  loadProject,
  selectDiagnostics,
} from "../../src/context/index.js";
import { getChangedFiles } from "../../src/git/diff.js";
import type { FileContext, TypeDiagnostic } from "../../src/types.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

describe("attachDiagnostics (temp repo)", () => {
  let repo: TempRepo;
  let contexts: FileContext[];
  const diagnosticsOf = (path: string): TypeDiagnostic[] =>
    contexts.find((context) => context.path === path)?.diagnostics ?? [];

  beforeAll(async () => {
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    repo = createTempRepo();
    repo.write(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { strict: true, jsx: "react-jsx", types: ["node", "jest"] },
      }),
    );
    // An unchanged file with its own error: never reported.
    repo.write("src/broken.ts", 'export const broken: number = "nope";\nexport const ok = 1;\n');
    repo.write("src/Screen.tsx", "export function Screen() {\n  return null;\n}\n");
    repo.write("src/script.js", "export const a = 1;\n");
    repo.commit("base");

    repo.git("switch", "--quiet", "-c", "feature");
    repo.write(
      "src/Screen.tsx",
      [
        'import React, { useState } from "react";',
        'import { FlatList, View, Text } from "react-native";',
        'import axios from "axios";',
        'import "./styles.css";',
        'import { ok } from "./broken";',
        "export function Screen() {",
        "  const [n] = useState(0);",
        "  const label: string = ok;",
        "  if (process.env.X) describe('x', () => {});",
        "  return <View><Text>{n}{label}</Text><FlatList keyExtractor={(item) => item.id} renderItem={({ item }) => <Text>{item.id}</Text>} /></View>;",
        "}",
        "",
      ].join("\n"),
    );
    // JS with checkJs off: no type errors.
    repo.write("src/script.js", "export const a = 1;\nconst b = a.nope.deeper;\n");
    repo.commit("feature");

    const files = await getChangedFiles(repo.dir, "main", "feature");
    const reviewProject = loadProject(repo.dir);
    const built = await buildContexts({
      repoDir: repo.dir,
      headRef: "feature",
      files,
      reviewProject,
    });
    contexts = attachDiagnostics(reviewProject, built);
  });

  afterAll(() => {
    vi.restoreAllMocks();
    repo.cleanup();
  });

  it("reports a real type error with file, line, code and message", () => {
    expect(diagnosticsOf("src/Screen.tsx")).toEqual([
      {
        file: "src/Screen.tsx",
        line: 8,
        code: 2322,
        message: "Type 'number' is not assignable to type 'string'.",
      },
    ]);
  });

  it("drops 'Cannot find module' and the other missing-dependency errors", () => {
    const codes = diagnosticsOf("src/Screen.tsx").map((d) => d.code);
    for (const code of [2307, 2882, 2875, 7026, 2591, 2593, 2688, 7006, 7031])
      expect(codes).not.toContain(code);
  });

  it("ignores errors in unchanged files, even imported ones", () => {
    expect(contexts.map((c) => c.path).sort()).toEqual(["src/Screen.tsx", "src/script.js"]);
    expect(JSON.stringify(contexts)).not.toContain("broken: number");
  });

  it("plain JS without checkJs gets no type errors", () => {
    expect(diagnosticsOf("src/script.js")).toEqual([]);
  });

  it("files whose text does not match head are skipped", () => {
    const stale = contexts.map((c) => ({ ...c, astMatchesHead: false, diagnostics: [] }));
    const result = attachDiagnostics(loadProject(repo.dir), stale);
    expect(result.every((c) => c.diagnostics.length === 0)).toBe(true);
  });

  it("formats as `file:line message`", () => {
    const [first] = diagnosticsOf("src/Screen.tsx");
    expect(first && formatDiagnostic(first)).toBe(
      "src/Screen.tsx:8 Type 'number' is not assignable to type 'string'.",
    );
  });
});

describe("selectDiagnostics", () => {
  const context = (startLine: number, endLine: number, added: number[]): FileContext => ({
    path: "a.ts",
    status: "modified",
    lineCount: 1000,
    fullFile: false,
    hunks: [],
    imports: [],
    snippets: [
      {
        startLine,
        endLine,
        lines: Array.from({ length: endLine - startLine + 1 }, (_, i) => ({
          line: startLine + i,
          text: "x",
          added: added.includes(startLine + i),
        })),
      },
    ],
    astMatchesHead: true,
    signatures: [],
    diagnostics: [],
    linkedFiles: [],
  });
  const diag = (line: number, code = 2322, message = "m"): TypeDiagnostic => ({
    file: "a.ts",
    line,
    code,
    message,
  });

  it("drops errors outside the snippets the model sees", () => {
    const result = selectDiagnostics([diag(5), diag(50), diag(500)], context(40, 60, [50]));
    expect(result.map((d) => d.line)).toEqual([50]);
  });

  it("puts errors on + lines first, then by line", () => {
    const result = selectDiagnostics(
      [diag(41), diag(59), diag(50), diag(45)],
      context(40, 60, [50, 59]),
    );
    expect(result.map((d) => d.line)).toEqual([50, 59, 41, 45]);
  });

  it("drops implicit-any errors that come from missing package types (P2-17)", () => {
    const result = selectDiagnostics(
      [diag(50, 7006), diag(51, 7031), diag(52, 18048)],
      context(40, 60, []),
    );
    expect(result.map((d) => d.code)).toEqual([18048]);
  });

  it("removes repeats and missing-dependency codes", () => {
    const result = selectDiagnostics([diag(50), diag(50), diag(51, 2307)], context(40, 60, []));
    expect(result).toEqual([diag(50)]);
  });

  it("caps at 10 per file", () => {
    const many = Array.from({ length: 15 }, (_, i) => diag(40 + i));
    expect(selectDiagnostics(many, context(40, 60, []))).toHaveLength(10);
  });
});

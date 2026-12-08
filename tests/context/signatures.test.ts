import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  attachSignatures,
  buildContexts,
  findCallSites,
  loadProject,
  TsMorphResolver,
} from "../../src/context/index.js";
import { getChangedFiles } from "../../src/git/diff.js";
import type { ChangedFile, FileContext, Signature, SymbolResolver } from "../../src/types.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

describe("findCallSites", () => {
  it("finds plain, member and generic calls with 1-based columns", () => {
    expect(findCallSites("  const r = await api.get<User>(id); log(r);")).toEqual([
      { name: "get", column: 23 },
      { name: "log", column: 38 },
    ]);
  });

  it("skips keywords and declarations-like words", () => {
    expect(findCallSites("if (ok) { for (;;) {} } while (x) switch (y) return (z);")).toEqual([]);
    expect(findCallSites("function (a) {}")).toEqual([]);
  });

  it("does not match the tail of a longer name", () => {
    expect(findCallSites("myfetch(url)").map((s) => s.name)).toEqual(["myfetch"]);
  });
});

describe("TsMorphResolver + attachSignatures (temp repo)", () => {
  let repo: TempRepo;
  let outsideDir: string;
  let contexts: FileContext[];
  let files: ChangedFile[];
  const sigsOf = (path: string): Signature[] =>
    contexts.find((context) => context.path === path)?.signatures ?? [];
  const names = (path: string) => sigsOf(path).map((s) => s.name);

  beforeAll(async () => {
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    outsideDir = join(tmpdir(), `sameeksha-outside-${process.pid}`);
    mkdirSync(outsideDir, { recursive: true });
    writeFileSync(
      join(outsideDir, "leak.ts"),
      "export function leak(x: string): string { return x; }\n",
    );

    repo = createTempRepo();
    repo.write(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: {
          strict: true,
          baseUrl: ".",
          paths: { "@outside/*": [`${outsideDir}/*`] },
        },
      }),
    );
    repo.write(
      "src/api/client.ts",
      [
        "/** Calls the API. */",
        "export async function apiCall(userId: string, body: object): Promise<number> {",
        "  return userId.length + Object.keys(body).length;",
        "}",
        "export const format = async (value: number): Promise<string> => {",
        "  return String(value);",
        "};",
        "export const double = (n: number) => n * 2;",
        "export function willChange(a: number): number {",
        "  return a;",
        "}",
        "",
      ].join("\n"),
    );
    repo.write(
      "src/api/index.ts",
      'export * from "./client";\nexport { Store as UserStore, type Api } from "./store";\n',
    );
    repo.write(
      "src/api/store.ts",
      [
        "export class Store {",
        "  load(id: string): string {",
        "    return id;",
        "  }",
        "}",
        "export interface Api {",
        "  get(id: string): Promise<string>;",
        "}",
        "",
      ].join("\n"),
    );
    repo.write(
      "node_modules/fake-lib/index.d.ts",
      "export declare function libCall(x: number): number;\n",
    );
    repo.write(
      "node_modules/fake-lib/package.json",
      JSON.stringify({ name: "fake-lib", types: "index.d.ts" }),
    );
    repo.write("src/screen.ts", "export const placeholder = 1;\n");
    repo.write(
      "src/big.ts",
      [
        "export function helperFar(n: number): number {",
        "  return n + 1;",
        "}",
        ...Array.from({ length: 330 }, (_, i) => `export const v${i} = ${i};`),
        "export function main(): number {",
        "  const helperNear = (n: number) => n;",
        "  return 0;",
        "}",
        "",
      ].join("\n"),
    );
    repo.commit("base");

    repo.git("switch", "--quiet", "-c", "feature");
    repo.write(
      "src/screen.ts",
      [
        'import { apiCall, format, double, willChange } from "./api";',
        'import { apiCall as call2 } from "./api/client";',
        'import { UserStore, type Api } from "./api";',
        'import { libCall } from "fake-lib";',
        'import { leak } from "@outside/leak";',
        "export const placeholder = 1;",
        "export async function run(api: Api): Promise<void> {",
        '  await apiCall("u1", {});',
        '  await call2("u2", {});',
        "  await format(double(2));",
        "  willChange(1);",
        "  libCall(1);",
        '  leak("x");',
        '  new UserStore().load("id");',
        '  await api.get("id");',
        "  undefinedThing();",
        "}",
        "",
      ].join("\n"),
    );
    // willChange is edited in this PR: its signature must not be sent.
    repo.write(
      "src/api/client.ts",
      [
        "/** Calls the API. */",
        "export async function apiCall(userId: string, body: object): Promise<number> {",
        "  return userId.length + Object.keys(body).length;",
        "}",
        "export const format = async (value: number): Promise<string> => {",
        "  return String(value);",
        "};",
        "export const double = (n: number) => n * 2;",
        "export function willChange(a: number): number {",
        "  return a + 1;",
        "}",
        "",
      ].join("\n"),
    );
    // big.ts: main() now calls a far helper (outside its block) and one declared inside main.
    const big = [
      "export function helperFar(n: number): number {",
      "  return n + 1;",
      "}",
      ...Array.from({ length: 330 }, (_, i) => `export const v${i} = ${i};`),
      "export function main(): number {",
      "  const helperNear = (n: number) => n;",
      "  return helperFar(1) + helperNear(2);",
      "}",
      "",
    ].join("\n");
    repo.write("src/big.ts", big);
    repo.commit("feature");

    files = await getChangedFiles(repo.dir, "main", "feature");
    const reviewProject = loadProject(repo.dir);
    const built = await buildContexts({
      repoDir: repo.dir,
      headRef: "feature",
      files,
      reviewProject,
    });
    contexts = attachSignatures({
      resolver: new TsMorphResolver(reviewProject),
      contexts: built,
      changedFiles: files,
    });
  });

  afterAll(() => {
    vi.restoreAllMocks();
    repo.cleanup();
    rmSync(outsideDir, { recursive: true, force: true });
  });

  it("unchanged callee through a barrel index.ts: signature cut before the body", () => {
    expect(sigsOf("src/screen.ts").find((s) => s.name === "apiCall")).toEqual({
      name: "apiCall",
      file: "src/api/client.ts",
      startLine: 2,
      endLine: 4,
      text: "export async function apiCall(userId: string, body: object): Promise<number>",
    });
  });

  it("arrow functions keep their `const` line and end with =>", () => {
    const format = sigsOf("src/screen.ts").find((s) => s.name === "format");
    expect(format?.text).toBe("export const format = async (value: number): Promise<string> =>");
    const double = sigsOf("src/screen.ts").find((s) => s.name === "double");
    expect(double?.text).toBe("export const double = (n: number) =>");
  });

  it("an aliased import resolves once (deduplicated with the direct call)", () => {
    expect(names("src/screen.ts").filter((name) => name === "apiCall")).toHaveLength(1);
  });

  it("class methods and interface methods are resolved", () => {
    const sigs = sigsOf("src/screen.ts");
    expect(sigs.find((s) => s.name === "load")?.text).toBe("load(id: string): string");
    expect(sigs.find((s) => s.name === "get")?.text).toBe("get(id: string): Promise<string>");
  });

  it("skips: changed in this PR, node_modules / .d.ts, outside the repo, unknown", () => {
    const found = names("src/screen.ts");
    expect(found).not.toContain("willChange");
    expect(found).not.toContain("libCall");
    expect(found).not.toContain("leak");
    expect(found).not.toContain("undefinedThing");
  });

  it("lists signatures in order of first call", () => {
    expect(names("src/screen.ts")).toEqual(["apiCall", "format", "double", "load", "get"]);
  });

  it("same file: a callee outside the snippets is sent, one inside is not", () => {
    expect(names("src/big.ts")).toEqual(["helperFar"]);
  });

  it("files whose AST does not match head get no signatures", () => {
    const resolve = vi.fn(() => null);
    const resolver: SymbolResolver = { resolve };
    const stale = contexts.map((context) => ({
      ...context,
      astMatchesHead: false,
      signatures: [],
    }));
    const result = attachSignatures({ resolver, contexts: stale, changedFiles: files });
    expect(resolve).not.toHaveBeenCalled();
    expect(result.every((context) => context.signatures.length === 0)).toBe(true);
  });

  it("resolver: a position outside the file or on a non-identifier is null", () => {
    const resolver = new TsMorphResolver(loadProject(repo.dir));
    expect(resolver.resolve("src/screen.ts", 999, 1)).toBeNull();
    expect(resolver.resolve("src/screen.ts", 8, 3)).toBeNull(); // whitespace
    expect(resolver.resolve("README.md", 1, 1)).toBeNull();
  });
});

describe("attachSignatures: cap per file", () => {
  it("stops at maxSignaturesPerFile (20)", () => {
    let next = 0;
    const resolver: SymbolResolver = {
      resolve: () => {
        next++;
        return {
          name: `f${next}`,
          file: "lib.ts",
          startLine: next,
          endLine: next,
          text: `f${next}()`,
        };
      },
    };
    const line = Array.from({ length: 30 }, (_, i) => `f${i}();`).join(" ");
    const context: FileContext = {
      path: "a.ts",
      status: "modified",
      lineCount: 1,
      fullFile: true,
      hunks: [],
      imports: [],
      snippets: [{ startLine: 1, endLine: 1, lines: [{ line: 1, text: line, added: true }] }],
      astMatchesHead: true,
      signatures: [],
      diagnostics: [],
      linkedFiles: [],
    };
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const [result] = attachSignatures({ resolver, contexts: [context], changedFiles: [] });
    vi.restoreAllMocks();
    expect(result?.signatures).toHaveLength(20);
  });
});

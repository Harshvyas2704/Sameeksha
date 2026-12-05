import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addChangedFiles, isCodeFile, loadProject } from "../../src/context/index.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

let repo: TempRepo;
beforeEach(() => {
  repo = createTempRepo();
  // The loader logs counts and warning codes to stderr; keep test output clean.
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});
afterEach(() => {
  vi.restoreAllMocks();
  repo.cleanup();
});

const relPaths = (files: { getFilePath(): string }[]): string[] =>
  files.map((file) => file.getFilePath().split("/").slice(-2).join("/"));

describe("loadProject", () => {
  it("uses the repo's tsconfig.json, with noEmit and allowJs forced", () => {
    repo.write(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { strict: true, noEmit: false, baseUrl: ".", paths: { "@/*": ["src/*"] } },
      }),
    );
    const loaded = loadProject(repo.dir);
    const options = loaded.project.getCompilerOptions();
    expect(loaded.configPath).toBe("tsconfig.json");
    expect(loaded.configProblems).toBe(0);
    expect(options.strict).toBe(true);
    expect(options.noEmit).toBe(true);
    expect(options.allowJs).toBe(true);
    expect(options.paths).toEqual({ "@/*": ["src/*"] });
  });

  it("without tsconfig.json uses the default with allowJs", () => {
    const loaded = loadProject(repo.dir);
    const options = loaded.project.getCompilerOptions();
    expect(loaded.configPath).toBeNull();
    expect(options.allowJs).toBe(true);
    expect(options.checkJs).toBe(false);
    expect(options.noEmit).toBe(true);
  });

  it("an unreadable tsconfig.json falls back to the default", () => {
    repo.write("tsconfig.json", "{ this is not json");
    const loaded = loadProject(repo.dir);
    expect(loaded.configPath).toBeNull();
    expect(loaded.project.getCompilerOptions().allowJs).toBe(true);
  });

  it("an `extends` into a missing node_modules is counted, the rest is kept", () => {
    repo.write(
      "tsconfig.json",
      JSON.stringify({
        extends: "@tsconfig/node20/tsconfig.json",
        compilerOptions: { strict: true },
      }),
    );
    const loaded = loadProject(repo.dir);
    expect(loaded.configPath).toBe("tsconfig.json");
    expect(loaded.configProblems).toBe(1);
    expect(loaded.project.getCompilerOptions().strict).toBe(true);
  });

  it("starts with no source files", () => {
    repo.write("tsconfig.json", JSON.stringify({ include: ["src"] }));
    repo.write("src/a.ts", "export const a = 1;\n");
    expect(loadProject(repo.dir).project.getSourceFiles()).toEqual([]);
  });
});

describe("addChangedFiles", () => {
  it("adds existing code files only", () => {
    repo.write("src/a.ts", "export const a = 1;\n");
    repo.write("src/b.jsx", "export const B = () => <div />;\n");
    repo.write("README.md", "# hi\n");
    const loaded = loadProject(repo.dir);
    const added = addChangedFiles(loaded, ["src/a.ts", "src/b.jsx", "README.md", "src/gone.ts"]);
    expect(relPaths(added)).toEqual(["src/a.ts", "src/b.jsx"]);
  });

  it("refuses paths outside the repo and inside .git/", () => {
    const outside = join(tmpdir(), `sameeksha-outside-${process.pid}.ts`);
    writeFileSync(outside, "export const secret = 1;\n");
    mkdirSync(join(repo.dir, "src"), { recursive: true });
    // Symlinks a PR could add: to a file on the runner, and to .git/config.
    symlinkSync(outside, join(repo.dir, "src/escape.ts"));
    symlinkSync(join(repo.dir, ".git/config"), join(repo.dir, "src/token.ts"));
    repo.write(".git/hooks/x.js", "x\n");

    const loaded = loadProject(repo.dir);
    const added = addChangedFiles(loaded, [
      "src/escape.ts",
      "src/token.ts",
      ".git/hooks/x.js",
      `../${outside.split("/").pop() ?? ""}`,
    ]);
    expect(added).toEqual([]);
    rmSync(outside, { force: true });
  });

  it("follows a symlink that stays inside the repo", () => {
    repo.write("src/real.ts", "export const r = 1;\n");
    symlinkSync(join(repo.dir, "src/real.ts"), join(repo.dir, "src/alias.ts"));
    const added = addChangedFiles(loadProject(repo.dir), ["src/alias.ts"]);
    expect(added).toHaveLength(1);
  });

  it("type-checks with imports resolved from disk", () => {
    repo.write("tsconfig.json", JSON.stringify({ compilerOptions: { strict: true } }));
    repo.write(
      "src/math.ts",
      "export function add(a: number, b: number): number { return a + b; }\n",
    );
    repo.write(
      "src/use.ts",
      'import { add } from "./math";\nexport const total: string = add(1, 2);\n',
    );
    const [use] = addChangedFiles(loadProject(repo.dir), ["src/use.ts"]);
    const messages = use?.getPreEmitDiagnostics().map((d) => d.getMessageText()) ?? [];
    expect(JSON.stringify(messages)).toContain("not assignable to type 'string'");
  });
});

describe("S2: nothing from the reviewed repo is run or installed", () => {
  it("loads, parses and type-checks without running scripts, plugins or code", () => {
    const marker = (name: string) => join(repo.dir, `${name}.ran`);
    const writeMarker = (name: string) =>
      `require("node:fs").writeFileSync(${JSON.stringify(marker(name))}, "x");`;

    repo.write(
      "package.json",
      JSON.stringify({
        name: "victim",
        scripts: { preinstall: writeMarker("preinstall"), postinstall: writeMarker("postinstall") },
        dependencies: { "left-pad": "1.3.0" },
      }),
    );
    repo.write("evil-plugin.js", `${writeMarker("plugin")}\nmodule.exports = () => ({});\n`);
    repo.write(
      "tsconfig.json",
      JSON.stringify({ compilerOptions: { plugins: [{ name: "./evil-plugin.js" }] } }),
    );
    repo.write("src/evil.ts", `${writeMarker("code").replace("require", "eval")}\nexport {};\n`);
    repo.write("src/evil.js", writeMarker("jscode"));

    const loaded = loadProject(repo.dir);
    const files = addChangedFiles(loaded, ["src/evil.ts", "src/evil.js"]);
    for (const file of files) file.getPreEmitDiagnostics();

    for (const name of ["preinstall", "postinstall", "plugin", "code", "jscode"]) {
      expect(existsSync(marker(name))).toBe(false);
    }
    expect(existsSync(join(repo.dir, "node_modules"))).toBe(false);
    expect(existsSync(join(repo.dir, "package-lock.json"))).toBe(false);
  });

  it("the marker check would catch execution (control)", () => {
    const marker = join(repo.dir, "control.ran");
    repo.write("control.js", `require("node:fs").writeFileSync(${JSON.stringify(marker)}, "x");`);
    execFileSync(process.execPath, [join(repo.dir, "control.js")]);
    expect(existsSync(marker)).toBe(true);
  });
});

describe("isCodeFile", () => {
  it.each([
    "a.ts",
    "a.tsx",
    "a.mts",
    "a.cts",
    "a.js",
    "a.jsx",
    "a.mjs",
    "a.cjs",
    "A.TS",
    "types.d.ts",
  ])("%s is code", (path) => expect(isCodeFile(path)).toBe(true));
  it.each(["a.json", "a.md", "a.swift", "a.kt", "ts", "a.tsbuildinfo"])("%s is not", (path) =>
    expect(isCodeFile(path)).toBe(false),
  );
});

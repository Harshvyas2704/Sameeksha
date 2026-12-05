import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildContexts, loadProject } from "../../src/context/index.js";
import { getChangedFiles } from "../../src/git/diff.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

const bigFile = (marker: string): string =>
  [
    'import { helper } from "./helper";',
    ...Array.from({ length: 200 }, (_, i) => `export const a${i} = ${i};`),
    "export function target() {",
    `  return helper("${marker}");`,
    "}",
    ...Array.from({ length: 200 }, (_, i) => `export const b${i} = ${i};`),
    "",
  ].join("\n");

let repo: TempRepo;
beforeEach(() => {
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  repo = createTempRepo();
  repo.write("src/big.ts", bigFile("old"));
  repo.write("notes.md", "# Notes\n");
  repo.commit("base");
  repo.git("switch", "--quiet", "-c", "feature");
  repo.write("src/big.ts", bigFile("new"));
  repo.write("notes.md", "# Notes\nMore.\n");
  repo.commit("feature");
});
afterEach(() => {
  vi.restoreAllMocks();
  repo.cleanup();
});

describe("buildContexts (temp repo)", () => {
  it("builds a context per file from the head text", async () => {
    const files = await getChangedFiles(repo.dir, "main", "feature");
    const contexts = await buildContexts({
      repoDir: repo.dir,
      headRef: "feature",
      files,
      reviewProject: loadProject(repo.dir),
    });
    const big = contexts.find((c) => c.path === "src/big.ts");
    expect(big?.hunks[0]).toMatchObject({ kind: "block", blockName: "target" });
    expect(big?.imports.map((l) => l.line)).toEqual([1]);
    const notes = contexts.find((c) => c.path === "notes.md");
    expect(notes).toMatchObject({ fullFile: true, lineCount: 2 });
  });

  it("falls back to windows when the working tree differs from head", async () => {
    const files = await getChangedFiles(repo.dir, "main", "feature");
    // Uncommitted edit: lines on disk no longer match the diff.
    repo.write("src/big.ts", "// shifted\n" + bigFile("new"));
    const contexts = await buildContexts({
      repoDir: repo.dir,
      headRef: "feature",
      files,
      reviewProject: loadProject(repo.dir),
    });
    const big = contexts.find((c) => c.path === "src/big.ts");
    expect(big?.hunks[0]?.kind).toBe("window");
    // Text still comes from head, so the + line is where the diff says.
    const added = big?.snippets.flatMap((s) => s.lines).filter((l) => l.added);
    expect(added?.map((l) => l.text)).toEqual(['  return helper("new");']);
  });
});

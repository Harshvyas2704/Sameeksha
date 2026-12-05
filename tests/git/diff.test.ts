import { chmodSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getChangedFiles } from "../../src/git/diff.js";
import type { ChangedFile } from "../../src/types.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

const lines = (count: number, prefix: string): string =>
  Array.from({ length: count }, (_, i) => `${prefix} line ${i + 1}`).join("\n") + "\n";

let repo: TempRepo;
let files: ChangedFile[];
const byPath = (path: string): ChangedFile => {
  const file = files.find((f) => f.path === path);
  if (!file) throw new Error(`missing ${path}`);
  return file;
};

beforeAll(async () => {
  repo = createTempRepo();
  repo.write("src/auth.ts", lines(10, "auth"));
  repo.write("remove-me.ts", "export const unused = 1;\n");
  repo.write("rename-me.ts", lines(12, "keep"));
  repo.write("script.sh", "echo hi\n");
  repo.commit("base");

  repo.git("switch", "--quiet", "-c", "feature");
  // Two hunks: change line 3, insert two lines after line 8.
  const auth = lines(10, "auth").split("\n");
  auth[2] = "auth line 3 changed";
  auth.splice(8, 0, "inserted A", "inserted B");
  repo.write("src/auth.ts", auth.join("\n"));
  repo.write("src/new file ü.ts", "export const a = 1;\nexport const b = 2;\n");
  repo.git("rm", "--quiet", "remove-me.ts");
  repo.git("mv", "rename-me.ts", "renamed.ts");
  repo.write("renamed.ts", lines(12, "keep").replace("keep line 6", "keep line 6 edited"));
  repo.write("logo.png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 1, 2, 3]));
  repo.write("empty.ts", "");
  repo.commit("feature work");
  chmodSync(join(repo.dir, "script.sh"), 0o755);
  repo.commit("make executable");

  // main moves on after the branch split: three dots must exclude this.
  repo.git("switch", "--quiet", "main");
  repo.write("main-only.ts", "export const later = true;\n");
  repo.commit("main moves on");

  files = await getChangedFiles(repo.dir, "main", "feature");
});

afterAll(() => repo.cleanup());

describe("getChangedFiles (git diff -U0 base...head)", () => {
  it("lists exactly the files changed on the branch", () => {
    expect(files.map((f) => f.path).sort()).toEqual(
      [
        "empty.ts",
        "logo.png",
        "remove-me.ts",
        "renamed.ts",
        "script.sh",
        "src/auth.ts",
        "src/new file ü.ts",
      ].sort(),
    );
  });

  it("excludes commits made on base after the split (three dots)", () => {
    expect(files.some((f) => f.path === "main-only.ts")).toBe(false);
  });

  it("modified file: two hunks with correct new-file line numbers", () => {
    const auth = byPath("src/auth.ts");
    expect(auth.status).toBe("modified");
    expect(auth.hunks).toHaveLength(2);
    expect([...auth.addedLines]).toEqual([3, 9, 10]);
    expect(auth.hunks[0]?.added).toEqual([{ line: 3, text: "auth line 3 changed" }]);
    expect(auth.hunks[0]?.removed).toEqual([{ line: 3, text: "auth line 3" }]);
    expect(auth.hunks[1]?.added.map((a) => a.text)).toEqual(["inserted A", "inserted B"]);
  });

  it("added file with a space and non-ASCII in its path", () => {
    const added = byPath("src/new file ü.ts");
    expect(added.status).toBe("added");
    expect([...added.addedLines]).toEqual([1, 2]);
  });

  it("deleted file: no + lines", () => {
    const deleted = byPath("remove-me.ts");
    expect(deleted.status).toBe("deleted");
    expect(deleted.addedLines.size).toBe(0);
    expect(deleted.hunks[0]?.removed).toEqual([{ line: 1, text: "export const unused = 1;" }]);
  });

  it("renamed file keeps the old path and only the edited line", () => {
    const renamed = byPath("renamed.ts");
    expect(renamed.status).toBe("renamed");
    expect(renamed.oldPath).toBe("rename-me.ts");
    expect([...renamed.addedLines]).toEqual([6]);
  });

  it("binary file: flagged, no hunks", () => {
    const logo = byPath("logo.png");
    expect(logo).toMatchObject({ status: "added", binary: true, hunks: [] });
  });

  it("mode-only change and empty file: no hunks", () => {
    expect(byPath("script.sh")).toMatchObject({ status: "modified", binary: false, hunks: [] });
    expect(byPath("empty.ts")).toMatchObject({ status: "added", binary: false, hunks: [] });
  });

  it("no changes = empty list", async () => {
    await expect(getChangedFiles(repo.dir, "main", "main")).resolves.toEqual([]);
  });

  it("unknown ref = GIT_BAD_REF", async () => {
    await expect(getChangedFiles(repo.dir, "main", "nope")).rejects.toMatchObject({
      code: "GIT_BAD_REF",
    });
  });

  it("refs with no common history = GIT_FAILED", async () => {
    repo.git("switch", "--quiet", "--orphan", "unrelated");
    repo.write("other.ts", "x\n");
    repo.commit("unrelated root");
    repo.git("switch", "--quiet", "main");
    await expect(getChangedFiles(repo.dir, "main", "unrelated")).rejects.toMatchObject({
      code: "GIT_FAILED",
    });
  });
});

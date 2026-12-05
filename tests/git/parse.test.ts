import { describe, expect, it } from "vitest";
import {
  buildChangedFiles,
  parseFileBlock,
  parseNameStatus,
  splitPatchByFile,
} from "../../src/git/parse.js";
import { GitError } from "../../src/git/run.js";

describe("parseNameStatus", () => {
  it("parses every status, including renames with two paths", () => {
    const output = [
      "A",
      "new.ts",
      "M",
      "src/app.ts",
      "D",
      "old.ts",
      "R087",
      "a/before.ts",
      "a/after.ts",
      "T",
      "link",
      "",
    ].join("\0");
    expect(parseNameStatus(output)).toEqual([
      { status: "added", path: "new.ts" },
      { status: "modified", path: "src/app.ts" },
      { status: "deleted", path: "old.ts" },
      { status: "renamed", oldPath: "a/before.ts", path: "a/after.ts" },
      { status: "modified", path: "link" },
    ]);
  });

  it("keeps paths with spaces, quotes and tabs exactly", () => {
    expect(parseNameStatus('M\0dir/my "file"\twith tab.ts\0')).toEqual([
      { status: "modified", path: 'dir/my "file"\twith tab.ts' },
    ]);
  });

  it("empty output = no files", () => {
    expect(parseNameStatus("")).toEqual([]);
  });

  it("rejects an unknown status", () => {
    expect(() => parseNameStatus("U\0conflict.ts\0")).toThrow(GitError);
  });
});

describe("parseFileBlock", () => {
  it("parses a single hunk with -U0 line numbers", () => {
    const block = [
      "diff --git a/f.ts b/f.ts",
      "index 1..2 100644",
      "--- a/f.ts",
      "+++ b/f.ts",
      "@@ -10,2 +12,3 @@ function logout() {",
      "-old one",
      "-old two",
      "+new one",
      "+new two",
      "+new three",
    ];
    expect(parseFileBlock(block)).toEqual({
      binary: false,
      hunks: [
        {
          oldStart: 10,
          oldLines: 2,
          newStart: 12,
          newLines: 3,
          removed: [
            { line: 10, text: "old one" },
            { line: 11, text: "old two" },
          ],
          added: [
            { line: 12, text: "new one" },
            { line: 13, text: "new two" },
            { line: 14, text: "new three" },
          ],
        },
      ],
    });
  });

  it("defaults a missing count to 1 and handles pure deletions", () => {
    const { hunks } = parseFileBlock(["@@ -3 +3 @@", "-a", "+b", "@@ -8,2 +7,0 @@", "-x", "-y"]);
    expect(hunks.map((h) => [h.oldLines, h.newLines, h.added.length, h.removed.length])).toEqual([
      [1, 1, 1, 1],
      [2, 0, 0, 2],
    ]);
  });

  it("treats header-like content inside a hunk as content", () => {
    const { hunks } = parseFileBlock([
      "--- a/x",
      "+++ b/x",
      "@@ -0,0 +1,3 @@",
      "+++ not a header",
      "+--- not a header either",
      "+@@ -1 +1 @@",
    ]);
    expect(hunks[0]?.added.map((a) => a.text)).toEqual([
      "++ not a header",
      "--- not a header either",
      "@@ -1 +1 @@",
    ]);
  });

  it("skips '\\ No newline at end of file' markers", () => {
    const { hunks } = parseFileBlock([
      "@@ -1 +1 @@",
      "-old",
      "\\ No newline at end of file",
      "+new",
      "\\ No newline at end of file",
    ]);
    expect(hunks[0]?.added).toEqual([{ line: 1, text: "new" }]);
    expect(hunks[0]?.removed).toEqual([{ line: 1, text: "old" }]);
  });

  it("keeps an empty added line", () => {
    const { hunks } = parseFileBlock(["@@ -0,0 +1,2 @@", "+", "+x"]);
    expect(hunks[0]?.added).toEqual([
      { line: 1, text: "" },
      { line: 2, text: "x" },
    ]);
  });

  it("flags binary files", () => {
    const block = [
      "diff --git a/logo.png b/logo.png",
      "new file mode 100644",
      "index 0000000..1",
      "Binary files /dev/null and b/logo.png differ",
    ];
    expect(parseFileBlock(block)).toEqual({ binary: true, hunks: [] });
  });

  it("throws on a truncated hunk", () => {
    expect(() => parseFileBlock(["@@ -1,0 +1,3 @@", "+only one"])).toThrow(GitError);
  });

  it("throws when a hunk line has the wrong prefix", () => {
    expect(() => parseFileBlock(["@@ -1,0 +1,1 @@", "-unexpected removal"])).toThrow(GitError);
  });
});

describe("splitPatchByFile + buildChangedFiles", () => {
  const patch = [
    "diff --git a/a.ts b/a.ts",
    "--- a/a.ts",
    "+++ b/a.ts",
    "@@ -1 +1,2 @@",
    "-x",
    "+y",
    "+diff --git a/fake b/fake",
    "diff --git a/b.ts b/b.ts",
    "deleted file mode 100644",
    "--- a/b.ts",
    "+++ /dev/null",
    "@@ -1,2 +0,0 @@",
    "-gone",
    "-gone too",
    "",
  ].join("\n");

  it("splits on file headers only, not on content that looks like one", () => {
    expect(splitPatchByFile(patch)).toHaveLength(2);
  });

  it("pairs entries with blocks in order", () => {
    const files = buildChangedFiles("M\0a.ts\0D\0b.ts\0", patch);
    expect(files.map((f) => [f.path, f.status, [...f.addedLines]])).toEqual([
      ["a.ts", "modified", [1, 2]],
      ["b.ts", "deleted", []],
    ]);
  });

  it("throws when the file list and patch disagree", () => {
    expect(() => buildChangedFiles("M\0a.ts\0", patch)).toThrow(GitError);
  });
});

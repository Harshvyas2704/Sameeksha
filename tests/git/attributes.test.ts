import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getGeneratedPaths, parseCheckAttr } from "../../src/git/attributes.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

describe("parseCheckAttr", () => {
  it("keeps set and true, drops unset, false and unspecified", () => {
    const output = [
      ["a.ts", "linguist-generated", "set"],
      ["b.ts", "linguist-generated", "true"],
      ["c.ts", "linguist-generated", "unset"],
      ["d.ts", "linguist-generated", "false"],
      ["e.ts", "linguist-generated", "unspecified"],
    ]
      .flat()
      .map((field) => `${field}\0`)
      .join("");
    expect(parseCheckAttr(output)).toEqual(new Set(["a.ts", "b.ts"]));
  });

  it("keeps paths with spaces and newlines exact", () => {
    expect(parseCheckAttr("a b\nc.ts\0linguist-generated\0set\0")).toEqual(new Set(["a b\nc.ts"]));
  });

  it("handles empty output", () => {
    expect(parseCheckAttr("")).toEqual(new Set());
  });

  it("throws on malformed output", () => {
    expect(() => parseCheckAttr("a.ts\0linguist-generated\0")).toThrow(/Unexpected/);
    expect(() => parseCheckAttr("a.ts\0other-attr\0set\0")).toThrow(/Unexpected/);
  });
});

describe("getGeneratedPaths (temp repo)", () => {
  let repo: TempRepo;

  beforeAll(() => {
    repo = createTempRepo();
    repo.write(
      ".gitattributes",
      [
        "src/proto/** linguist-generated",
        "*.pb.ts linguist-generated=true",
        "src/proto/keep.ts -linguist-generated",
        "src/manual/** linguist-generated=false",
        "",
      ].join("\n"),
    );
    // Nested file: git lets the deepest .gitattributes win.
    repo.write("src/nested/.gitattributes", "*.ts linguist-generated\n");
    repo.write("README.md", "base\n");
    repo.commit("base");

    // The PR tries to hide a file by marking it generated. Only the base ref counts.
    repo.git("switch", "--quiet", "-c", "feature");
    repo.write(".gitattributes", "src/evil.ts linguist-generated\n");
    repo.commit("feature");
    // An uncommitted working-tree change must not count either.
    repo.write(".gitattributes", "src/local.ts linguist-generated\n");
  });

  afterAll(() => repo.cleanup());

  const paths = [
    "src/proto/user.ts",
    "src/api/user.pb.ts",
    "src/proto/keep.ts",
    "src/manual/a.ts",
    "src/nested/b.ts",
    "src/evil.ts",
    "src/local.ts",
    "src/app.ts",
    "src/with space.ts",
  ];

  it("returns the paths marked generated in the base ref", async () => {
    const generated = await getGeneratedPaths(repo.dir, "main", paths);
    expect([...generated].sort()).toEqual([
      "src/api/user.pb.ts",
      "src/nested/b.ts",
      "src/proto/user.ts",
    ]);
  });

  it("ignores .gitattributes changes on the PR head and in the working tree", async () => {
    const generated = await getGeneratedPaths(repo.dir, "main", paths);
    expect(generated.has("src/evil.ts")).toBe(false);
    expect(generated.has("src/local.ts")).toBe(false);
  });

  it("returns an empty set for no paths", async () => {
    expect(await getGeneratedPaths(repo.dir, "main", [])).toEqual(new Set());
  });

  it("rejects a bad ref", async () => {
    await expect(getGeneratedPaths(repo.dir, "--output=x", ["a.ts"])).rejects.toMatchObject({
      code: "GIT_BAD_REF",
    });
  });

  it("works when the base has no .gitattributes", async () => {
    const bare = createTempRepo();
    try {
      bare.write("a.ts", "a\n");
      bare.commit("base");
      expect(await getGeneratedPaths(bare.dir, "main", ["a.ts"])).toEqual(new Set());
    } finally {
      bare.cleanup();
    }
  });
});

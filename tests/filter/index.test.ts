import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { filterChangedFiles } from "../../src/filter/index.js";
import { getChangedFiles } from "../../src/git/diff.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

describe("filterChangedFiles (temp repo, end to end)", () => {
  let repo: TempRepo;

  beforeAll(() => {
    repo = createTempRepo();
    repo.write(".gitattributes", "src/proto/** linguist-generated\n");
    repo.write("src/app.ts", "export const a = 1;\n");
    repo.commit("base");

    repo.git("switch", "--quiet", "-c", "feature");
    repo.write("src/app.ts", "export const a = 2;\n");
    repo.write("yarn.lock", "# lock\n");
    repo.write("src/proto/user.ts", "export interface User {}\n");
    repo.write("src/legacy/old.ts", "export const old = 1;\n");
    repo.write("assets/logo.png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]));
    repo.write("android/app/src/main/AndroidManifest.xml", "<manifest />\n");
    repo.commit("feature");
  });

  afterAll(() => repo.cleanup());

  it("applies built-in globs, config ignore and linguist-generated together", async () => {
    const files = await getChangedFiles(repo.dir, "main", "feature");
    const result = await filterChangedFiles({
      repoDir: repo.dir,
      baseRef: "main",
      files,
      config: { ignore: ["src/legacy/**"] },
    });

    expect(result.reviewable.map((file) => file.path).sort()).toEqual([
      "android/app/src/main/AndroidManifest.xml",
      "src/app.ts",
    ]);
    expect(result.skipped).toEqual(
      expect.arrayContaining([
        { path: "yarn.lock", reason: "built-in" },
        { path: "src/proto/user.ts", reason: "linguist-generated" },
        { path: "src/legacy/old.ts", reason: "config-ignore" },
        { path: "assets/logo.png", reason: "binary" },
      ]),
    );
    expect(result.skipped).toHaveLength(4);
  });
});

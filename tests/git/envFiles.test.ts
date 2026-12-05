import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getChangedFiles, getEnvFileChanges } from "../../src/git/diff.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

// S5: .env* files are kept out of the diff by git, and listed by name only.
describe(".env* files in the diff (temp repo)", () => {
  let repo: TempRepo;

  beforeAll(() => {
    repo = createTempRepo();
    repo.write("src/app.ts", "export const a = 1;\n");
    repo.write(".env", "OLD=1\n");
    repo.write(".env.staging", "STAGE=1\n");
    repo.write("rename-me.txt", "NOT_SECRET=1\n");
    repo.commit("base");

    repo.git("switch", "--quiet", "-c", "feature");
    repo.write("src/app.ts", "export const a = 2;\n");
    repo.write(".env", "OLD=1\nNEW=2\n"); // modified
    repo.write("config/.ENV.prod", "PROD=1\n"); // added, nested, uppercase
    repo.write(".envrc", "export X=1\n");
    repo.write(".env.example", "API_KEY=\n");
    repo.git("rm", "--quiet", ".env.staging"); // deleted
    repo.git("mv", "rename-me.txt", ".env.local"); // renamed into a .env name
    repo.write(".env.d/settings.json", "{}\n"); // a folder named .env.d is not an env file
    repo.commit("feature");
  });

  afterAll(() => repo.cleanup());

  it("getChangedFiles leaves every .env* file out", async () => {
    const files = await getChangedFiles(repo.dir, "main", "feature");
    expect(files.map((file) => file.path).sort()).toEqual([
      ".env.d/settings.json",
      "rename-me.txt", // the other side of the rename into .env.local
      "src/app.ts",
    ]);
  });

  it("getEnvFileChanges lists them with their status", async () => {
    const entries = await getEnvFileChanges(repo.dir, "main", "feature");
    expect(entries).toEqual(
      expect.arrayContaining([
        { status: "modified", path: ".env" },
        { status: "added", path: "config/.ENV.prod" },
        { status: "added", path: ".envrc" },
        { status: "added", path: ".env.example" },
        { status: "deleted", path: ".env.staging" },
        { status: "added", path: ".env.local" },
      ]),
    );
    expect(entries).toHaveLength(6);
  });

  it("no .env changes = empty list", async () => {
    await expect(getEnvFileChanges(repo.dir, "main", "main")).resolves.toEqual([]);
  });

  it("bad ref = GIT_BAD_REF", async () => {
    await expect(getEnvFileChanges(repo.dir, "main", "--nope")).rejects.toMatchObject({
      code: "GIT_BAD_REF",
    });
  });
});

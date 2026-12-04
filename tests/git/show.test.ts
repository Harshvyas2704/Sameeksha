import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GitError, readFileAtRef, resolveCommit } from "../../src/git/show.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

let repo: TempRepo;

beforeAll(() => {
  repo = createTempRepo();
  repo.write("docs/notes.md", "base version\n");
  repo.commit("base");
});

afterAll(() => repo.cleanup());

describe("readFileAtRef", () => {
  it("returns the file content at the ref", async () => {
    await expect(readFileAtRef(repo.dir, "main", "docs/notes.md")).resolves.toBe("base version\n");
  });

  it("returns null when the file does not exist at the ref", async () => {
    await expect(readFileAtRef(repo.dir, "main", "missing.md")).resolves.toBeNull();
  });

  it("reads the committed version, not the working tree", async () => {
    repo.write("docs/notes.md", "uncommitted edit\n");
    await expect(readFileAtRef(repo.dir, "main", "docs/notes.md")).resolves.toBe("base version\n");
    repo.git("checkout", "--quiet", "--", "docs/notes.md");
  });
});

describe("resolveCommit", () => {
  it("resolves a branch to a 40-char SHA", async () => {
    await expect(resolveCommit(repo.dir, "main")).resolves.toMatch(/^[0-9a-f]{40}$/);
  });

  it("throws GIT_BAD_REF for an unknown ref", async () => {
    await expect(resolveCommit(repo.dir, "no-such-branch")).rejects.toMatchObject({
      code: "GIT_BAD_REF",
    });
  });

  it.each(["--output=/tmp/x", "-p", "main:secret", "main branch", ""])(
    "rejects option-like or malformed ref %j before running git",
    async (ref) => {
      await expect(resolveCommit(repo.dir, ref)).rejects.toBeInstanceOf(GitError);
    },
  );
});

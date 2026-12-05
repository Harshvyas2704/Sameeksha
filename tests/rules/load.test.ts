import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadRules, RulesError } from "../../src/rules/index.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

const rule = (id: string, layer: string): string =>
  `## ${id}: Title\n- layer: ${layer}\n- severity: WARNING\n\nExplanation.\n`;

// The loader logs counts to stderr; keep test output clean.
beforeEach(() => {
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});
afterEach(() => vi.restoreAllMocks());

describe("loadRules (temp repo)", () => {
  let repo: TempRepo;

  beforeAll(() => {
    repo = createTempRepo();
    repo.write("ai-rules.md", rule("SEC-01", "SECURITY"));
    repo.write("docs/team-rules.md", rule("GEN-01", "GENERAL"));
    repo.commit("base");

    // S3: the PR weakens the rules, and the working tree has an uncommitted edit.
    repo.git("switch", "--quiet", "-c", "feature");
    repo.write("ai-rules.md", rule("GEN-05", "GENERAL"));
    repo.commit("feature: replace rules");
    repo.write("ai-rules.md", "## broken\n");
  });

  afterAll(() => repo.cleanup());

  it("reads the rules from the base ref, not the PR head or working tree (S3)", async () => {
    const rules = await loadRules({ repoDir: repo.dir, baseRef: "main", path: "ai-rules.md" });
    expect(rules.map((r) => r.id)).toEqual(["SEC-01"]);
  });

  it("uses the configured path", async () => {
    const rules = await loadRules({
      repoDir: repo.dir,
      baseRef: "main",
      path: "docs/team-rules.md",
    });
    expect(rules.map((r) => r.id)).toEqual(["GEN-01"]);
  });

  it("a missing file = no rules", async () => {
    await expect(
      loadRules({ repoDir: repo.dir, baseRef: "main", path: "nope.md" }),
    ).resolves.toEqual([]);
  });

  it("an invalid file at the base ref throws RulesError with the path", async () => {
    const bad = createTempRepo();
    try {
      bad.write("ai-rules.md", rule("SEC-01", "API"));
      bad.commit("bad rules");
      await expect(
        loadRules({ repoDir: bad.dir, baseRef: "main", path: "ai-rules.md" }),
      ).rejects.toThrow(
        /ai-rules\.md is invalid:\n {2}- line 1: SEC-01: layer API needs the ID prefix API-/,
      );
    } finally {
      bad.cleanup();
    }
  });

  it("rejects a path outside the repo", async () => {
    await expect(
      loadRules({ repoDir: repo.dir, baseRef: "main", path: "../secrets.md" }),
    ).rejects.toBeInstanceOf(RulesError);
  });

  it("rejects a bad ref", async () => {
    await expect(
      loadRules({ repoDir: repo.dir, baseRef: "--nope", path: "ai-rules.md" }),
    ).rejects.toMatchObject({ code: "GIT_BAD_REF" });
  });
});

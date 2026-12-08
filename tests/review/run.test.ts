import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderError } from "../../src/providers/errors.js";
import { PR_TOO_LARGE_SUMMARY, runReview } from "../../src/review/run.js";
import { RulesError } from "../../src/rules/index.js";
import type { Comment } from "../../src/types.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";
import { FakeProvider } from "./fakeProvider.js";

const RULES = `# AI Review Rules

## SEC-02: Store tokens in secure storage
- layer: SECURITY
- severity: BLOCKER
- detect: AsyncStorage

Tokens go in Keychain.
`;

const comment = (overrides: Partial<Comment> = {}): Comment => ({
  path: "src/auth.ts",
  quote: 'await AsyncStorage.setItem("token", token);',
  line: 2,
  severity: "BLOCKER",
  layer: "SECURITY",
  ruleId: "SEC-02",
  title: "Token stored unencrypted",
  body: "AsyncStorage is plain text.",
  fixType: "GUIDE",
  fixSteps: ["Use Keychain."],
  ...overrides,
});

let repo: TempRepo;
beforeEach(() => {
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  repo = createTempRepo();
  repo.write("ai-rules.md", RULES);
  repo.write("src/auth.ts", "export async function save(token: string) {\n  return token;\n}\n");
  repo.write("src/other.ts", "export const other = 1;\n");
  repo.commit("base");
  repo.git("switch", "--quiet", "-c", "feature");
  repo.write(
    "src/auth.ts",
    [
      "export async function save(token: string) {",
      '  await AsyncStorage.setItem("token", token);',
      "  return token;",
      "}",
      "",
    ].join("\n"),
  );
  repo.write("src/other.ts", "export const other = 2;\n");
  repo.write(".env", "API_KEY=secret\n");
  repo.write("yarn.lock", "# lock\n");
  repo.commit("feature");
});
afterEach(() => {
  vi.restoreAllMocks();
  repo.cleanup();
});

const run = (provider: FakeProvider | (() => never)) =>
  runReview({
    repoDir: repo.dir,
    baseRef: "main",
    headRef: "feature",
    createProvider: typeof provider === "function" ? provider : () => provider,
  });

describe("runReview", () => {
  it("runs the whole pipeline and maps comments to + lines", async () => {
    const provider = new FakeProvider([
      [comment({ line: 3 }), comment({ quote: "nowhere();", title: "Lost" })],
    ]);
    const report = await run(provider);

    expect(report.status).toBe("reviewed");
    expect(report.summary).toBe("Batch 1 summary.");
    // The line was off by one; the quote put it back on the + line.
    expect(report.comments).toEqual([comment()]);
    expect(report.notes.map((n) => n.title)).toEqual(["Lost"]);
    expect(report.findings.map((f) => f.path)).toEqual([".env"]);
    expect(report.skippedFiles).toEqual(
      expect.arrayContaining([
        { path: "yarn.lock", reason: "built-in" },
        { path: ".env", reason: "env-file" },
      ]),
    );
    expect(report.layers).toContain("SECURITY");
    expect(report.stats).toMatchObject({
      changedFiles: 4,
      reviewedFiles: 2,
      rulesSent: 1,
      batches: 1,
      batchesReviewed: 1,
      droppedComments: 1,
      headCheckedOut: true,
    });
  });

  it("sends base-branch rules in the system prompt and code in the user prompt", async () => {
    const provider = new FakeProvider([[]]);
    await run(provider);
    const [prompt] = provider.prompts;
    expect(prompt?.system).toContain("SEC-02: Store tokens in secure storage");
    expect(prompt?.user).toContain(`<<CODE_${prompt?.nonce} file="src/auth.ts"`);
    // S5: the .env file never reaches the model.
    expect(prompt?.user).not.toContain("API_KEY");
  });

  it("missing key: skipped with a reason, code findings still reported (R1)", async () => {
    const report = await run(() => {
      throw new ProviderError("AI_NO_KEY", "no key");
    });
    expect(report).toMatchObject({
      status: "skipped",
      skipCode: "AI_NO_KEY",
      skipReason: "GEMINI_API_KEY is not set",
    });
    expect(report.findings).toHaveLength(1);
  });

  it("AI failure on the first batch → skipped; on a later batch → partial, earlier comments kept", async () => {
    expect(await run(new FakeProvider(["AI_TIMEOUT"]))).toMatchObject({
      status: "skipped",
      skipCode: "AI_TIMEOUT",
    });

    // A tiny budget on the base branch forces one batch per file (estimates: 65 and 48 tokens).
    repo.git("switch", "--quiet", "main");
    repo.write(".github/sameeksha.yml", "limits:\n  tokenBudget: 80\n");
    repo.commit("small budget");
    repo.git("switch", "--quiet", "feature");
    repo.git("rebase", "--quiet", "main");

    const provider = new FakeProvider([[comment()], "AI_RATE_LIMITED"]);
    const report = await run(provider);
    expect(report.stats.batches).toBe(2);
    expect(report).toMatchObject({
      status: "partial",
      skipCode: "AI_RATE_LIMITED",
      summary: "Batch 1 summary.",
    });
    expect(report.comments).toHaveLength(1);
  });

  it("more batches than maxBatches → PR_TOO_LARGE, no AI call", async () => {
    repo.git("switch", "--quiet", "main");
    repo.write(".github/sameeksha.yml", "limits:\n  tokenBudget: 80\n  maxBatches: 1\n");
    repo.commit("tight limits");
    repo.git("switch", "--quiet", "feature");
    repo.git("rebase", "--quiet", "main");

    const provider = new FakeProvider();
    const report = await run(provider);
    expect(report).toMatchObject({
      status: "skipped",
      skipCode: "PR_TOO_LARGE",
      summary: PR_TOO_LARGE_SUMMARY,
    });
    expect(provider.prompts).toHaveLength(0);
  });

  it("nothing reviewable → no AI call", async () => {
    const provider = new FakeProvider();
    const report = await runReview({
      repoDir: repo.dir,
      baseRef: "main",
      headRef: "main",
      createProvider: () => provider,
    });
    expect(report).toMatchObject({ status: "reviewed", summary: "No reviewable changes." });
    expect(provider.prompts).toHaveLength(0);
  });

  it("notes when the working tree is not at head", async () => {
    repo.git("switch", "--quiet", "main");
    const report = await run(new FakeProvider([[]]));
    expect(report.stats.headCheckedOut).toBe(false);
  });

  it("invalid rules on the base branch throw RulesError", async () => {
    repo.git("switch", "--quiet", "main");
    repo.write("ai-rules.md", "## Broken heading\n");
    repo.commit("break rules");
    await expect(run(new FakeProvider())).rejects.toBeInstanceOf(RulesError);
  });
});

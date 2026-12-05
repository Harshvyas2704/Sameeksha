// S5: the contents of .env* files are never read. If any git output or any fs read
// in the pipeline touches them, these tests fail.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const gitOutputs: string[] = [];
const fsReads: string[] = [];

/** fs accepts strings, Buffers, URLs and file descriptors as the path argument. */
function pathOf(target: unknown): string {
  if (typeof target === "string") return target;
  if (target instanceof URL) return target.pathname;
  if (Buffer.isBuffer(target)) return target.toString("utf8");
  return `<${typeof target}>`;
}

vi.mock("../../src/git/run.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/git/run.js")>();
  const runGitWithInput = async (repoDir: string, args: string[], input: string) => {
    const stdout = await actual.runGitWithInput(repoDir, args, input);
    gitOutputs.push(stdout);
    return stdout;
  };
  return {
    ...actual,
    runGitWithInput,
    runGit: (repoDir: string, args: string[]) => runGitWithInput(repoDir, args, ""),
  };
});

// Record every path the code under test reads through fs (the test helper only writes).
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  const record =
    <A extends unknown[], R>(read: (...args: A) => R) =>
    (...args: A): R => {
      fsReads.push(pathOf(args[0]));
      return read(...args);
    };
  return {
    ...actual,
    readFileSync: record(actual.readFileSync),
    readFile: record(actual.readFile),
    openSync: record(actual.openSync),
    createReadStream: record(actual.createReadStream),
  };
});
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    readFile: (...args: Parameters<typeof actual.readFile>) => {
      fsReads.push(pathOf(args[0]));
      return actual.readFile(...args);
    },
    open: (...args: Parameters<typeof actual.open>) => {
      fsReads.push(pathOf(args[0]));
      return actual.open(...args);
    },
  };
});

const { filterChangedFiles, findEnvFiles } = await import("../../src/filter/index.js");
const { getChangedFiles } = await import("../../src/git/diff.js");
const { createTempRepo } = await import("../helpers/tempRepo.js");

const CANARY = "CANARY_SECRET_7f3a91";

describe("S5: .env contents are never read", () => {
  const repo = createTempRepo();

  beforeAll(() => {
    repo.write("src/app.ts", "export const a = 1;\n");
    repo.write(".env.staging", `OLD_${CANARY}=1\n`);
    repo.commit("base");
    repo.git("switch", "--quiet", "-c", "feature");
    repo.write("src/app.ts", "export const a = 2;\n");
    repo.write(".env", `API_KEY=${CANARY}\n`);
    repo.write("config/.env.prod", `DB_PASSWORD=${CANARY}\n`);
    repo.write(".env.example", `API_KEY=${CANARY}\n`);
    repo.write(".env.staging", `NEW_${CANARY}=2\n`);
    repo.commit("feature");
    gitOutputs.length = 0;
    fsReads.length = 0;
  });

  afterAll(() => repo.cleanup());

  it("runs the whole filter pipeline without the secret appearing anywhere", async () => {
    const files = await getChangedFiles(repo.dir, "main", "feature");
    const filtered = await filterChangedFiles({
      repoDir: repo.dir,
      baseRef: "main",
      files,
      config: { ignore: [] },
    });
    const env = await findEnvFiles({ repoDir: repo.dir, baseRef: "main", headRef: "feature" });

    // The pipeline did call git, and the env files were found by name.
    expect(gitOutputs.length).toBeGreaterThan(0);
    expect(env.findings.map((finding) => finding.path).sort()).toEqual([
      ".env",
      ".env.staging",
      "config/.env.prod",
    ]);
    expect(filtered.reviewable.map((file) => file.path)).toEqual(["src/app.ts"]);

    // Nothing the code saw or returned holds the secret.
    for (const output of gitOutputs) expect(output).not.toContain(CANARY);
    const results = JSON.stringify({ files, filtered, env }, (_key, value: unknown) =>
      value instanceof Set ? [...(value as Set<unknown>)] : value,
    );
    expect(results).not.toContain(CANARY);

    // And no .env file was opened through fs.
    expect(fsReads.filter((path) => /\.env/i.test(path))).toEqual([]);
  });

  it("the canary check would catch a leak (control)", async () => {
    const { runGit } = await import("../../src/git/run.js");
    await runGit(repo.dir, ["show", "feature:.env"]);
    expect(gitOutputs.some((output) => output.includes(CANARY))).toBe(true);
  });
});

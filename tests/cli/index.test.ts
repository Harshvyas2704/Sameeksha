import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCli, type CliDeps } from "../../src/cli/index.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";
import { FakeProvider } from "../review/fakeProvider.js";

let repo: TempRepo;
let out: string;
let err: string;

beforeEach(() => {
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  repo = createTempRepo();
  repo.write("src/a.ts", "export const a = 1;\n");
  repo.commit("base");
  repo.git("switch", "--quiet", "-c", "feature");
  repo.write("src/a.ts", "export const a = 2;\nsave();\n");
  repo.commit("feature");
  out = "";
  err = "";
});
afterEach(() => {
  vi.restoreAllMocks();
  repo.cleanup();
});

const deps = (provider = new FakeProvider([[]]), cwd = repo.dir): Partial<CliDeps> => ({
  cwd,
  stdout: (text) => {
    out += text;
  },
  stderr: (text) => {
    err += text;
  },
  createProvider: () => provider,
});

describe("runCli", () => {
  it("--help and no arguments print usage, exit 0", async () => {
    expect(await runCli(["--help"], deps())).toBe(0);
    expect(await runCli([], deps())).toBe(0);
    expect(out).toContain("Usage: sameeksha review");
  });

  it("bad arguments exit 2", async () => {
    expect(await runCli(["review"], deps())).toBe(2);
    expect(err).toContain("Missing --base");
    expect(await runCli(["deploy", "--base", "main"], deps())).toBe(2);
    expect(await runCli(["review", "--base", "main", "--nope"], deps())).toBe(2);
  });

  it("--json prints the report and exits 0", async () => {
    const provider = new FakeProvider([
      [
        {
          path: "src/a.ts",
          quote: "save();",
          line: 2,
          severity: "WARNING",
          layer: "GENERAL",
          ruleId: null,
          title: "Unawaited promise",
          body: "save() is not awaited.",
          // A fix keeps it from being dropped as an opinion by the critic (D4).
          fixType: "GUIDE",
          fixSteps: ["Await save()."],
        },
      ],
    ]);
    expect(
      await runCli(["review", "--base", "main", "--head", "feature", "--json"], deps(provider)),
    ).toBe(0);
    const report = JSON.parse(out) as {
      schemaVersion: number;
      status: string;
      comments: unknown[];
    };
    expect(report).toMatchObject({ schemaVersion: 0, status: "reviewed" });
    expect(report.comments).toHaveLength(1);
  });

  it("pretty output groups comments by file", async () => {
    const provider = new FakeProvider([
      [
        {
          path: "src/a.ts",
          quote: "save();",
          line: 2,
          severity: "BLOCKER",
          layer: "GENERAL",
          ruleId: null,
          title: "Crash",
          body: "Boom.",
          fixType: "COMMIT",
          fixCode: "await save();",
        },
      ],
    ]);
    expect(await runCli(["review", "--base", "main", "--head", "feature"], deps(provider))).toBe(0);
    expect(out).toContain("src/a.ts\n  🛑 L2 BLOCKER Crash");
    expect(out).toContain("Suggested change:\n       await save();");
  });

  it("an AI failure still exits 0 with a skip message (R1)", async () => {
    expect(
      await runCli(
        ["review", "--base", "main", "--head", "feature"],
        deps(new FakeProvider(["AI_TIMEOUT"])),
      ),
    ).toBe(0);
    expect(out).toContain("Sameeksha skipped: Gemini did not answer in time");
  });

  it("a bad ref or no repo exits 1 with a clear message", async () => {
    expect(await runCli(["review", "--base", "nope"], deps())).toBe(1);
    expect(err).toContain("Git ref not found: nope");
    const empty = mkdtempSync(join(tmpdir(), "sameeksha-norepo-"));
    try {
      expect(await runCli(["review", "--base", "main"], deps(undefined, empty))).toBe(1);
      expect(err).toContain("Not inside a git repository");
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it("an unexpected error exits 1 without echoing its message (R2, S1)", async () => {
    const boom = {
      name: "fake",
      review: () => Promise.reject(new Error("SECRET_CODE_IN_MESSAGE")),
    };
    expect(
      await runCli(["review", "--base", "main", "--head", "feature"], {
        ...deps(),
        createProvider: () => boom,
      }),
    ).toBe(1);
    expect(err).toContain("unexpected error (Error)");
    expect(err).not.toContain("SECRET_CODE_IN_MESSAGE");
  });

  it("--model overrides the config model for this run", async () => {
    const models: string[] = [];
    const capture = (): Partial<CliDeps> => ({
      ...deps(),
      createProvider: (config) => {
        models.push(config.model);
        return new FakeProvider([[]]);
      },
    });
    const args = ["review", "--base", "main", "--head", "feature"];
    expect(await runCli([...args, "--model", "gemini-2.5-flash"], capture())).toBe(0);
    expect(await runCli(args, capture())).toBe(0);
    expect(models).toEqual(["gemini-2.5-flash", "gemini-flash-latest"]);
  });

  it("--model must be a model ID: it ends up in the request path", async () => {
    for (const bad of ["../models/x", "a/b", "-x", "gemini flash", "x".repeat(101)]) {
      err = "";
      expect(await runCli(["review", "--base", "main", `--model=${bad}`], deps())).toBe(2);
      expect(err).toContain("--model must be a model ID");
    }
    expect(await runCli(["--help"], deps())).toBe(0);
    expect(out).toContain("--model <id>");
  });
});

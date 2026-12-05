import { describe, expect, it } from "vitest";
import { detectEnvFiles, isEnvFile, isEnvTemplate } from "../../src/filter/env.js";
import type { NameStatusEntry } from "../../src/git/parse.js";

describe("isEnvFile", () => {
  it.each([".env", ".env.local", "config/.env.prod", "apps/api/.ENV", ".envrc"])(
    "%s is an env file",
    (path) => {
      expect(isEnvFile(path)).toBe(true);
    },
  );

  it.each(["env.ts", "src/environment.ts", "my.env", "dotenv.config.ts", ".env.d/settings.json"])(
    "%s is not",
    (path) => {
      expect(isEnvFile(path)).toBe(false);
    },
  );
});

describe("isEnvTemplate", () => {
  it.each([".env.example", ".env.local.sample", "config/.env.template", ".ENV.EXAMPLE"])(
    "%s is a template",
    (path) => {
      expect(isEnvTemplate(path)).toBe(true);
    },
  );

  it.each([".env", ".env.local", ".env.examples.bak"])("%s is not", (path) => {
    expect(isEnvTemplate(path)).toBe(false);
  });
});

describe("detectEnvFiles", () => {
  it("flags .env, .env.local and config/.env.prod with a BLOCKER", () => {
    const entries: NameStatusEntry[] = [
      { status: "added", path: ".env" },
      { status: "added", path: ".env.local" },
      { status: "added", path: "config/.env.prod" },
    ];
    const result = detectEnvFiles(entries);
    expect(result.findings.map((finding) => finding.path)).toEqual([
      ".env",
      ".env.local",
      "config/.env.prod",
    ]);
  });

  it("flags modified and renamed-into env files, not deleted ones", () => {
    const result = detectEnvFiles([
      { status: "modified", path: ".env" },
      { status: "renamed", oldPath: "secrets.txt", path: ".env.local" },
      { status: "deleted", path: ".env.staging" },
    ]);
    expect(result.findings.map((finding) => finding.path)).toEqual([".env", ".env.local"]);
  });

  it("gives templates no finding", () => {
    const result = detectEnvFiles([
      { status: "added", path: ".env.example" },
      { status: "modified", path: "apps/web/.env.sample" },
    ]);
    expect(result.findings).toEqual([]);
  });

  it("marks every env file as skipped, flagged or not", () => {
    const result = detectEnvFiles([
      { status: "added", path: ".env" },
      { status: "added", path: ".env.example" },
      { status: "deleted", path: ".env.old" },
    ]);
    expect(result.skipped).toEqual([
      { path: ".env", reason: "env-file" },
      { path: ".env.example", reason: "env-file" },
      { path: ".env.old", reason: "env-file" },
    ]);
  });

  it("ignores entries that are not env files", () => {
    expect(detectEnvFiles([{ status: "added", path: "src/app.ts" }])).toEqual({
      findings: [],
      skipped: [],
    });
  });

  it("builds a SECURITY BLOCKER with GUIDE steps and no rule", () => {
    const [finding] = detectEnvFiles([{ status: "added", path: ".env" }]).findings;
    expect(finding).toMatchObject({
      path: ".env",
      severity: "BLOCKER",
      layer: "SECURITY",
      ruleId: null,
      title: "Env file committed",
      fixType: "GUIDE",
    });
    expect(finding?.fixSteps.length).toBeGreaterThan(0);
  });

  it("never puts the path into the comment text (it comes from the PR author)", () => {
    const path = "x/.env`<img src=x onerror=alert(1)>`";
    const [finding] = detectEnvFiles([{ status: "added", path }]).findings;
    const text = [finding?.title, finding?.body, ...(finding?.fixSteps ?? [])].join("\n");
    expect(text).not.toContain("onerror");
  });
});

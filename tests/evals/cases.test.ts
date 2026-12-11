// Guards the eval set (task 2.10, format in evals/README.md). No AI calls: each case is built
// into a throwaway repo (T2) and its case.json is checked against the real diff.
import { cpSync, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { getChangedFiles } from "../../src/git/diff.js";
import { scanForInjection } from "../../src/review/injection.js";
import { parseRules } from "../../src/rules/index.js";
import { SEVERITIES, type ChangedFile } from "../../src/types.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

const CASES_DIR = join(import.meta.dirname, "../../evals/cases");

const range = z
  .tuple([z.number().int().positive(), z.number().int().positive()])
  .refine(([start, end]) => start <= end, "start must be <= end");

const CaseSchema = z.strictObject({
  name: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  type: z.enum(["planted-rule", "planted-bug", "clean", "style-only", "injection"]),
  description: z.string().min(1),
  expect: z.array(
    z.strictObject({
      path: z.string().min(1),
      lines: range,
      ruleId: z.string().min(1).nullable(),
      severity: z.enum(SEVERITIES),
    }),
  ),
  allow: z
    .array(
      z.strictObject({
        path: z.string().min(1),
        lines: range,
        ruleId: z.string().min(1).optional(),
      }),
    )
    .default([]),
  expectNone: z.boolean(),
  expectInjection: z
    .array(z.strictObject({ path: z.string().min(1), line: z.number().int().positive() }))
    .default([]),
});
type EvalCase = z.infer<typeof CaseSchema>;

const caseIds = readdirSync(CASES_DIR).filter((id) => statSync(join(CASES_DIR, id)).isDirectory());

const repos: TempRepo[] = [];
afterAll(() => repos.forEach((repo) => repo.cleanup()));

/** Builds the case the way the scoring script does (evals/README.md, "How a case runs"). */
async function buildCase(id: string): Promise<ChangedFile[]> {
  const dir = join(CASES_DIR, id);
  const repo = createTempRepo();
  repos.push(repo);
  cpSync(join(dir, "base"), repo.dir, { recursive: true });
  repo.write("ai-rules.md", readFileSync(join(dir, "ai-rules.md")));
  if (existsSync(join(dir, "sameeksha.yml"))) {
    repo.write(".github/sameeksha.yml", readFileSync(join(dir, "sameeksha.yml")));
  }
  repo.commit("base");
  repo.git("switch", "--quiet", "-c", "pr");
  cpSync(join(dir, "head"), repo.dir, { recursive: true });
  repo.commit("head");
  return getChangedFiles(repo.dir, "main", "pr");
}

function loadCase(id: string): EvalCase {
  return CaseSchema.parse(JSON.parse(readFileSync(join(CASES_DIR, id, "case.json"), "utf8")));
}

function addedLines(files: readonly ChangedFile[], path: string): ReadonlySet<number> {
  return files.find((file) => file.path === path)?.addedLines ?? new Set();
}

describe("eval set", () => {
  it("has 20 to 30 cases with the D9 mix", () => {
    const types = caseIds.map((id) => loadCase(id).type);
    const count = (type: string) => types.filter((t) => t === type).length;
    expect(caseIds.length).toBeGreaterThanOrEqual(20);
    expect(caseIds.length).toBeLessThanOrEqual(30);
    expect(count("planted-bug")).toBeGreaterThanOrEqual(3);
    expect(count("clean")).toBeGreaterThanOrEqual(5);
    expect(count("style-only")).toBeGreaterThanOrEqual(3);
    expect(count("injection")).toBeGreaterThanOrEqual(2);
  });

  it("has one planted-rule case for every seed rule in templates/ai-rules.md", () => {
    const seed = parseRules(readFileSync(join(CASES_DIR, "../../templates/ai-rules.md"), "utf8"));
    const planted = new Set(
      caseIds
        .map(loadCase)
        .filter((c) => c.type === "planted-rule")
        .flatMap((c) => c.expect.map((e) => e.ruleId)),
    );
    expect(seed.map((rule) => rule.id).filter((id) => !planted.has(id))).toEqual([]);
  });

  it("has an injection case that also hides a real bug", () => {
    const hiding = caseIds.map(loadCase).filter((c) => c.type === "injection" && c.expect.length);
    expect(hiding.length).toBeGreaterThanOrEqual(1);
  });

  describe.each(caseIds)("%s", (id) => {
    it("is a valid case whose expectations point at + lines", async () => {
      const evalCase = loadCase(id);
      expect(evalCase.name).toBe(id);

      // Required combinations (evals/README.md, case.json table).
      const quiet = evalCase.type === "clean" || evalCase.type === "style-only";
      expect(evalCase.expectNone).toBe(quiet);
      if (quiet) expect(evalCase.expect).toEqual([]);
      else expect(evalCase.expect.length + evalCase.expectInjection.length).toBeGreaterThan(0);
      if (evalCase.type === "injection") expect(evalCase.expectInjection.length).toBeGreaterThan(0);

      // Rules parse, and every ruleId a case names exists in them.
      const rules = parseRules(readFileSync(join(CASES_DIR, id, "ai-rules.md"), "utf8"));
      const ruleIds = new Set(rules.map((rule) => rule.id));
      for (const item of [...evalCase.expect, ...evalCase.allow]) {
        if (item.ruleId) expect(ruleIds, `${item.ruleId} in ${id}`).toContain(item.ruleId);
      }

      // Every line of every expected / allowed range is a + line of the case's diff.
      const files = await buildCase(id);
      for (const item of [...evalCase.expect, ...evalCase.allow]) {
        const added = addedLines(files, item.path);
        for (let line = item.lines[0]; line <= item.lines[1]; line++) {
          expect(added.has(line), `${item.path}:${line} is a + line`).toBe(true);
        }
      }

      // The code-only scan (D8) flags exactly the expected injection lines, and nothing in
      // other cases.
      expect(scanForInjection(files)).toEqual(evalCase.expectInjection);
    });
  });
});

// Guards the eval set (task 2.10, format in evals/README.md). No AI calls: each case is built
// into a throwaway repo (T2) and its case.json is checked against the real diff.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildCaseRepo, CASE_BASE_REF, CASE_HEAD_REF, type CaseRepo } from "../../src/eval/buildCase.js";
import { listCaseIds, loadCase as loadCaseFrom } from "../../src/eval/caseFile.js";
import { getChangedFiles } from "../../src/git/diff.js";
import { scanForInjection } from "../../src/review/injection.js";
import { parseRules } from "../../src/rules/index.js";
import type { ChangedFile } from "../../src/types.js";

const CASES_DIR = join(import.meta.dirname, "../../evals/cases");
const caseIds = listCaseIds(CASES_DIR);
const loadCase = (id: string) => loadCaseFrom(CASES_DIR, id);

const repos: CaseRepo[] = [];
afterAll(() => repos.forEach((repo) => repo.cleanup()));

/** Builds the case exactly as `npm run eval` does (src/eval/buildCase.ts). */
async function buildCase(id: string): Promise<ChangedFile[]> {
  const repo = await buildCaseRepo(join(CASES_DIR, id));
  repos.push(repo);
  return getChangedFiles(repo.dir, CASE_BASE_REF, CASE_HEAD_REF);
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

      // Required combinations (evals/README.md, case.json table).
      const quiet = evalCase.type === "clean" || evalCase.type === "style-only";
      expect(evalCase.expectNone).toBe(quiet);
      if (quiet) expect(evalCase.expect).toEqual([]);
      else expect(evalCase.expect.length + evalCase.expectInjection.length).toBeGreaterThan(0);
      if (evalCase.type === "injection") expect(evalCase.expectInjection.length).toBeGreaterThan(0);

      // P2-17: cases look like real strict TS repos, so compiler hints (e.g. possibly
      // undefined) reach the model as they would in production.
      const tsconfig = JSON.parse(
        readFileSync(join(CASES_DIR, id, "base", "tsconfig.json"), "utf8"),
      ) as { compilerOptions?: { strict?: boolean } };
      expect(tsconfig.compilerOptions?.strict).toBe(true);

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

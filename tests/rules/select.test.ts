import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIG } from "../../src/config/index.js";
import { getChangedFiles } from "../../src/git/diff.js";
import { selectRulesForChanges } from "../../src/rules/select.js";
import type { Layer, Rule } from "../../src/types.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

const rule = (id: string, layer: Layer): Rule => ({
  id,
  title: "T",
  layer,
  severity: "WARNING",
  detect: [],
  status: "active",
  body: "B.",
  line: 1,
});

beforeEach(() => {
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});
afterEach(() => vi.restoreAllMocks());

describe("selectRulesForChanges (temp repo)", () => {
  let repo: TempRepo;

  beforeAll(() => {
    repo = createTempRepo();
    repo.write(
      "src/screens/Home.ts",
      [
        'import { useNavigation } from "@react-navigation/native";',
        "",
        "export const n = 1;",
        "",
      ].join("\n"),
    );
    repo.commit("base");
    repo.git("switch", "--quiet", "-c", "feature");
    // The changed line itself mentions no layer; only the file's import does.
    repo.write(
      "src/screens/Home.ts",
      [
        'import { useNavigation } from "@react-navigation/native";',
        "",
        "export const n = 2;",
        "",
      ].join("\n"),
    );
    repo.commit("feature");
  });

  afterAll(() => repo.cleanup());

  const rules = [rule("NAV-01", "NAVIGATION"), rule("UI-01", "UI"), rule("GEN-01", "GENERAL")];

  it("detects layers from the file's imports at head", async () => {
    const files = await getChangedFiles(repo.dir, "main", "feature");
    const result = await selectRulesForChanges({
      repoDir: repo.dir,
      headRef: "feature",
      files,
      rules,
      config: {
        layers: DEFAULT_CONFIG.layers,
        limits: { ...DEFAULT_CONFIG.limits, ruleFilterThreshold: 1 },
      },
    });
    expect(result.layers).toEqual(["NAVIGATION", "GENERAL"]);
    expect(result.rules.map((r) => r.id)).toEqual(["NAV-01", "GEN-01"]);
  });

  it("below the threshold, sends every active rule", async () => {
    const files = await getChangedFiles(repo.dir, "main", "feature");
    const result = await selectRulesForChanges({
      repoDir: repo.dir,
      headRef: "feature",
      files,
      rules,
      config: DEFAULT_CONFIG,
    });
    expect(result.rules.map((r) => r.id)).toEqual(["NAV-01", "UI-01", "GEN-01"]);
  });

  it("no files: GENERAL only", async () => {
    const result = await selectRulesForChanges({
      repoDir: repo.dir,
      headRef: "feature",
      files: [],
      rules,
      config: {
        layers: DEFAULT_CONFIG.layers,
        limits: { ...DEFAULT_CONFIG.limits, ruleFilterThreshold: 1 },
      },
    });
    expect(result).toEqual({ layers: ["GENERAL"], rules: [rules[2]] });
  });
});

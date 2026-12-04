import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  ConfigError,
  DEFAULT_CONFIG,
  loadConfig,
  parseConfig,
  type Config,
} from "../../src/config/index.js";
import { createTempRepo, type TempRepo } from "../helpers/tempRepo.js";

// The config loader logs warnings to stderr; capture them instead of printing.
let stderrLines: string[] = [];
beforeEach(() => {
  stderrLines = [];
  vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    stderrLines.push(String(chunk));
    return true;
  });
});
afterEach(() => vi.restoreAllMocks());

function expectConfigError(yamlText: string, ...fragments: string[]): void {
  let caught: unknown;
  try {
    parseConfig(yamlText);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ConfigError);
  for (const fragment of fragments) {
    expect((caught as Error).message).toContain(fragment);
  }
}

describe("parseConfig: defaults and merging", () => {
  it("empty file = defaults", () => {
    expect(parseConfig("")).toEqual(DEFAULT_CONFIG);
  });

  it("comments only = defaults", () => {
    expect(parseConfig("# nothing here yet\n")).toEqual(DEFAULT_CONFIG);
  });

  it("merges a partial file over the defaults", () => {
    const config = parseConfig(
      [
        "model: gemini-2.5-flash",
        "ignore:",
        '  - "src/generated/**"',
        "layers:",
        "  NAVIGATION:",
        '    add: ["router.push", "expo-router"]',
        "limits:",
        "  tokenBudget: 30000",
      ].join("\n"),
    );
    const expected: Config = {
      ...DEFAULT_CONFIG,
      model: "gemini-2.5-flash",
      ignore: ["src/generated/**"],
      layers: { ...DEFAULT_CONFIG.layers, NAVIGATION: { add: ["router.push", "expo-router"] } },
      limits: { ...DEFAULT_CONFIG.limits, tokenBudget: 30000 },
    };
    expect(config).toEqual(expected);
  });

  it("does not mutate the defaults", () => {
    const before = structuredClone(DEFAULT_CONFIG);
    const config = parseConfig("layers:\n  UI:\n    add: [Pressable]\nlimits:\n  maxBatches: 9\n");
    config.ignore.push("mutated/**");
    expect(DEFAULT_CONFIG).toEqual(before);
  });
});

describe("parseConfig: clear errors", () => {
  it("wrong type names the field", () => {
    expectConfigError("limits:\n  tokenBudget: big\n", "limits.tokenBudget");
  });

  it("unknown key (typo) is an error, not ignored", () => {
    expectConfigError("limits:\n  tokenbudget: 30000\n", "limits", "tokenbudget");
  });

  it("unknown layer is an error", () => {
    expectConfigError("layers:\n  DATABASE:\n    add: [prisma]\n", "layers");
  });

  it("invalid enum value names the field", () => {
    expectConfigError("dataPolicy: public\n", "dataPolicy");
  });

  it("negative or zero limits are rejected", () => {
    expectConfigError("limits:\n  maxBatches: 0\n", "limits.maxBatches");
  });

  it("model ID with path characters is rejected", () => {
    expectConfigError("model: ../../v1/other\n", "model");
  });

  it("rulesFile outside the repo is rejected", () => {
    expectConfigError("rulesFile: ../secrets.md\n", "rulesFile");
    expectConfigError("rulesFile: /etc/passwd\n", "rulesFile");
  });

  it("invalid YAML reports the line number", () => {
    expectConfigError("model: ok\nlimits:\n  tokenBudget: [1, 2\n", ".github/sameeksha.yml:");
  });

  it("duplicate keys are an error", () => {
    expectConfigError("verifier: true\nverifier: false\n", "invalid YAML");
  });
});

describe("debugPrompts (S9)", () => {
  it("is honored when dataPolicy is internal", () => {
    expect(parseConfig("dataPolicy: internal\ndebugPrompts: true\n").debugPrompts).toBe(true);
  });

  it("is forced off when dataPolicy is client, with a warning", () => {
    const config = parseConfig("dataPolicy: client\ndebugPrompts: true\n");
    expect(config.debugPrompts).toBe(false);
    expect(stderrLines.join("")).toContain("code=DEBUG_PROMPTS_REQUIRES_INTERNAL");
  });

  it("is forced off when dataPolicy is not set (default is client)", () => {
    expect(parseConfig("debugPrompts: true\n").debugPrompts).toBe(false);
  });
});

describe("loadConfig from a git ref (S3)", () => {
  let repo: TempRepo;

  beforeAll(() => {
    repo = createTempRepo();
    repo.write("readme.md", "base\n");
    repo.commit("base without config");
    repo.git("branch", "no-config");
    repo.write(".github/sameeksha.yml", "limits:\n  tokenBudget: 1000\n");
    repo.commit("add config");
    repo.git("switch", "--quiet", "-c", "pr-branch");
    repo.write(".github/sameeksha.yml", "limits:\n  tokenBudget: 99999\n");
    repo.commit("PR tries to raise its own budget");
    // An uncommitted edit in the working tree must not be read either.
    repo.write(".github/sameeksha.yml", "limits:\n  tokenBudget: 5\n");
  });

  afterAll(() => repo.cleanup());

  it("missing file at the base ref = defaults", async () => {
    await expect(loadConfig({ repoDir: repo.dir, baseRef: "no-config" })).resolves.toEqual(
      DEFAULT_CONFIG,
    );
  });

  it("reads the base ref, not the PR head or the working tree", async () => {
    const config = await loadConfig({ repoDir: repo.dir, baseRef: "main" });
    expect(config.limits.tokenBudget).toBe(1000);
  });

  it("an unknown base ref is an error", async () => {
    await expect(
      loadConfig({ repoDir: repo.dir, baseRef: "does-not-exist" }),
    ).rejects.toMatchObject({ code: "GIT_BAD_REF" });
  });

  it("a path outside the repo is rejected", async () => {
    await expect(
      loadConfig({ repoDir: repo.dir, baseRef: "main", path: "../outside.yml" }),
    ).rejects.toBeInstanceOf(ConfigError);
  });
});

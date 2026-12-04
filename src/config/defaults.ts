// Every default and limit lives here, and nowhere else (RULES R6).
import type { Config } from "./schema.js";

/** Where the project repo keeps its config, read from the base ref (S3). */
export const CONFIG_PATH = ".github/sameeksha.yml";

export const DEFAULT_CONFIG: Config = {
  // D1: the model ID is configuration. This is only the fallback alias when a repo sets none.
  model: "gemini-flash-latest",
  // Stricter policy by default: free-tier keys and debugPrompts need an explicit opt-in.
  dataPolicy: "client",
  rulesFile: "ai-rules.md",
  ignore: [],
  layers: {
    SECURITY: { add: [] },
    API: { add: [] },
    UI: { add: [] },
    NAVIGATION: { add: [] },
    GENERAL: { add: [] },
  },
  limits: {
    tokenBudget: 26000,
    maxBatches: 5,
    maxWarningsInline: 3,
    maxBlockersInline: 10,
    ruleFilterThreshold: 25,
    maxReviewsPerPrPerDay: 20,
  },
  verifier: true,
  debugPrompts: false,
};

/** Internal limits that are not user-configurable. */
export const GIT_TIMEOUT_MS = 30_000;
export const GIT_MAX_OUTPUT_BYTES = 50 * 1024 * 1024;

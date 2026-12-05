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

/**
 * D3: files never sent for review. A repo's `ignore` globs are added to these, never replace them.
 * Matched case-insensitively (logo.PNG, Build/), with dotfiles included (.next/).
 */
export const BUILT_IN_SKIP_GLOBS: readonly string[] = [
  // Lockfiles
  "**/*.lock", // yarn.lock, Podfile.lock, Gemfile.lock, Cargo.lock, composer.lock, poetry.lock
  "**/package-lock.json",
  "**/npm-shrinkwrap.json",
  "**/pnpm-lock.yaml",
  "**/bun.lockb",
  "**/go.sum",
  // Build output and vendored native code
  "**/build/**",
  "**/dist/**",
  "**/out/**",
  "**/coverage/**",
  "**/.next/**",
  "**/Pods/**",
  "**/*.pbxproj",
  // Minified files, source maps, snapshots
  "**/*.min.*",
  "**/*.map",
  "**/__snapshots__/**",
  "**/*.snap",
  // Images, fonts, video
  "**/*.{png,jpg,jpeg,gif,webp,bmp,ico,svg,heic,avif,tif,tiff,psd}",
  "**/*.{ttf,otf,woff,woff2,eot}",
  "**/*.{mp4,mov,avi,mkv,webm,m4v}",
  // Generated code
  "**/*.generated.*",
];

/**
 * D3: security-relevant files that are always reviewed. Nothing skips them: not the built-in
 * list, not `ignore`, not `linguist-generated`. Matched case-sensitively, as the platforms do.
 */
export const ALWAYS_REVIEW_GLOBS: readonly string[] = ["**/AndroidManifest.xml", "**/Info.plist"];

/**
 * `.env*` files ending in one of these are committed on purpose with placeholder values,
 * so they get no BLOCKER. Their contents are still never read (S5). Compared lowercased.
 */
export const ENV_TEMPLATE_SUFFIXES: readonly string[] = [".example", ".sample", ".template"];

/** Internal limits that are not user-configurable. */
export const GIT_TIMEOUT_MS = 30_000;
export const GIT_MAX_OUTPUT_BYTES = 50 * 1024 * 1024;

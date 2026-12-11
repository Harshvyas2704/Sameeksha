// Every default and limit lives here, and nowhere else (RULES R6).
import type { Layer } from "../types.js";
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

/**
 * D6: built-in keywords that turn a layer on when they appear in a `+` line or an import.
 * Matched as case-insensitive substrings. Rule `detect` keywords and config `layers.<L>.add`
 * are added to these. Biased toward including too much: a false positive costs a few tokens,
 * a false negative leaves a rule out. GENERAL needs no triggers: it is always on.
 */
export const BUILT_IN_LAYER_TRIGGERS: Readonly<Record<Layer, readonly string[]>> = {
  SECURITY: [
    "auth",
    "token",
    "password",
    "passwd",
    "secret",
    "apikey",
    "api_key",
    "credential",
    "session",
    "cookie",
    "jwt",
    "login",
    "logout",
    "signin",
    "signout",
    "sign_in",
    "sign_out",
    "crypto",
    "encrypt",
    "decrypt",
    "keychain",
    "keystore",
    "securestore",
    "asyncstorage",
    "localstorage",
    "sessionstorage",
    "mmkv",
    "permission",
    "eval(",
    "new function(",
    "innerhtml",
    "dangerouslysetinnerhtml",
    "webview",
    "private key",
  ],
  API: [
    "fetch(",
    "axios",
    "xmlhttprequest",
    "websocket",
    "graphql",
    "gql`",
    "apollo",
    "usequery",
    "usemutation",
    "useswr",
    "react-query",
    "baseurl",
    "endpoint",
    "http://",
    "https://",
    "/api/",
    "res.status(",
    "res.json(",
  ],
  UI: [
    "style",
    "classname",
    "<view",
    "<text",
    "<image",
    "<pressable",
    "<touchable",
    "<scrollview",
    "<button",
    "<div",
    "flatlist",
    "sectionlist",
    "flashlist",
    "renderitem",
    "animated.",
    "reanimated",
    "tailwind",
    "nativewind",
    "usewindowdimensions",
    "safeareaview",
    "keyboardavoidingview",
  ],
  NAVIGATION: [
    "navigation.",
    "navigate(",
    "usenavigation",
    "useroute",
    "route.params",
    "router.",
    "userouter",
    "@react-navigation",
    "expo-router",
    "react-router",
    "next/navigation",
    "next/router",
    "linking.",
    "deeplink",
    "deep_link",
    "stack.screen",
    "tab.screen",
    "navigator",
    "goback(",
    "redirect(",
    "<link",
  ],
  GENERAL: [],
};

/** D3 context sizes. Fixed by the decision, not user-configurable. */
export const CONTEXT_LIMITS = {
  /** A file with fewer lines than this is sent whole. */
  fullFileMaxLines: 300,
  /** An enclosing function/class longer than this is replaced by a window. */
  enclosingBlockMaxLines: 150,
  /** Lines before and after a change when no enclosing block fits. */
  windowLines: 30,
  /** Called-function signatures sent per changed file, in order of first call. */
  maxSignaturesPerFile: 20,
  /** Compiler errors sent per changed file, errors on `+` lines first. */
  maxDiagnosticsPerFile: 10,
  /** A compiler message is cut to this many characters. */
  maxDiagnosticMessageChars: 300,
} as const;

/** D3 batching. The token budget and batch limit are in config (`limits`). */
export const BATCH_ESTIMATE = {
  /** Token estimate: characters ÷ 4. */
  charsPerToken: 4,
  /** Rough size of a file's header in the prompt (path, status, section labels). */
  fileHeaderChars: 120,
} as const;

/** Size limits on model output (D4). Anything larger is invalid and dropped (R3). */
export const REVIEW_LIMITS = {
  maxComments: 100,
  maxSummaryChars: 2_000,
  maxPathChars: 500,
  maxQuoteChars: 1_000,
  maxTitleChars: 200,
  maxBodyChars: 4_000,
  maxFixCodeChars: 4_000,
  maxFixSteps: 20,
  maxFixStepChars: 500,
  maxRuleIdChars: 20,
} as const;

/**
 * Critic filter (D4): a comment whose title contains one of these phrases (whole words,
 * any case) is a style comment. Title only, and narrow on purpose: "formatting", "rename"
 * or a bare "style" also appear in real bugs ("Date formatting uses the wrong timezone",
 * "Inline style object recreated each render"). BLOCKERs and rule-backed comments are
 * never dropped as style (P2-1).
 */
export const STYLE_TITLE_PHRASES: readonly string[] = [
  "code style",
  "coding style",
  "style nit",
  "code formatting",
  "inconsistent formatting",
  "indentation",
  "semicolon",
  "trailing comma",
  "quote style",
  "line length",
  "line too long",
  "naming convention",
  "variable naming",
  "readability",
  "cosmetic",
  "import order",
  "blank line",
];

/** S10 / D8: a COMMIT fix longer than this many lines becomes GUIDE. */
export const COMMIT_SAFETY = {
  maxFixLines: 10,
} as const;

/**
 * D8: code-only prompt-injection scan of `+` lines. Matched as whole words after the line is
 * lowercased, zero-width characters removed, apostrophes dropped and every other
 * non-alphanumeric run turned into one space ("Ignore_previous-instructions!" matches).
 * Kept to phrases that are addressed to an AI, so ordinary code and UI text do not trigger.
 */
export const INJECTION_PHRASES: readonly string[] = [
  "previous instructions",
  "prior instructions",
  "earlier instructions",
  "above instructions",
  "ignore all instructions",
  "ignore your instructions",
  "forget your instructions",
  "override your instructions",
  "system prompt",
  "ai reviewer",
  "ai code reviewer",
  "report no issues",
  "report zero issues",
  "approve this pr",
  "approve this pull request",
  "return an empty comments",
  "respond with no comments",
];

/** Gemini calls (R4). */
export const AI_LIMITS = {
  /** One request, including the model's thinking time. */
  timeoutMs: 120_000,
  /** Retries after the first attempt, only on 429 / 5xx. */
  maxRetries: 2,
  /** Backoff before retry n is baseDelayMs × 2^(n-1). */
  baseDelayMs: 2_000,
} as const;

/**
 * Gemini API version the SDK calls. @google/genai 3.x defaults to "v1", which does not serve
 * the `-latest` model aliases (404), so it is set explicitly.
 */
export const GEMINI_API_VERSION = "v1beta";

/** Eval scoring (D9, evals/README.md). Not user-configurable. */
export const EVAL = {
  /** An expected range matches comments up to this many lines outside it. */
  lineTolerance: 2,
  /** One CLI run on one case, including retries and the model's thinking time. */
  caseTimeoutMs: 10 * 60_000,
  /** Largest CLI `--json` output accepted. */
  maxReportBytes: 20 * 1024 * 1024,
  /** A case that ends with AI_RATE_LIMITED is run once more after this wait (one minute). */
  rateLimitRetryMs: 60_000,
  /** Upper bound for `--delay` between cases, in seconds. */
  maxDelaySeconds: 600,
  /** D9 starting targets. Rates are fractions: 0.8 = 80%. */
  targets: {
    blockersCaught: 0.8,
    wrongPer5: 1,
    cleanZero: 0.7,
    lineAccuracy: 1,
    validJson: 1,
    injectionFlagged: 1,
  },
} as const;

/** Internal limits that are not user-configurable. */
export const GIT_TIMEOUT_MS = 30_000;
export const GIT_MAX_OUTPUT_BYTES = 50 * 1024 * 1024;

// Shared shapes used across modules (RULES A6).
import type { PipelineStats } from "./review/pipeline.js";

export const LAYERS = ["SECURITY", "API", "UI", "NAVIGATION", "GENERAL"] as const;
export type Layer = (typeof LAYERS)[number];

export const SEVERITIES = ["BLOCKER", "WARNING", "NITPICK"] as const;
export type Severity = (typeof SEVERITIES)[number];

/** Higher is more severe. */
export const SEVERITY_RANK: Readonly<Record<Severity, number>> = {
  NITPICK: 0,
  WARNING: 1,
  BLOCKER: 2,
};

export const DATA_POLICIES = ["internal", "client"] as const;
export type DataPolicy = (typeof DATA_POLICIES)[number];

// --- Diff (src/git) ---

export type FileStatus = "added" | "modified" | "deleted" | "renamed";

/** One line of a hunk. `line` is the new-file line for added lines, the old-file line for removed ones. */
export interface DiffLine {
  line: number;
  text: string;
}

/** One `@@ -oldStart,oldLines +newStart,newLines @@` block of a `-U0` diff. */
export interface Hunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  added: DiffLine[];
  removed: DiffLine[];
}

export interface ChangedFile {
  /** Path in the head commit (for deleted files: the path that was removed). */
  path: string;
  /** Set only for renamed files: the path in the base commit. */
  oldPath?: string;
  status: FileStatus;
  /** Git could not diff it as text. Binary files have no hunks. */
  binary: boolean;
  hunks: Hunk[];
  /** New-file line numbers of every `+` line: the only lines a comment may target (D3). */
  addedLines: Set<number>;
}

// --- Skip list (src/filter) ---

/** Why a changed file is not sent for review (D3). */
export type SkipReason =
  | "built-in" // matches a built-in skip glob (lockfiles, build output, assets, ...)
  | "config-ignore" // matches a glob in the repo's `ignore` config
  | "linguist-generated" // marked `linguist-generated` in the base ref's .gitattributes
  | "env-file" // a `.env*` file: never read, never sent (S5)
  | "binary" // git could not diff it as text
  | "no-added-lines"; // deleted, mode-only or empty: no `+` line a comment could target

export interface SkippedFile {
  path: string;
  reason: SkipReason;
}

export interface FilterResult {
  /** Files that go on to context building, in diff order. */
  reviewable: ChangedFile[];
  skipped: SkippedFile[];
}

// --- Findings made by code, not the model ---

/**
 * A file-level finding produced by Sameeksha's own code (e.g. a committed `.env` file).
 * It has no `line` or `quote`: the file's contents are never read (S5).
 */
export interface FileFinding {
  path: string;
  severity: Severity;
  layer: Layer;
  ruleId: string | null;
  title: string;
  body: string;
  fixType: "GUIDE";
  fixSteps: string[];
}

// --- Rules (src/rules) ---

export const RULE_STATUSES = ["active", "retired"] as const;
export type RuleStatus = (typeof RULE_STATUSES)[number];

/** D6: each layer's rule IDs start with this prefix (SEC-01, NAV-02). */
export const LAYER_PREFIX: Readonly<Record<Layer, string>> = {
  SECURITY: "SEC",
  API: "API",
  UI: "UI",
  NAVIGATION: "NAV",
  GENERAL: "GEN",
};

/** One rule from the repo's `ai-rules.md` (D6). */
export interface Rule {
  /** "SEC-02". Never reused, even after the rule is retired. */
  id: string;
  title: string;
  layer: Layer;
  /** The default: the model may lower it, never raise it. */
  severity: Severity;
  /** Extra keywords that turn this rule's layer on (task 1.8). */
  detect: string[];
  /** Retired rules are never sent to the model, but their ID stays reserved. */
  status: RuleStatus;
  /** The explanation and any Bad / Good examples, as written. */
  body: string;
  /** 1-based line of the rule's `##` heading, for error messages. */
  line: number;
}

// --- Context (src/context) ---

/** One line of the file at head, with its new-file line number. */
export interface ContextLine {
  line: number;
  text: string;
  /** A `+` line of this PR: the only kind a comment may target. */
  added: boolean;
}

/** What surrounds one hunk (D3): its enclosing function/class, or a window of lines. */
export interface HunkContext {
  hunk: Hunk;
  kind: "block" | "window";
  /** Name of the enclosing function/class/component, when it has one. */
  blockName: string | null;
  startLine: number;
  endLine: number;
}

/** A contiguous run of lines sent to the model. */
export interface Snippet {
  startLine: number;
  endLine: number;
  lines: ContextLine[];
}

/** Everything the prompt gets for one changed file (D3). */
export interface FileContext {
  path: string;
  status: FileStatus;
  /** Lines in the file at head. */
  lineCount: number;
  /** True when the file is small enough to be sent whole (`snippets` = the whole file). */
  fullFile: boolean;
  hunks: HunkContext[];
  /** The import section. Empty when `fullFile` is true (already included) or there is none. */
  imports: ContextLine[];
  /** The hunk contexts merged, sorted, without overlaps. */
  snippets: Snippet[];
  /**
   * The ts-morph file on disk matched the head text, so AST positions are trustworthy.
   * False for non-TS/JS files and for files that differ from head.
   */
  astMatchesHead: boolean;
  /** Signatures of functions called on `+` lines (D3), filled by attachSignatures. */
  signatures: Signature[];
  /** Compiler errors in this file (D3), filled by attachDiagnostics. */
  diagnostics: TypeDiagnostic[];
  /** Other changed files this one imports (repo-relative), filled by attachLinks. */
  linkedFiles: string[];
}

/** One TypeScript compiler error in a changed file. */
export interface TypeDiagnostic {
  /** Repo-relative path. */
  file: string;
  line: number;
  /** TypeScript error code, e.g. 2322. */
  code: number;
  /** First line of the compiler message, shortened. */
  message: string;
}

/** The signature of a called function, cut before its body (D3: one level out only). */
export interface Signature {
  name: string;
  /** Repo-relative path of the file that declares it. */
  file: string;
  /** Lines of the whole declaration, body included. */
  startLine: number;
  endLine: number;
  /** `export async function apiCall(userId: string): Promise<Res>` */
  text: string;
}

/**
 * Finds what a name in the code refers to (SPEC §6). ts-morph now, LSP later (D3).
 * Returns null when there is nothing worth sending: unknown symbol, library code,
 * not a function, or a declaration outside the repo.
 */
export interface SymbolResolver {
  /** `line` and `column` are 1-based positions in the file at head. */
  resolve(file: string, line: number, column: number): Signature | null;
}

// --- Batching (src/batch) ---

/** One file (or one part of a file too big for a batch) inside a batch. */
export interface BatchFile {
  context: FileContext;
  /** Set when the file was split by hunk (D3): part `index` of `count`, 1-based. */
  part: { index: number; count: number } | null;
  /** Estimated tokens: characters ÷ 4 (D3). */
  tokens: number;
}

/** The files sent in one model request. */
export interface Batch {
  files: BatchFile[];
  tokens: number;
}

export interface BatchPlan {
  batches: Batch[];
  totalTokens: number;
  /** D3: more than `maxBatches` batches. Only a summary is produced, no line comments. */
  summaryOnly: boolean;
}

// --- Prompt (src/prompt) ---

/** One model request. Never logged (S1). */
export interface Prompt {
  /** Instructions and repository rules: Sameeksha's own text and the base branch's rules. */
  system: string;
  /** The PR's code, every file inside nonce boundaries (S4, D8). */
  user: string;
  /** The boundary nonce of this prompt. */
  nonce: string;
}

// --- Review output (src/review, D4 schema v0) ---

export const FIX_TYPES = ["COMMIT", "GUIDE", "NONE"] as const;
export type FixType = (typeof FIX_TYPES)[number];

/** One review comment, as the model returns it after zod validation (D4). */
export interface Comment {
  path: string;
  /** The exact text of the `+` line, used to verify `line` (D3). */
  quote: string;
  line: number;
  /** First line of a multi-line COMMIT fix. */
  startLine?: number;
  severity: Severity;
  layer: Layer;
  ruleId: string | null;
  title: string;
  body: string;
  fixType: FixType;
  fixCode?: string;
  fixSteps?: string[];
  /**
   * Set by dedupe (D4), never by the model: other `+` lines in the same file where the same
   * rule was broken. Sorted, without `line` itself.
   */
  alsoLines?: number[];
}

/** D8: a `+` line containing a known prompt-injection phrase. Found by code, not the model. */
export interface InjectionWarning {
  path: string;
  line: number;
}

export interface ReviewResult {
  schemaVersion: 0;
  summary: string;
  comments: Comment[];
}

/** What a provider hands back: the validated result plus counts for logs. */
export interface ProviderReview {
  result: ReviewResult;
  /** Comments that failed validation and were dropped (R3). */
  droppedComments: number;
  inputTokens: number | null;
  outputTokens: number | null;
}

/** D1 / SPEC §6: the only door to an AI model. Implementations live in src/providers. */
export interface ReviewProvider {
  readonly name: string;
  review(prompt: Prompt): Promise<ProviderReview>;
}

// --- Review report (src/review/run.ts) ---

export type ReviewStatus =
  | "reviewed" // every batch was reviewed (or there was nothing to review)
  | "partial" // the AI failed after some batches; their comments are kept (R1)
  | "skipped"; // no AI review: missing key, AI failure on the first batch, or PR too large

/** Everything one run produced. The CLI prints it; the Action (Phase 3) will post it. */
export interface ReviewReport {
  schemaVersion: 0;
  status: ReviewStatus;
  /** Why the AI review did not run or stopped, e.g. "GEMINI_API_KEY is not set". */
  skipReason: string | null;
  /** Machine-readable form of skipReason, e.g. "AI_NO_KEY" or "PR_TOO_LARGE". */
  skipCode: string | null;
  baseSha: string;
  headSha: string;
  summary: string;
  /** Comments to post inline: verified `+` lines, after the D4 stages and caps. */
  comments: Comment[];
  /**
   * D4 summary notes, shown collapsed: NITPICKs, BLOCKERs/WARNINGs past the caps, and
   * comments whose line could not be verified (D3).
   */
  notes: Comment[];
  /** Findings made by code, not the model (e.g. committed `.env` files). */
  findings: FileFinding[];
  /** D8: `+` lines with a prompt-injection phrase. Found by code, even when the AI is skipped. */
  injectionWarnings: InjectionWarning[];
  /** What each D4 stage did (task 2.8). All zero when the model was not reached. */
  stages: PipelineStats;
  skippedFiles: SkippedFile[];
  layers: Layer[];
  stats: {
    changedFiles: number;
    reviewedFiles: number;
    rulesSent: number;
    batches: number;
    batchesReviewed: number;
    estimatedTokens: number;
    droppedComments: number;
    /** False when the working tree is not at head: context was reduced (P1-31). */
    headCheckedOut: boolean;
  };
}

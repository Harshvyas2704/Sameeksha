// Shared shapes used across modules (RULES A6).

export const LAYERS = ["SECURITY", "API", "UI", "NAVIGATION", "GENERAL"] as const;
export type Layer = (typeof LAYERS)[number];

export const SEVERITIES = ["BLOCKER", "WARNING", "NITPICK"] as const;
export type Severity = (typeof SEVERITIES)[number];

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

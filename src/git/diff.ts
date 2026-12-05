import type { ChangedFile } from "../types.js";
import { buildChangedFiles, parseNameStatus, type NameStatusEntry } from "./parse.js";
import { GitError, runGit } from "./run.js";
import { resolveCommit } from "./show.js";

// Pinned so the reviewed repo's or the developer's git config cannot change the output.
// Both diff runs use exactly these options, which keeps their file order identical.
const STABLE_DIFF_OPTIONS = [
  "--no-color",
  "--no-ext-diff", // never run an external diff program
  "--no-textconv", // never run a textconv filter
  "--no-relative",
  "--find-renames",
  "--ignore-submodules",
  "-O/dev/null", // ignore diff.orderFile
  "--src-prefix=a/",
  "--dst-prefix=b/",
];

// Non-ASCII paths stay readable instead of being octal-escaped.
const GIT_CONFIG = ["-c", "core.quotePath=false"];

// S5: any file whose name starts with ".env", in any folder, any case. `top` makes it
// repo-root relative, `glob` keeps `*` inside one folder name.
const ENV_FILES = "**/.env*";
const ENV_PATHSPEC_MAGIC = "top,glob,icase";
const WITHOUT_ENV_FILES = ["--", `:(${ENV_PATHSPEC_MAGIC},exclude)${ENV_FILES}`];
const ONLY_ENV_FILES = ["--", `:(${ENV_PATHSPEC_MAGIC})${ENV_FILES}`];

/**
 * Changes on `head` since it split from `base` (`git diff -U0 base...head`, D3).
 * Commits added to `base` after the split are not included.
 * `.env*` files are left out by git itself, so their contents never reach this process (S5).
 * List them with getEnvFileChanges.
 */
export async function getChangedFiles(
  repoDir: string,
  baseRef: string,
  headRef: string,
): Promise<ChangedFile[]> {
  const base = await resolveCommit(repoDir, baseRef);
  const head = await resolveCommit(repoDir, headRef);
  const range = `${base}...${head}`;

  let nameStatus: string;
  let patch: string;
  try {
    [nameStatus, patch] = await Promise.all([
      runGit(repoDir, [
        ...GIT_CONFIG,
        "diff",
        ...STABLE_DIFF_OPTIONS,
        "--name-status",
        "-z",
        range,
        ...WITHOUT_ENV_FILES,
      ]),
      runGit(repoDir, [
        ...GIT_CONFIG,
        "diff",
        ...STABLE_DIFF_OPTIONS,
        "-U0",
        range,
        ...WITHOUT_ENV_FILES,
      ]),
    ]);
  } catch {
    // e.g. no merge base between the refs. The raw error is dropped: it can quote repo content.
    throw new GitError("GIT_FAILED", "git diff failed");
  }
  return buildChangedFiles(nameStatus, patch);
}

/**
 * Names and statuses of the `.env*` files changed between `base` and `head`.
 * Name-status output only: no contents are read (S5).
 */
export async function getEnvFileChanges(
  repoDir: string,
  baseRef: string,
  headRef: string,
): Promise<NameStatusEntry[]> {
  const base = await resolveCommit(repoDir, baseRef);
  const head = await resolveCommit(repoDir, headRef);
  let nameStatus: string;
  try {
    nameStatus = await runGit(repoDir, [
      ...GIT_CONFIG,
      "diff",
      ...STABLE_DIFF_OPTIONS,
      "--name-status",
      "-z",
      `${base}...${head}`,
      ...ONLY_ENV_FILES,
    ]);
  } catch {
    throw new GitError("GIT_FAILED", "git diff failed");
  }
  return parseNameStatus(nameStatus);
}

import type { ChangedFile } from "../types.js";
import { buildChangedFiles } from "./parse.js";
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

/**
 * Changes on `head` since it split from `base` (`git diff -U0 base...head`, D3).
 * Commits added to `base` after the split are not included.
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
      ]),
      runGit(repoDir, [...GIT_CONFIG, "diff", ...STABLE_DIFF_OPTIONS, "-U0", range]),
    ]);
  } catch {
    // e.g. no merge base between the refs. The raw error is dropped: it can quote repo content.
    throw new GitError("GIT_FAILED", "git diff failed");
  }
  return buildChangedFiles(nameStatus, patch);
}

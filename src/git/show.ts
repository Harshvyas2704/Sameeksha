import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { GIT_MAX_OUTPUT_BYTES, GIT_TIMEOUT_MS } from "../config/defaults.js";

const execFileAsync = promisify(execFile);

export class GitError extends Error {
  readonly code: "GIT_BAD_REF" | "GIT_FAILED";
  constructor(code: GitError["code"], message: string) {
    super(message);
    this.name = "GitError";
    this.code = code;
  }
}

// Branch names, tags, SHAs, HEAD~1, origin/main. Rejects leading "-" (option injection),
// whitespace and ":" (which would change the meaning of "<ref>:<path>").
const REF_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_./~^@{}-]*$/;

function runGit(repoDir: string, args: string[]): Promise<{ stdout: string }> {
  // execFile, not a shell: arguments are passed as-is and never interpreted (S2).
  return execFileAsync("git", args, {
    cwd: repoDir,
    encoding: "utf8",
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: GIT_MAX_OUTPUT_BYTES,
    // Never pop up a pager or credential prompt.
    env: { ...process.env, GIT_PAGER: "cat", GIT_TERMINAL_PROMPT: "0" },
  });
}

/** Resolves a ref to a commit SHA, or throws GIT_BAD_REF. */
export async function resolveCommit(repoDir: string, ref: string): Promise<string> {
  if (!REF_PATTERN.test(ref)) {
    throw new GitError("GIT_BAD_REF", "Invalid git ref");
  }
  try {
    const { stdout } = await runGit(repoDir, [
      "rev-parse",
      "--verify",
      "--quiet",
      `${ref}^{commit}`,
    ]);
    return stdout.trim();
  } catch {
    throw new GitError("GIT_BAD_REF", `Git ref not found: ${ref}`);
  }
}

/**
 * Reads a file as it exists at `ref` (S3: config and rules come from the base ref,
 * never from the working tree or the PR head). Returns null if the file is not there.
 * `path` must already be validated as repo-relative.
 */
export async function readFileAtRef(
  repoDir: string,
  ref: string,
  path: string,
): Promise<string | null> {
  const commit = await resolveCommit(repoDir, ref);
  const object = `${commit}:${path}`;
  try {
    await runGit(repoDir, ["cat-file", "-e", object]);
  } catch {
    return null;
  }
  try {
    const { stdout } = await runGit(repoDir, ["cat-file", "blob", object]);
    return stdout;
  } catch {
    throw new GitError("GIT_FAILED", `Could not read ${path} at ${ref}`);
  }
}

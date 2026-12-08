import { GitError, runGit } from "./run.js";

export { GitError } from "./run.js";

// Branch names, tags, SHAs, HEAD~1, origin/main. Rejects leading "-" (option injection),
// whitespace and ":" (which would change the meaning of "<ref>:<path>").
const REF_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_./~^@{}-]*$/;

/** Resolves a ref to a commit SHA, or throws GIT_BAD_REF. */
export async function resolveCommit(repoDir: string, ref: string): Promise<string> {
  if (!REF_PATTERN.test(ref)) {
    throw new GitError("GIT_BAD_REF", "Invalid git ref");
  }
  try {
    const stdout = await runGit(repoDir, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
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
    const stdout = await runGit(repoDir, ["cat-file", "blob", object]);
    return stdout;
  } catch {
    throw new GitError("GIT_FAILED", `Could not read ${path} at ${ref}`);
  }
}

/** The top folder of the git repo that contains `dir`. Throws GIT_FAILED outside a repo. */
export async function findRepoRoot(dir: string): Promise<string> {
  try {
    return (await runGit(dir, ["rev-parse", "--show-toplevel"])).trim();
  } catch {
    throw new GitError("GIT_FAILED", "Not inside a git repository");
  }
}

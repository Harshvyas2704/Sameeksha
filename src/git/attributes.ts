import { GitError, runGitWithInput } from "./run.js";
import { resolveCommit } from "./show.js";

const ATTRIBUTE = "linguist-generated";

/**
 * Returns the paths marked `linguist-generated` (or `=true`) by the `.gitattributes` files
 * of the **base** ref. A PR cannot mark its own files as generated to hide them from review
 * (same reasoning as S3). Git applies its own rules: nested `.gitattributes`, the deepest match wins.
 */
export async function getGeneratedPaths(
  repoDir: string,
  baseRef: string,
  paths: readonly string[],
): Promise<Set<string>> {
  if (paths.length === 0) return new Set();
  const base = await resolveCommit(repoDir, baseRef);

  let stdout: string;
  try {
    stdout = await runGitWithInput(
      repoDir,
      [
        // Ignore the developer's global attributes file: results depend on the repo only.
        "-c",
        "core.attributesFile=/dev/null",
        "check-attr",
        `--source=${base}`,
        "-z",
        "--stdin",
        ATTRIBUTE,
      ],
      // NUL-separated: any path (spaces, newlines, quotes) is passed exactly.
      paths.map((path) => `${path}\0`).join(""),
    );
  } catch {
    // The raw error is dropped: it can quote paths from the repo.
    throw new GitError("GIT_FAILED", "git check-attr failed");
  }
  return parseCheckAttr(stdout);
}

/** Parses `git check-attr -z` output: `<path>\0<attribute>\0<value>\0` per path. */
export function parseCheckAttr(output: string): Set<string> {
  const fields = output.split("\0");
  // A trailing NUL leaves one empty field at the end.
  if (fields.at(-1) === "") fields.pop();
  if (fields.length % 3 !== 0) {
    throw new GitError("GIT_FAILED", "Unexpected git check-attr output");
  }

  const generated = new Set<string>();
  for (let i = 0; i < fields.length; i += 3) {
    const [path, attribute, value] = [fields[i], fields[i + 1], fields[i + 2]];
    if (path === undefined || attribute !== ATTRIBUTE) {
      throw new GitError("GIT_FAILED", "Unexpected git check-attr output");
    }
    // "set" = bare `linguist-generated`. "unset", "false" and "unspecified" mean not generated.
    if (value === "set" || value === "true") generated.add(path);
  }
  return generated;
}

import picomatch from "picomatch";
import { ALWAYS_REVIEW_GLOBS, BUILT_IN_SKIP_GLOBS } from "../config/defaults.js";
import type { ChangedFile, FilterResult, SkipReason } from "../types.js";
import { isEnvFile } from "./env.js";

export interface SkipListInput {
  /** The repo's `ignore` globs from config, added to the built-in list. */
  ignore: readonly string[];
  /** Paths marked `linguist-generated` in the base ref (see getGeneratedPaths). */
  generatedPaths: ReadonlySet<string>;
}

type Matcher = (path: string) => boolean;

// `dot`: `**` also matches dotfiles and dot folders (.next/, .github/).
const isAlwaysReviewed: Matcher = picomatch([...ALWAYS_REVIEW_GLOBS], { dot: true });
const isBuiltInSkip: Matcher = picomatch([...BUILT_IN_SKIP_GLOBS], { dot: true, nocase: true });

/**
 * A repo glob without a "/" matches the file name in any folder, like .gitignore
 * (`*.pb.ts` skips `src/api/user.pb.ts`). A glob with a "/" matches from the repo root.
 */
function compileIgnore(globs: readonly string[]): Matcher {
  if (globs.length === 0) return () => false;
  // Rewritten by hand: picomatch's `basename` option also applies to globs that contain "/".
  const rooted = globs.map((glob) => (glob.includes("/") ? glob : `**/${glob}`));
  return picomatch(rooted, { dot: true });
}

/**
 * Splits changed files into the ones sent for review and the ones skipped, with a reason (D3).
 * Pure: the caller supplies the generated paths, so this never touches git or the disk.
 */
export function applySkipList(files: readonly ChangedFile[], input: SkipListInput): FilterResult {
  const isIgnored = compileIgnore(input.ignore);
  const result: FilterResult = { reviewable: [], skipped: [] };

  for (const file of files) {
    const reason = skipReason(file, isIgnored, input.generatedPaths);
    if (reason) {
      result.skipped.push({ path: file.path, reason });
    } else {
      result.reviewable.push(file);
    }
  }
  return result;
}

function skipReason(
  file: ChangedFile,
  isIgnored: Matcher,
  generatedPaths: ReadonlySet<string>,
): SkipReason | null {
  // getChangedFiles already leaves .env* out (S5). This keeps one that arrives another way
  // from ever reaching the model.
  if (isEnvFile(file.path)) return "env-file";

  // Nothing a comment could attach to, so these skip even AndroidManifest.xml / Info.plist
  // (e.g. a deleted manifest, or a binary plist).
  if (file.binary) return "binary";
  if (file.addedLines.size === 0) return "no-added-lines";

  // D3: security-relevant, so they win over every skip glob below.
  if (isAlwaysReviewed(file.path)) return null;

  if (isBuiltInSkip(file.path)) return "built-in";
  if (isIgnored(file.path)) return "config-ignore";
  if (generatedPaths.has(file.path)) return "linguist-generated";
  return null;
}

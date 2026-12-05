import type { Config } from "../config/index.js";
import { getGeneratedPaths } from "../git/attributes.js";
import { getEnvFileChanges } from "../git/diff.js";
import { log } from "../log/index.js";
import type { ChangedFile, FilterResult } from "../types.js";
import { detectEnvFiles, type EnvFileResult } from "./env.js";
import { applySkipList } from "./skipList.js";

export { applySkipList, type SkipListInput } from "./skipList.js";
export { detectEnvFiles, isEnvFile, isEnvTemplate, type EnvFileResult } from "./env.js";

export interface FilterChangedFilesOptions {
  repoDir: string;
  /** `.gitattributes` is read from this ref, never from the PR head. */
  baseRef: string;
  files: readonly ChangedFile[];
  config: Pick<Config, "ignore">;
}

/** Applies the skip list (D3): built-in globs, config `ignore` and `linguist-generated`. */
export async function filterChangedFiles(
  options: FilterChangedFilesOptions,
): Promise<FilterResult> {
  const { repoDir, baseRef, files, config } = options;
  const generatedPaths = await getGeneratedPaths(
    repoDir,
    baseRef,
    files.map((file) => file.path),
  );
  const result = applySkipList(files, { ignore: config.ignore, generatedPaths });
  log.info("filter.done", {
    files: files.length,
    reviewable: result.reviewable.length,
    skipped: result.skipped.length,
  });
  return result;
}

export interface FindEnvFilesOptions {
  repoDir: string;
  baseRef: string;
  headRef: string;
}

/** Lists the `.env*` files in the diff by name only (S5) and makes a BLOCKER for each (D3). */
export async function findEnvFiles(options: FindEnvFilesOptions): Promise<EnvFileResult> {
  const entries = await getEnvFileChanges(options.repoDir, options.baseRef, options.headRef);
  const result = detectEnvFiles(entries);
  log.info("filter.env", { envFiles: result.skipped.length, findings: result.findings.length });
  return result;
}

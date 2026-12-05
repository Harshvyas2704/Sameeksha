import type { Config } from "../config/index.js";
import { getGeneratedPaths } from "../git/attributes.js";
import { log } from "../log/index.js";
import type { ChangedFile, FilterResult } from "../types.js";
import { applySkipList } from "./skipList.js";

export { applySkipList, type SkipListInput } from "./skipList.js";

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

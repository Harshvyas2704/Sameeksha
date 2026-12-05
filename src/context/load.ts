import { readFileAtRef } from "../git/show.js";
import { log } from "../log/index.js";
import type { ChangedFile, FileContext } from "../types.js";
import { buildFileContext } from "./build.js";
import { addChangedFile, type ReviewProject } from "./project.js";

export interface BuildContextsOptions {
  repoDir: string;
  /** File text is read from this ref, so it always matches the diff. */
  headRef: string;
  /** The reviewable files (after the skip list). */
  files: readonly ChangedFile[];
  reviewProject: ReviewProject;
}

/** Builds a FileContext per reviewable file (D3). */
export async function buildContexts(options: BuildContextsOptions): Promise<FileContext[]> {
  const { repoDir, headRef, files, reviewProject } = options;
  const contexts: FileContext[] = [];
  let mismatched = 0;

  for (const file of files) {
    const text = await readFileAtRef(repoDir, headRef, file.path);
    if (text === null) continue; // not in head (cannot happen for reviewable files)

    let sourceFile = addChangedFile(reviewProject, file.path);
    // ts-morph reads the working tree. If it differs from head (uncommitted edits, another
    // branch checked out), its blocks would point at the wrong lines: use windows instead.
    if (sourceFile && sourceFile.getFullText() !== text) {
      sourceFile = null;
      mismatched++;
    }
    contexts.push(buildFileContext(file, text, sourceFile));
  }

  log.info("context.built", {
    files: contexts.length,
    fullFiles: contexts.filter((context) => context.fullFile).length,
    hunks: contexts.reduce((sum, context) => sum + context.hunks.length, 0),
    headMismatch: mismatched,
  });
  return contexts;
}

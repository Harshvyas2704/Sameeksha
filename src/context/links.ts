// Which changed files import each other (D3: linked files go in the same batch).
import { relative, sep } from "node:path";
import { log } from "../log/index.js";
import type { FileContext } from "../types.js";
import { addChangedFile, realPathInsideRepo, type ReviewProject } from "./project.js";

/**
 * Returns the contexts with `linkedFiles` filled: the other changed files each one imports
 * or re-exports from. The compiler resolves the module paths, so tsconfig `paths` aliases
 * and `index.ts` barrels work. Only files whose text matches head are read.
 */
export function attachLinks(
  reviewProject: ReviewProject,
  contexts: readonly FileContext[],
): FileContext[] {
  const changedPaths = new Set(contexts.map((context) => context.path));
  let links = 0;

  const result = contexts.map((context) => {
    if (!context.astMatchesHead) return context;
    const sourceFile = addChangedFile(reviewProject, context.path);
    if (!sourceFile) return context;

    const linked = new Set<string>();
    const declarations = [
      ...sourceFile.getImportDeclarations(),
      ...sourceFile.getExportDeclarations(),
    ];
    for (const declaration of declarations) {
      const target = declaration.getModuleSpecifierSourceFile();
      if (!target) continue;
      const real = realPathInsideRepo(reviewProject.repoDir, target.getFilePath());
      if (real === null) continue;
      const path = relative(reviewProject.repoDir, real).split(sep).join("/");
      if (path !== context.path && changedPaths.has(path)) linked.add(path);
    }
    links += linked.size;
    return { ...context, linkedFiles: [...linked].sort() };
  });

  log.info("context.links", { files: contexts.length, links });
  return result;
}

// Loads the reviewed repo as a ts-morph project (D3). Read and parse only (S2): no install,
// no scripts, no emit. Compiler plugins in tsconfig are never loaded by the compiler API.
import { realpathSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { Project, ts, type SourceFile } from "ts-morph";
import { log } from "../log/index.js";

/** D3: used when the repo has no tsconfig.json, or one that cannot be read. */
export const DEFAULT_COMPILER_OPTIONS: ts.CompilerOptions = {
  allowJs: true,
  checkJs: false, // plain JS repos get no type-error noise
  jsx: ts.JsxEmit.Preserve,
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  esModuleInterop: true,
  resolveJsonModule: true,
  skipLibCheck: true,
  strict: false,
};

// Always applied on top of the repo's options.
const FORCED_OPTIONS: ts.CompilerOptions = {
  noEmit: true, // never write files into the reviewed repo
  allowJs: true, // changed .js files can be parsed even in TS repos; checkJs stays as configured
};

const CODE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];

export interface ReviewProject {
  project: Project;
  /** Absolute repo root. */
  repoDir: string;
  /** "tsconfig.json" when the repo's file was used, null for the in-memory default. */
  configPath: string | null;
  /** Problems in tsconfig.json that were skipped, e.g. `extends` into a missing node_modules. */
  configProblems: number;
}

/**
 * Creates a ts-morph project for the repo, from its root tsconfig.json or a default with
 * allowJs. Files are read from disk, so the PR head must be checked out in `repoDir`.
 * No files are added yet: add the changed ones with addChangedFiles.
 */
export function loadProject(repoDir: string): ReviewProject {
  // Real path, so the symlink check in addChangedFiles compares like with like
  // (on macOS, /tmp is itself a symlink to /private/tmp).
  const root = realpathSync(resolve(repoDir));
  const configFile = join(root, "tsconfig.json");
  const parsed = readTsConfig(configFile, root);

  const compilerOptions = { ...(parsed?.options ?? DEFAULT_COMPILER_OPTIONS), ...FORCED_OPTIONS };
  const project = new Project({
    compilerOptions,
    // Never walk the repo or node_modules up front. The checker loads imports on demand.
    skipAddingFilesFromTsConfig: true,
    skipFileDependencyResolution: true,
  });

  const result: ReviewProject = {
    project,
    repoDir: root,
    configPath: parsed ? "tsconfig.json" : null,
    configProblems: parsed?.problems ?? 0,
  };
  log.info("context.project_loaded", {
    usesRepoConfig: parsed ? 1 : 0,
    configProblems: result.configProblems,
  });
  return result;
}

/**
 * Adds the changed code files (repo-relative paths) that exist on disk. Other files
 * (markdown, JSON, native code) are left out. So is any path whose real location is
 * outside the repo or inside `.git/`: a PR could add `x.ts` as a symlink to `.git/config`
 * (which can hold the checkout token) or to a file on the runner, and its text would
 * otherwise reach the model.
 */
export function addChangedFiles(
  reviewProject: ReviewProject,
  paths: readonly string[],
): SourceFile[] {
  const added: SourceFile[] = [];
  for (const path of paths) {
    const sourceFile = addChangedFile(reviewProject, path);
    if (sourceFile) added.push(sourceFile);
  }
  return added;
}

/** One file of addChangedFiles: null if it is not code, missing, or not really in the repo. */
export function addChangedFile(reviewProject: ReviewProject, path: string): SourceFile | null {
  if (!isCodeFile(path)) return null;
  const absolute = realPathInsideRepo(reviewProject.repoDir, path);
  if (absolute === null) return null;
  return reviewProject.project.addSourceFileAtPathIfExists(absolute) ?? null;
}

export function isCodeFile(path: string): boolean {
  const lower = path.toLowerCase();
  return CODE_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

/**
 * The file's real absolute path, or null if it is missing, outside the repo, or in .git/.
 * `path` may be repo-relative or absolute.
 */
export function realPathInsideRepo(root: string, path: string): string | null {
  let real: string;
  try {
    real = realpathSync(resolve(root, path));
  } catch {
    return null; // missing file or broken link
  }
  const rel = relative(root, real);
  if (rel === "" || isAbsolute(rel) || rel === ".." || rel.startsWith(`..${sep}`)) return null;
  if (rel.split(sep)[0] === ".git") return null;
  return real;
}

interface ParsedConfig {
  options: ts.CompilerOptions;
  problems: number;
}

/**
 * Reads tsconfig.json with the TypeScript API (JSON only, nothing executed). Returns null
 * if the file is missing or is not valid JSON. Problems such as a missing `extends` target
 * are counted, and the options that could be read are kept.
 */
function readTsConfig(configFile: string, root: string): ParsedConfig | null {
  if (!ts.sys.fileExists(configFile)) return null;
  const read = ts.readConfigFile(configFile, (path) => ts.sys.readFile(path));
  if (read.error || typeof read.config !== "object" || read.config === null) {
    log.warn("context.tsconfig_unreadable", {}, "TSCONFIG_INVALID");
    return null;
  }
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root, undefined, configFile);
  // "No inputs were found" only matters to tsc builds; this project adds files itself.
  const problems = parsed.errors.filter((error) => error.code !== NO_INPUTS_FOUND).length;
  if (problems > 0) {
    log.warn("context.tsconfig_problems", { problems }, "TSCONFIG_PARTIAL");
  }
  return { options: parsed.options, problems };
}

const NO_INPUTS_FOUND = 18003;

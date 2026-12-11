// Builds one eval case into a throwaway git repo (evals/README.md, "How a case runs").
// Only Sameeksha's own invented case files are written and committed; nothing is executed (S2).
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runGit } from "../git/run.js";

export const CASE_BASE_REF = "main";
export const CASE_HEAD_REF = "pr";

export interface CaseRepo {
  dir: string;
  cleanup(): void;
}

/**
 * base/ + ai-rules.md (+ sameeksha.yml at .github/) committed on `main`, then head/ laid over
 * them and committed on `pr`, which stays checked out. Rules and config are in the base
 * commit because Sameeksha reads them from the base ref (S3).
 */
export async function buildCaseRepo(caseDir: string): Promise<CaseRepo> {
  const dir = mkdtempSync(join(tmpdir(), "sameeksha-eval-"));
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  try {
    // Isolated from the developer's git config: no signing, no hooks, fixed identity.
    const git = (...args: string[]) =>
      runGit(dir, [
        "-c",
        "user.name=Sameeksha Eval",
        "-c",
        "user.email=eval@example.com",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=/dev/null",
        ...args,
      ]);
    await git("init", "--quiet", `--initial-branch=${CASE_BASE_REF}`);
    cpSync(join(caseDir, "base"), dir, { recursive: true });
    cpSync(join(caseDir, "ai-rules.md"), join(dir, "ai-rules.md"));
    if (existsSync(join(caseDir, "sameeksha.yml"))) {
      mkdirSync(join(dir, ".github"), { recursive: true });
      cpSync(join(caseDir, "sameeksha.yml"), join(dir, ".github", "sameeksha.yml"));
    }
    await git("add", "--all");
    await git("commit", "--quiet", "-m", "base");
    await git("switch", "--quiet", "-c", CASE_HEAD_REF);
    cpSync(join(caseDir, "head"), dir, { recursive: true });
    await git("add", "--all");
    await git("commit", "--quiet", "-m", "head");
    return { dir, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

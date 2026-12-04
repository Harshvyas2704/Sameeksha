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

export async function runGit(repoDir: string, args: string[]): Promise<string> {
  // execFile, not a shell: arguments are passed as-is and never interpreted (S2).
  const { stdout } = await execFileAsync("git", args, {
    cwd: repoDir,
    encoding: "utf8",
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: GIT_MAX_OUTPUT_BYTES,
    // Never pop up a pager or credential prompt.
    env: { ...process.env, GIT_PAGER: "cat", GIT_TERMINAL_PROMPT: "0" },
  });
  return stdout;
}

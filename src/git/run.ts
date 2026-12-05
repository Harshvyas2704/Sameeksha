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
  return runGitWithInput(repoDir, args, "");
}

/** Runs git with `input` written to its stdin (for `--stdin` commands). */
export async function runGitWithInput(
  repoDir: string,
  args: string[],
  input: string,
): Promise<string> {
  // execFile, not a shell: arguments are passed as-is and never interpreted (S2).
  const pending = execFileAsync("git", args, {
    cwd: repoDir,
    encoding: "utf8",
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: GIT_MAX_OUTPUT_BYTES,
    // Never pop up a pager or credential prompt.
    env: { ...process.env, GIT_PAGER: "cat", GIT_TERMINAL_PROMPT: "0" },
  });
  // If git exits early, writing fails with EPIPE. The exit itself rejects `pending`,
  // so this stream error is only kept from crashing the process.
  pending.child.stdin?.on("error", () => undefined);
  // Closing stdin also matters with no input: git never waits on it.
  pending.child.stdin?.end(input);
  const { stdout } = await pending;
  return stdout;
}

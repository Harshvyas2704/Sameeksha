// Throwaway git repos for tests (RULES T2). Only invented content is committed.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export interface TempRepo {
  dir: string;
  git(...args: string[]): string;
  write(path: string, content: string | Uint8Array): void;
  commit(message: string): void;
  cleanup(): void;
}

export function createTempRepo(): TempRepo {
  const dir = mkdtempSync(join(tmpdir(), "sameeksha-test-"));
  const git = (...args: string[]): string =>
    execFileSync(
      "git",
      // Isolate from the developer's own git config (signing, hooks, default branch).
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.com",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { cwd: dir, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" } },
    );
  git("init", "--quiet", "--initial-branch=main");

  return {
    dir,
    git,
    write(path, content) {
      const fullPath = join(dir, path);
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, content);
    },
    commit(message) {
      git("add", "--all");
      git("commit", "--quiet", "--allow-empty", "-m", message);
    },
    cleanup() {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

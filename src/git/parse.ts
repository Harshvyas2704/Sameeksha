// Pure parsers for git diff output (RULES A4). No git calls here; see diff.ts.
import type { ChangedFile, FileStatus, Hunk } from "../types.js";
import { GitError } from "./run.js";

export interface NameStatusEntry {
  status: FileStatus;
  path: string;
  oldPath?: string;
}

/**
 * Parses `git diff --name-status -z` output: `M\0path\0`, `R087\0old\0new\0`.
 * NUL separators mean paths arrive exactly as stored, with no quoting to undo.
 */
export function parseNameStatus(output: string): NameStatusEntry[] {
  const tokens = output.split("\0");
  if (tokens.at(-1) === "") tokens.pop();

  const entries: NameStatusEntry[] = [];
  let index = 0;
  const next = (): string => {
    const token = tokens[index++];
    if (token === undefined) throw new GitError("GIT_FAILED", "Truncated name-status output");
    return token;
  };

  while (index < tokens.length) {
    const code = next();
    switch (code.charAt(0)) {
      case "A":
        entries.push({ status: "added", path: next() });
        break;
      case "M":
      case "T": // type change (e.g. file -> symlink) is reviewed like a modification
        entries.push({ status: "modified", path: next() });
        break;
      case "D":
        entries.push({ status: "deleted", path: next() });
        break;
      case "R": {
        const oldPath = next();
        entries.push({ status: "renamed", oldPath, path: next() });
        break;
      }
      case "C": {
        // Copies are only reported if copy detection is on; review the copy as a new file.
        next();
        entries.push({ status: "added", path: next() });
        break;
      }
      default:
        throw new GitError("GIT_FAILED", `Unexpected diff status: ${code.charAt(0)}`);
    }
  }
  return entries;
}

/** Splits a patch into one block per file. Content lines always start with + - space or \. */
export function splitPatchByFile(patch: string): string[][] {
  const blocks: string[][] = [];
  for (const line of patch.split("\n")) {
    if (line.startsWith("diff --git ")) {
      blocks.push([line]);
    } else {
      blocks.at(-1)?.push(line);
    }
  }
  return blocks;
}

// @@ -oldStart[,oldLines] +newStart[,newLines] @@ optional section heading
const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

export interface ParsedBlock {
  binary: boolean;
  hunks: Hunk[];
}

/**
 * Parses one file's block of a `-U0` patch. Hunk ends are found by counting lines
 * from the header, so content such as an added "+++ x" line is never mistaken for a header.
 */
export function parseFileBlock(lines: readonly string[]): ParsedBlock {
  const hunks: Hunk[] = [];
  let binary = false;
  let current: Hunk | null = null;
  let oldRemaining = 0;
  let newRemaining = 0;
  let oldLine = 0;
  let newLine = 0;

  for (const line of lines) {
    if (current && (oldRemaining > 0 || newRemaining > 0)) {
      if (line.startsWith("\\")) continue; // "\ No newline at end of file": not a content line
      if (line.startsWith("-") && oldRemaining > 0) {
        current.removed.push({ line: oldLine++, text: line.slice(1) });
        oldRemaining--;
        continue;
      }
      if (line.startsWith("+") && newRemaining > 0) {
        current.added.push({ line: newLine++, text: line.slice(1) });
        newRemaining--;
        continue;
      }
      if (line.startsWith(" ")) {
        // Context line: only present if the diff was not run with -U0.
        oldLine++;
        newLine++;
        oldRemaining--;
        newRemaining--;
        continue;
      }
      throw new GitError("GIT_FAILED", "Hunk shorter than its header says");
    }

    const header = HUNK_HEADER.exec(line);
    if (header) {
      current = {
        oldStart: Number(header[1]),
        oldLines: header[2] === undefined ? 1 : Number(header[2]),
        newStart: Number(header[3]),
        newLines: header[4] === undefined ? 1 : Number(header[4]),
        added: [],
        removed: [],
      };
      hunks.push(current);
      oldRemaining = current.oldLines;
      newRemaining = current.newLines;
      oldLine = current.oldStart;
      newLine = current.newStart;
    } else if (hunks.length === 0 && line.startsWith("Binary files ")) {
      binary = true;
    }
  }

  if (oldRemaining > 0 || newRemaining > 0) {
    throw new GitError("GIT_FAILED", "Patch ended inside a hunk");
  }
  return { binary, hunks };
}

/**
 * Pairs name-status entries with patch blocks. Both come from git runs with identical
 * options, so git lists files in the same order; a count mismatch is an error, not a guess.
 */
export function buildChangedFiles(nameStatus: string, patch: string): ChangedFile[] {
  const entries = parseNameStatus(nameStatus);
  const blocks = splitPatchByFile(patch);
  if (entries.length !== blocks.length) {
    throw new GitError("GIT_FAILED", "File list and patch do not match");
  }

  return entries.map((entry, index) => {
    const { binary, hunks } = parseFileBlock(blocks[index] ?? []);
    const addedLines = new Set(hunks.flatMap((hunk) => hunk.added.map((added) => added.line)));
    const file: ChangedFile = { path: entry.path, status: entry.status, binary, hunks, addedLines };
    if (entry.oldPath !== undefined) file.oldPath = entry.oldPath;
    return file;
  });
}

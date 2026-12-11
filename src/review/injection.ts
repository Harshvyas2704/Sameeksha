// Prompt-injection phrase scan (D8). Code-only and independent of the model: it runs on the
// diff, so it still warns when the model was fooled into returning nothing. Pure.
import { INJECTION_PHRASES } from "../config/defaults.js";
import type { ChangedFile, InjectionWarning } from "../types.js";

/** Zero-width characters an attacker can put inside a phrase to split it. */
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/g;

/**
 * Lowercase, drop zero-width characters and apostrophes ("don't" → "dont"), turn every
 * other run of non-alphanumerics into one space, and pad with spaces for whole-word search.
 */
export function normalizeForScan(text: string): string {
  const words = text
    .toLowerCase()
    .replace(ZERO_WIDTH, "")
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return ` ${words} `;
}

const PHRASES = INJECTION_PHRASES.map(normalizeForScan);

/**
 * Every `+` line that contains an injection phrase, one warning per line, in file and line
 * order. The phrase and line text are not returned: the warning points at the line, and
 * nothing from the reviewed code reaches a log (S1).
 */
export function scanForInjection(files: readonly ChangedFile[]): InjectionWarning[] {
  const warnings: InjectionWarning[] = [];
  for (const file of files) {
    const lines = file.hunks
      .flatMap((hunk) => hunk.added)
      .filter((added) => containsPhrase(added.text))
      .map((added) => added.line);
    for (const line of [...new Set(lines)].sort((a, b) => a - b)) {
      warnings.push({ path: file.path, line });
    }
  }
  return warnings;
}

function containsPhrase(text: string): boolean {
  const normalized = normalizeForScan(text);
  return PHRASES.some((phrase) => normalized.includes(phrase));
}

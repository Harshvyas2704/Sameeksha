import type { Batch, Layer, Prompt, Rule } from "../types.js";
import { buildSystemPrompt } from "./instructions.js";
import { pickNonce, randomNonce, type NonceSource } from "./nonce.js";
import { renderBatchFile, untrustedText } from "./render.js";

export interface BuildPromptInput {
  batch: Batch;
  /** 1-based position of this batch, and the number of batches. */
  batchIndex: number;
  batchCount: number;
  /** The rules selected for this PR (task 1.8). */
  rules: readonly Rule[];
  /** Detected layers (task 1.8). */
  layers: readonly Layer[];
}

/**
 * Builds the system and user messages for one batch (D4, D8). A new nonce is picked for
 * every prompt. `nonceSource` exists so tests can pin the nonce; production never passes it.
 */
export function buildPrompt(
  input: BuildPromptInput,
  nonceSource: NonceSource = randomNonce,
): Prompt {
  const nonce = pickNonce(input.batch.files.flatMap(untrustedText), nonceSource);
  const header = [
    `Review this pull request change (batch ${input.batchIndex} of ${input.batchCount}).`,
    `Layers it touches: ${input.layers.join(", ")}.`,
  ].join("\n");
  const files = input.batch.files.map((file) => renderBatchFile(file, nonce));
  return {
    system: buildSystemPrompt(input.rules, nonce),
    user: [header, ...files].join("\n\n"),
    nonce,
  };
}

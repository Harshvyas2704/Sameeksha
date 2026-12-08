// S4 / D8: reviewed code sits between boundaries that carry a random nonce, new every run.
import { randomBytes } from "node:crypto";

/** Produces a candidate nonce. Tests inject a fixed one; production uses crypto. */
export type NonceSource = () => string;

const NONCE_BYTES = 6; // 12 hex characters
const MAX_ATTEMPTS = 10;

export const randomNonce: NonceSource = () => randomBytes(NONCE_BYTES).toString("hex");

export class NonceError extends Error {
  readonly code = "NONCE_COLLISION";
  constructor() {
    super("Could not pick a boundary nonce that is absent from the content");
    this.name = "NonceError";
  }
}

/**
 * A nonce that appears nowhere in `untrusted` (S4: regenerate if it appears in content),
 * so code cannot fake a closing boundary. Compared case-insensitively.
 */
export function pickNonce(untrusted: readonly string[], source: NonceSource = randomNonce): string {
  const haystack = untrusted.join("\n").toLowerCase();
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const nonce = source();
    if (nonce !== "" && !haystack.includes(nonce.toLowerCase())) return nonce;
  }
  // With 48 random bits this means the source is broken, which is a bug in Sameeksha (R2).
  throw new NonceError();
}

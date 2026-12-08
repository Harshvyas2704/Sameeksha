// Provider failures. Core code catches these and exits 0 (R1). Messages never contain the
// key, the prompt or the model output (S1, S6).

export type ProviderErrorCode =
  | "AI_NO_KEY" // GEMINI_API_KEY is not set
  | "AI_AUTH" // 401 / 403: bad key or no access
  | "AI_BAD_REQUEST" // other 4xx, e.g. an unknown model ID
  | "AI_RATE_LIMITED" // 429 after all retries
  | "AI_UNAVAILABLE" // 5xx after all retries
  | "AI_TIMEOUT"
  | "AI_NETWORK"
  | "AI_EMPTY_RESPONSE" // no text, e.g. blocked by a safety filter
  | "AI_BAD_JSON"; // not JSON, or not the schema's envelope

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly status: number | undefined;
  constructor(code: ProviderErrorCode, message: string, status?: number) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
    this.status = status;
  }
}

/** Short reason shown to the user when a review is skipped (R1: "Sameeksha skipped: <reason>"). */
export function skipReason(code: ProviderErrorCode): string {
  switch (code) {
    case "AI_NO_KEY":
      return "GEMINI_API_KEY is not set";
    case "AI_AUTH":
      return "the Gemini API key was rejected";
    case "AI_BAD_REQUEST":
      return "Gemini rejected the request (check the model ID in the config)";
    case "AI_RATE_LIMITED":
      return "Gemini rate limit reached";
    case "AI_UNAVAILABLE":
      return "Gemini is unavailable";
    case "AI_TIMEOUT":
      return "Gemini did not answer in time";
    case "AI_NETWORK":
      return "network error while calling Gemini";
    case "AI_EMPTY_RESPONSE":
      return "Gemini returned an empty answer";
    case "AI_BAD_JSON":
      return "Gemini returned an invalid answer";
  }
}
